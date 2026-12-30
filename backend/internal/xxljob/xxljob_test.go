package xxljob

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestBuildBaseURL(t *testing.T) {
	cases := []struct {
		name        string
		scheme      string
		host        string
		port        int
		contextPath string
		want        string
		wantErr     bool
	}{
		{"default xxl-job-admin", "http", "127.0.0.1", 8080, "/xxl-job-admin", "http://127.0.0.1:8080/xxl-job-admin", false},
		{"pasted toLogin URL", "https", "http://10.0.0.5:8080/xxl-job-admin/toLogin", 443, "/", "http://10.0.0.5:8080/xxl-job-admin", false},
		{"root deployment", "https", "xxl.example.com", 443, "/", "https://xxl.example.com", false},
		{"empty scheme defaults to https 443", "", "xxl.example.com", 0, "/xxl-job-admin", "https://xxl.example.com/xxl-job-admin", false},
		{"host with port", "http", "localhost:9090", 8080, "xxl-job-admin/", "http://localhost:9090/xxl-job-admin", false},
		{"empty host", "https", "", 443, "/", "", true},
		{"bad scheme", "ftp", "example.com", 21, "/", "", true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := BuildBaseURL(tc.scheme, tc.host, tc.port, tc.contextPath)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %q", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}

func TestFlexTimeAndEnvelope(t *testing.T) {
	var job JobInfo
	raw := `{"id":1,"addTime":1700000000000,"updateTime":"2026-12-30 10:00:00","triggerLastTime":"1700000001000","triggerNextTime":0}`
	if err := json.Unmarshal([]byte(raw), &job); err != nil {
		t.Fatalf("unmarshal job: %v", err)
	}
	if job.AddTime == "" {
		t.Fatal("expected addTime to be populated from epoch millis")
	}
	if job.UpdateTime != "2026-12-30 10:00:00" {
		t.Fatalf("unexpected updateTime: %q", job.UpdateTime)
	}
	if job.TriggerLastTime != 1700000001000 {
		t.Fatalf("unexpected triggerLastTime: %d", job.TriggerLastTime)
	}

	var env2 Envelope
	_ = json.Unmarshal([]byte(`{"code":200,"content":"42"}`), &env2)
	if !env2.IsSuccess() || string(env2.Payload()) != `"42"` {
		t.Fatalf("2.x envelope decode failed: %+v", env2)
	}

	var env3 Envelope
	_ = json.Unmarshal([]byte(`{"code":200,"data":{"ok":true}}`), &env3)
	if !env3.IsSuccess() || string(env3.Payload()) != `{"ok":true}` {
		t.Fatalf("3.x envelope decode failed: %+v", env3)
	}
}

func TestClientLoginRedirectReloginAndAuthFallback(t *testing.T) {
	var loginCount atomic.Int32
	var listCalls atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/xxl-job-admin/login":
			n := loginCount.Add(1)
			if err := r.ParseForm(); err != nil {
				t.Errorf("parse form: %v", err)
			}
			http.SetCookie(w, &http.Cookie{
				Name:  "XXL_JOB_LOGIN_IDENTITY",
				Value: "sess-" + string(rune('0'+n)),
				Path:  "/",
			})
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":200,"msg":null,"content":null}`))
		case "/xxl-job-admin/jobgroup/pageList":
			call := listCalls.Add(1)
			if call == 1 {
				// Simulate expired session redirecting to /toLogin.
				http.Redirect(w, r, "/xxl-job-admin/toLogin", http.StatusFound)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"recordsTotal":1,"recordsFiltered":1,"data":[{"id":1,"appname":"demo","title":"Demo","addressType":0,"addressList":"http://127.0.0.1:9999"}]}`))
		case "/xxl-job-admin/toLogin":
			t.Errorf("client should NOT follow 302 redirect to /toLogin")
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(`<html>loginForm</html>`))
		}
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL + "/xxl-job-admin",
		Username: "admin",
		Password: "secret-password",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}

	raw, apiErr := client.PostForm(context.Background(), "/jobgroup/pageList", url.Values{"start": {"0"}, "length": {"10"}})
	if apiErr != nil {
		t.Fatalf("expected transparent relogin retry to succeed, got: %v", apiErr)
	}
	if !strings.Contains(string(raw), `"demo"`) {
		t.Fatalf("unexpected response: %s", string(raw))
	}
	if loginCount.Load() != 2 {
		t.Fatalf("expected 2 logins (initial + relogin), got %d", loginCount.Load())
	}
}

func TestClient3xDoLoginFallback(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/login":
			http.NotFound(w, r)
		case "/auth/doLogin":
			http.SetCookie(w, &http.Cookie{Name: "XXL_JOB_LOGIN_IDENTITY", Value: "v3tok", Path: "/"})
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":200,"data":"ok"}`))
		}
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL,
		Username: "admin",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	if apiErr := client.Login(context.Background()); apiErr != nil {
		t.Fatalf("expected 3.x fallback login to succeed, got: %v", apiErr)
	}
	if status := client.StatusSnapshot(); status.LoginPath != "/auth/doLogin" {
		t.Fatalf("expected loginPath /auth/doLogin, got %q", status.LoginPath)
	}
}

func TestCrossOriginRedirectRejectedAndSecretsNotLeaked(t *testing.T) {
	var evilHits atomic.Int32
	evil := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		evilHits.Add(1)
		t.Errorf("cross-origin server must never be reached (got Cookie=%q Auth=%q Token=%q)",
			r.Header.Get("Cookie"), r.Header.Get("Authorization"), r.Header.Get("Token"))
	}))
	defer evil.Close()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, evil.URL+"/steal", http.StatusFound)
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:       srv.URL,
		SessionCookie: "XXL_JOB_LOGIN_IDENTITY=super-secret-cookie-123",
		Timeout:       5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	if apiErr := client.Login(context.Background()); apiErr == nil {
		t.Fatal("expected cross-origin redirect to be rejected")
	}
	if evilHits.Load() != 0 {
		t.Fatalf("expected 0 hits to cross-origin target, got %d", evilHits.Load())
	}

	redacted := Redact("failed with super-secret-cookie-123 and mypass123", client.AllSecrets()...)
	if strings.Contains(redacted, "super-secret-cookie-123") {
		t.Fatalf("secret leaked in redacted string: %s", redacted)
	}
}

func TestAuthErrorsRedactSecrets(t *testing.T) {
	const (
		loginPassword   = "P@ssw0rd_Boundary_Secret_98765"
		configuredCook  = "ConfiguredCookieValue_99887766"
		runtimeSessCook = "RuntimeSessionCookie_ABCDEF123456"
	)

	// Place secret straddling the 200-char truncation boundary (starts at index 192).
	padding := strings.Repeat("x", 192)

	t.Run("login failure redacts password before truncation", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = w.Write([]byte(padding + loginPassword + " trailing"))
		}))
		defer srv.Close()

		client, err := NewClient(EndpointConfig{
			BaseURL:  srv.URL,
			Username: "admin",
			Password: loginPassword,
			Timeout:  5 * time.Second,
		})
		if err != nil {
			t.Fatal(err)
		}
		apiErr := client.Login(context.Background())
		if apiErr == nil {
			t.Fatal("expected login error")
		}
		if strings.Contains(apiErr.Error(), loginPassword[:8]) {
			t.Fatalf("password prefix leaked across truncation boundary: %s", apiErr.Error())
		}
		if !strings.Contains(apiErr.Error(), "***") {
			t.Fatalf("expected redaction marker in error: %s", apiErr.Error())
		}
	})

	t.Run("cookie verify failure redacts configured cookie before truncation", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusBadGateway)
			_, _ = w.Write([]byte(padding + configuredCook + " trailing"))
		}))
		defer srv.Close()

		client, err := NewClient(EndpointConfig{
			BaseURL:       srv.URL,
			SessionCookie: "XXL_JOB_LOGIN_IDENTITY=" + configuredCook,
			Timeout:       5 * time.Second,
		})
		if err != nil {
			t.Fatal(err)
		}
		apiErr := client.Login(context.Background())
		if apiErr == nil {
			t.Fatal("expected cookie verification error")
		}
		if strings.Contains(apiErr.Error(), configuredCook[:8]) {
			t.Fatalf("configured cookie prefix leaked across truncation boundary: %s", apiErr.Error())
		}
	})

	t.Run("post-login error redacts runtime Set-Cookie value before truncation", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/login":
				http.SetCookie(w, &http.Cookie{
					Name:  "XXL_JOB_LOGIN_IDENTITY",
					Value: runtimeSessCook,
					Path:  "/",
				})
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"code":200}`))
			case "/jobgroup/pageList":
				w.WriteHeader(http.StatusInternalServerError)
				_, _ = w.Write([]byte(padding + runtimeSessCook + " trailing"))
			}
		}))
		defer srv.Close()

		client, err := NewClient(EndpointConfig{
			BaseURL:  srv.URL,
			Username: "admin",
			Password: loginPassword,
			Timeout:  5 * time.Second,
		})
		if err != nil {
			t.Fatal(err)
		}
		_, apiErr := client.PostForm(context.Background(), "/jobgroup/pageList", url.Values{})
		if apiErr == nil {
			t.Fatal("expected upstream error")
		}
		if strings.Contains(apiErr.Error(), runtimeSessCook[:8]) {
			t.Fatalf("runtime session cookie prefix leaked across truncation boundary: %s", apiErr.Error())
		}
		if !strings.Contains(apiErr.Error(), "***") {
			t.Fatalf("expected redaction marker in error: %s", apiErr.Error())
		}
	})
}

package plugin

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestConnectionLifecycleAndDetect(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/xxl-job-admin/login":
			_ = r.ParseForm()
			if r.FormValue("userName") == "" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"code":500,"msg":"账号或密码错误"}`))
				return
			}
			http.SetCookie(w, &http.Cookie{Name: "XXL_JOB_LOGIN_IDENTITY", Value: "s1", Path: "/"})
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/jobgroup/pageList":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"recordsTotal":0,"recordsFiltered":0,"data":[]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	h := NewHandler()
	events := []string{}
	notify := func(name string, _ any) { events = append(events, name) }

	// Test detect-endpoint
	detRes, err := h.Dispatch("connection/action", map[string]any{
		"action": map[string]any{"id": "detect-endpoint"},
		"connection": map[string]any{
			"host":            srv.URL,
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}, notify)
	if err != nil {
		t.Fatalf("detect-endpoint failed: %v", err)
	}
	detMap := detRes.(map[string]any)
	if ok, _ := detMap["success"].(bool); !ok {
		t.Fatalf("expected detect success, got %+v", detMap)
	}
	if fields, _ := detMap["fieldValues"].(map[string]any); fields["context_path"] != "/xxl-job-admin" {
		t.Fatalf("expected detected context_path /xxl-job-admin, got %+v", fields)
	}

	// Test connection/test
	testRes, err := h.Dispatch("connection/test", map[string]any{
		"connection": map[string]any{
			"id":              "c1",
			"host":            srv.URL,
			"username":        "admin",
			"password":        "123456",
			"external_config": map[string]any{"scheme": "http", "context_path": "/xxl-job-admin"},
		},
	}, notify)
	if err != nil {
		t.Fatalf("connection/test error: %v", err)
	}
	if ok, _ := testRes.(map[string]any)["success"].(bool); !ok {
		t.Fatalf("expected test success, got %+v", testRes)
	}

	// Test connect -> status -> disconnect
	connRes, err := h.Dispatch("connection/connect", map[string]any{
		"connection": map[string]any{
			"id":              "c1",
			"host":            srv.URL,
			"username":        "admin",
			"password":        "123456",
			"external_config": map[string]any{"scheme": "http", "context_path": "/xxl-job-admin"},
		},
	}, notify)
	if err != nil {
		t.Fatalf("connection/connect error: %v", err)
	}
	if ok, _ := connRes.(map[string]any)["success"].(bool); !ok {
		t.Fatalf("expected connect success, got %+v", connRes)
	}

	if _, err := h.Dispatch("xxljob/executors/list", map[string]any{"connectionId": "c1"}, notify); err != nil {
		t.Fatalf("executors/list failed: %v", err)
	}

	if _, err := h.Dispatch("connection/disconnect", map[string]any{"connectionId": "c1"}, notify); err != nil {
		t.Fatalf("disconnect failed: %v", err)
	}

	if _, err := h.Dispatch("xxljob/status", map[string]any{"connectionId": "c1"}, notify); err == nil {
		t.Fatalf("expected session error after disconnect")
	}

	if len(events) < 2 || !strings.Contains(events[0], "connectionChanged") {
		t.Fatalf("expected connectionChanged events, got %+v", events)
	}
}

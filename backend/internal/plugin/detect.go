package plugin

import (
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

func detectEndpoint(lifecycle lifecycleParams) (map[string]any, *xxljob.APIError) {
	host := strings.TrimSpace(lifecycle.Runtime.Host)
	if host == "" {
		host = strings.TrimSpace(lifecycle.Connection.Host)
	}
	port := lifecycle.Runtime.Port
	if port <= 0 {
		port = lifecycle.Connection.Port
	}
	if host == "" {
		return map[string]any{"success": false, "message": "请先填写主机地址"}, nil
	}

	cfg := lifecycle.Connection.ExternalConfig
	configuredScheme := strings.ToLower(strings.TrimSpace(strVal(cfg["scheme"], "https")))
	configuredPath := strVal(cfg["context_path"], "/xxl-job-admin")
	insecureTLS := boolVal(cfg["skip_tls_verify"])

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	schemes := unique([]string{configuredScheme, "https", "http"})
	paths := unique([]string{configuredPath, "/xxl-job-admin", "/"})
	tried := make([]string, 0, 6)

	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: insecureTLS}, //nolint:gosec
	}

	for _, scheme := range schemes {
		if scheme != "http" && scheme != "https" {
			continue
		}
		for _, p := range paths {
			baseURL, err := xxljob.BuildBaseURL(scheme, host, port, p)
			if err != nil {
				continue
			}
			parsedBase, parseErr := url.Parse(baseURL)
			if parseErr != nil {
				continue
			}
			httpClient := &http.Client{
				Timeout:   4 * time.Second,
				Transport: transport,
				CheckRedirect: func(req *http.Request, via []*http.Request) error {
					if len(via) >= 10 {
						return fmt.Errorf("stopped after %d redirects", len(via))
					}
					if !strings.EqualFold(req.URL.Scheme, parsedBase.Scheme) ||
						!strings.EqualFold(req.URL.Hostname(), parsedBase.Hostname()) ||
						urlEffectivePort(req.URL) != urlEffectivePort(parsedBase) {
						req.Header.Del("Token")
						req.Header.Del("Authorization")
						req.Header.Del("Cookie")
						req.Header.Del("XXL-JOB-ACCESS-TOKEN")
						return fmt.Errorf("refusing cross-origin redirect")
					}
					return nil
				},
			}
			tried = append(tried, baseURL)
			matched, reachable, detail := probeXXLJob(ctx, httpClient, baseURL)
			if matched {
				contextLabel := xxljob.ContextPathLabel(baseURL)
				return map[string]any{
					"success": true,
					"message": "已识别 XXL-JOB 实例：" + baseURL + "（" + detail + "）",
					"fieldValues": map[string]any{
						"scheme":       scheme,
						"context_path": contextLabel,
					},
					"baseUrl": baseURL,
				}, nil
			}
			if !reachable || ctx.Err() != nil {
				break
			}
		}
	}

	return map[string]any{
		"success": false,
		"message": "未能在指定地址探测到 XXL-JOB Admin 接口（请确认协议、端口及上下文路径）",
		"tried":   tried,
	}, nil
}

func probeXXLJob(ctx context.Context, client *http.Client, baseURL string) (matched, reachable bool, detail string) {
	// 1. Probe POST /login (empty body typically returns {"code":500,"msg":"..."}).
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/login", strings.NewReader(""))
	if err == nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.Header.Set("Accept", "application/json")
		if resp, doErr := client.Do(req); doErr == nil {
			reachable = true
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
			_ = resp.Body.Close()
			ct := strings.ToLower(resp.Header.Get("Content-Type"))
			text := strings.ToLower(string(body))
			if strings.Contains(ct, "json") && (strings.Contains(text, `"code"`) && (strings.Contains(text, `"msg"`) || strings.Contains(text, `"content"`) || strings.Contains(text, `"data"`))) {
				return true, true, "/login JSON"
			}
		}
	}

	// 2. Probe GET /toLogin page markers.
	req2, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/toLogin", nil)
	if err == nil {
		if resp, doErr := client.Do(req2); doErr == nil {
			reachable = true
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))
			_ = resp.Body.Close()
			lower := strings.ToLower(string(body))
			if resp.StatusCode == http.StatusOK && (strings.Contains(lower, "xxl-job") || strings.Contains(lower, "xxl_job") || strings.Contains(lower, "loginform")) {
				return true, true, "/toLogin"
			}
		}
	}

	// 3. Probe 3.x /auth/doLogin.
	req3, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/auth/doLogin", strings.NewReader(""))
	if err == nil {
		req3.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		if resp, doErr := client.Do(req3); doErr == nil {
			reachable = true
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
			_ = resp.Body.Close()
			ct := strings.ToLower(resp.Header.Get("Content-Type"))
			text := strings.ToLower(string(body))
			if strings.Contains(ct, "json") && strings.Contains(text, `"code"`) {
				return true, true, "/auth/doLogin (3.x)"
			}
		}
	}

	return false, reachable, ""
}

func urlEffectivePort(u *url.URL) string {
	if p := u.Port(); p != "" {
		return p
	}
	if strings.EqualFold(u.Scheme, "https") {
		return "443"
	}
	if strings.EqualFold(u.Scheme, "http") {
		return "80"
	}
	return ""
}

func unique(items []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(items))
	for _, it := range items {
		k := strings.TrimSpace(it)
		if k == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, k)
	}
	return out
}

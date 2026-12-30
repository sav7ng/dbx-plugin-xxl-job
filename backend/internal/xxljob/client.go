package xxljob

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strings"
	"sync"
)

const maxResponseBytes = 8 * 1024 * 1024

var errRedirectToLogin = errors.New("xxl-job redirected to login page")

// Client encapsulates authenticated HTTP communication with XXL-JOB Admin
// (target 2.4.0, compatible with 2.3.x and 3.x).
type Client struct {
	cfg        EndpointConfig
	baseURL    *url.URL
	httpClient *http.Client

	authMu           sync.Mutex
	authReady        bool
	authGen          uint64
	authMode         string
	loginPath        string
	connected        bool
	connectedAt      string
	lastErr          string
	activeCookieVals []string
}

func NewClient(cfg EndpointConfig) (*Client, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}
	parsedBase, err := url.Parse(cfg.BaseURL)
	if err != nil {
		return nil, err
	}
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: cfg.InsecureTLS}, //nolint:gosec // explicit user option for self-signed certs
	}
	client := &Client{
		cfg:     cfg,
		baseURL: parsedBase,
		httpClient: &http.Client{
			Timeout:       cfg.Timeout,
			Transport:     transport,
			Jar:           jar,
			CheckRedirect: newSameOriginRedirectCheck(parsedBase),
		},
		authMode: "login",
	}
	return client, nil
}

func effectivePort(u *url.URL) string {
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

func sameOrigin(a, b *url.URL) bool {
	if a == nil || b == nil {
		return false
	}
	return strings.EqualFold(a.Scheme, b.Scheme) &&
		strings.EqualFold(a.Hostname(), b.Hostname()) &&
		effectivePort(a) == effectivePort(b)
}

func isRedirectToLogin(err error) bool {
	return errors.Is(err, errRedirectToLogin)
}

func isLoginPath(p string) bool {
	lower := strings.ToLower(strings.TrimRight(p, "/"))
	return strings.HasSuffix(lower, "/tologin") || strings.HasSuffix(lower, "/login")
}

func isLoginPageResponse(contentType string, body []byte) bool {
	if strings.Contains(contentType, "text/html") {
		lower := strings.ToLower(string(body))
		if strings.Contains(lower, "tologin") ||
			strings.Contains(lower, "loginform") ||
			strings.Contains(lower, "xxl-job") && strings.Contains(lower, "password") {
			return true
		}
		return true
	}
	return false
}

func newSameOriginRedirectCheck(base *url.URL) func(*http.Request, []*http.Request) error {
	return func(req *http.Request, via []*http.Request) error {
		if len(via) >= 10 {
			return fmt.Errorf("stopped after %d redirects", len(via))
		}
		if !sameOrigin(req.URL, base) {
			req.Header.Del("Token")
			req.Header.Del("Authorization")
			req.Header.Del("Cookie")
			req.Header.Del("XXL-JOB-ACCESS-TOKEN")
			return fmt.Errorf("refusing cross-origin redirect to %s://%s", req.URL.Scheme, req.URL.Host)
		}
		if req.Method == http.MethodGet && isLoginPath(req.URL.Path) {
			return errRedirectToLogin
		}
		return nil
	}
}

func (c *Client) BaseURL() string {
	return c.cfg.BaseURL
}

func (c *Client) Config() EndpointConfig {
	return c.cfg
}

func (c *Client) recordCookiesLocked(cookies []*http.Cookie) {
	seen := make(map[string]bool, len(c.activeCookieVals))
	for _, existing := range c.activeCookieVals {
		seen[existing] = true
	}
	for _, ck := range cookies {
		if ck == nil {
			continue
		}
		v := strings.TrimSpace(ck.Value)
		if len(v) < 3 || seen[v] {
			continue
		}
		seen[v] = true
		c.activeCookieVals = append(c.activeCookieVals, v)
	}
}

func (c *Client) allSecretsLocked() []string {
	out := c.cfg.Secrets()
	seen := make(map[string]bool, len(out)+len(c.activeCookieVals))
	for _, s := range out {
		seen[s] = true
	}
	add := func(v string) {
		trimmed := strings.TrimSpace(v)
		if len(trimmed) < 3 || seen[trimmed] {
			return
		}
		seen[trimmed] = true
		out = append(out, trimmed)
	}
	for _, v := range c.activeCookieVals {
		add(v)
	}
	if c.httpClient != nil && c.httpClient.Jar != nil && c.baseURL != nil {
		for _, ck := range c.httpClient.Jar.Cookies(c.baseURL) {
			if ck != nil {
				add(ck.Value)
			}
		}
	}
	return out
}

// AllSecrets returns configured credentials plus any runtime session cookie values
// so callers (RPC / MCP layers) can redact error outputs consistently.
func (c *Client) AllSecrets() []string {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	return c.allSecretsLocked()
}

func (c *Client) redact(text string) string {
	return Redact(text, c.AllSecrets()...)
}

func (c *Client) redactTruncate(text string, maxLen int) string {
	return RedactAndTruncate(text, maxLen, c.AllSecrets()...)
}

func (c *Client) redactLocked(text string) string {
	return Redact(text, c.allSecretsLocked()...)
}

func (c *Client) redactTruncateLocked(text string, maxLen int) string {
	return RedactAndTruncate(text, maxLen, c.allSecretsLocked()...)
}

func (c *Client) authGenSnapshot() uint64 {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	return c.authGen
}

func (c *Client) StatusSnapshot() ConnectionStatus {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	return ConnectionStatus{
		BaseURL:     c.cfg.BaseURL,
		Username:    c.cfg.Username,
		AuthMode:    c.authMode,
		LoginPath:   c.loginPath,
		Connected:   c.connected,
		ConnectedAt: c.connectedAt,
		LastError:   c.lastErr,
	}
}

// PostForm sends an application/x-www-form-urlencoded POST request and
// automatically re-logins once when the session has expired.
func (c *Client) PostForm(ctx context.Context, path string, form url.Values) ([]byte, *APIError) {
	data, usedGen, apiErr := c.postFormOnce(ctx, path, form)
	if apiErr != nil && apiErr.Code == ErrAuth && c.cfg.Username != "" && c.cfg.SessionCookie == "" {
		c.InvalidateSessionIfGen(usedGen)
		if reloginErr := c.Login(ctx); reloginErr != nil {
			return nil, reloginErr
		}
		retryData, _, retryErr := c.postFormOnce(ctx, path, form)
		return retryData, retryErr
	}
	return data, apiErr
}

// PostFormEnvelope sends a form POST request and decodes ReturnT / Response,
// verifying code == 200.
func (c *Client) PostFormEnvelope(ctx context.Context, path string, form url.Values) (Envelope, *APIError) {
	raw, apiErr := c.PostForm(ctx, path, form)
	if apiErr != nil {
		return Envelope{}, apiErr
	}
	var env Envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		return Envelope{}, NewErrorWithDetail(ErrUpstream, "解析 XXL-JOB 响应失败", c.redactTruncate(string(raw), 180))
	}
	if !env.IsSuccess() {
		msg := c.redact(strings.TrimSpace(env.Msg))
		if msg == "" {
			msg = fmt.Sprintf("XXL-JOB 返回错误码 %d", env.Code)
		}
		lower := strings.ToLower(msg)
		if strings.Contains(msg, "权限") || strings.Contains(lower, "permission") {
			return env, NewError(ErrPermission, msg)
		}
		if strings.Contains(msg, "登录") || strings.Contains(lower, "login") || env.Code == 401 {
			return env, NewError(ErrAuth, msg)
		}
		return env, NewError(ErrUpstream, msg)
	}
	return env, nil
}

func (c *Client) postFormOnce(ctx context.Context, path string, form url.Values) ([]byte, uint64, *APIError) {
	if err := c.EnsureSession(ctx); err != nil {
		return nil, 0, err
	}
	usedGen := c.authGenSnapshot()

	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	endpoint := c.cfg.BaseURL + path
	encoded := ""
	if form != nil {
		encoded = form.Encode()
	}

	req, reqErr := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(encoded))
	if reqErr != nil {
		return nil, usedGen, NewErrorWithDetail(ErrUpstream, "创建请求失败", c.redact(reqErr.Error()))
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")

	resp, doErr := c.httpClient.Do(req)
	if doErr != nil {
		if isRedirectToLogin(doErr) {
			return nil, usedGen, NewError(ErrAuth, "XXL-JOB 登录会话已过期")
		}
		return nil, usedGen, NewErrorWithDetail(ErrUpstream, "请求 XXL-JOB 失败", c.redact(doErr.Error()))
	}
	defer resp.Body.Close()

	body, readErr := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if readErr != nil {
		return nil, usedGen, NewErrorWithDetail(ErrUpstream, "读取 XXL-JOB 响应失败", c.redact(readErr.Error()))
	}

	if resp.StatusCode == http.StatusUnauthorized {
		return nil, usedGen, NewError(ErrAuth, "XXL-JOB 未授权或登录已过期")
	}
	if resp.StatusCode == http.StatusForbidden {
		return nil, usedGen, NewError(ErrPermission, "没有权限执行此操作")
	}
	if resp.StatusCode >= 400 {
		msg := c.redactTruncate(string(body), 200)
		apiErr := NewErrorWithDetail(ErrUpstream, fmt.Sprintf("XXL-JOB 返回 HTTP %d", resp.StatusCode), msg)
		apiErr.Status = resp.StatusCode
		return nil, usedGen, apiErr
	}

	ct := strings.ToLower(resp.Header.Get("Content-Type"))
	if isLoginPageResponse(ct, body) {
		return nil, usedGen, NewError(ErrAuth, "XXL-JOB 登录会话已过期（返回了登录页面）")
	}
	return body, usedGen, nil
}

// GetHTML performs an authenticated GET request (used optionally for GLUE history enrichment).
func (c *Client) GetHTML(ctx context.Context, path string, query url.Values) (string, *APIError) {
	if err := c.EnsureSession(ctx); err != nil {
		return "", err
	}
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	endpoint := c.cfg.BaseURL + path
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	req, reqErr := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if reqErr != nil {
		return "", NewErrorWithDetail(ErrUpstream, "创建 GET 请求失败", c.redact(reqErr.Error()))
	}
	resp, doErr := c.httpClient.Do(req)
	if doErr != nil {
		if isRedirectToLogin(doErr) {
			return "", NewError(ErrAuth, "XXL-JOB 登录会话已过期")
		}
		return "", NewErrorWithDetail(ErrUpstream, "请求 XXL-JOB 页面失败", c.redact(doErr.Error()))
	}
	defer resp.Body.Close()

	body, readErr := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if readErr != nil {
		return "", NewErrorWithDetail(ErrUpstream, "读取页面响应失败", c.redact(readErr.Error()))
	}
	if resp.StatusCode >= 400 {
		return "", NewError(ErrUpstream, fmt.Sprintf("XXL-JOB 页面返回 HTTP %d", resp.StatusCode))
	}
	return string(body), nil
}

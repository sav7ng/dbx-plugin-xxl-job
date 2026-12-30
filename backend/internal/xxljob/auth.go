package xxljob

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// EnsureSession guarantees an authenticated cookie session is active.
func (c *Client) EnsureSession(ctx context.Context) *APIError {
	c.authMu.Lock()
	ready := c.authReady
	c.authMu.Unlock()
	if ready {
		return nil
	}
	return c.Login(ctx)
}

// InvalidateSessionIfGen clears the cached session only if it matches the
// generation observed before a failing request, preventing thundering-herd relogins.
func (c *Client) InvalidateSessionIfGen(gen uint64) {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	if c.authGen == gen {
		c.authReady = false
	}
}

// Login authenticates against XXL-JOB Admin using either a pre-supplied
// session cookie or username/password form login (/login with /auth/doLogin fallback).
func (c *Client) Login(ctx context.Context) *APIError {
	c.authMu.Lock()
	defer c.authMu.Unlock()

	if strings.TrimSpace(c.cfg.SessionCookie) != "" {
		c.seedConfiguredCookie()
		c.authMode = "cookie"
		c.loginPath = "(cookie)"
		if err := c.verifySessionLocked(ctx); err != nil {
			c.lastErr = err.Error()
			c.connected = false
			return err
		}
		c.authReady = true
		c.connected = true
		c.connectedAt = time.Now().Format("2006-01-02 15:04:05")
		c.lastErr = ""
		c.authGen++
		return nil
	}

	if strings.TrimSpace(c.cfg.Username) == "" {
		err := NewError(ErrAuth, "账号不能为空（或请提供会话 Cookie）")
		c.lastErr = err.Error()
		c.connected = false
		return err
	}

	c.authMode = "login"
	loginPaths := []string{"/login", "/auth/doLogin"}
	var lastErr *APIError

	for _, lp := range loginPaths {
		status, err := c.loginAtPathLocked(ctx, lp)
		if err == nil {
			c.loginPath = lp
			c.authReady = true
			c.connected = true
			c.connectedAt = time.Now().Format("2006-01-02 15:04:05")
			c.lastErr = ""
			c.authGen++
			return nil
		}
		lastErr = err
		if status != http.StatusNotFound && status != http.StatusMethodNotAllowed {
			break
		}
	}

	c.authReady = false
	c.connected = false
	if lastErr == nil {
		lastErr = NewError(ErrAuth, "登录 XXL-JOB 失败")
	}
	c.lastErr = c.redactLocked(lastErr.Error())
	return NewError(lastErr.Code, c.lastErr)
}

func (c *Client) seedConfiguredCookie() {
	raw := strings.TrimSpace(c.cfg.SessionCookie)
	if raw == "" || c.baseURL == nil {
		return
	}
	cookies := make([]*http.Cookie, 0)
	if strings.Contains(raw, "=") {
		for _, part := range strings.Split(raw, ";") {
			name, val, ok := strings.Cut(part, "=")
			if !ok {
				continue
			}
			n := strings.TrimSpace(name)
			v := strings.TrimSpace(val)
			if n == "" {
				continue
			}
			cookies = append(cookies, &http.Cookie{
				Name:  n,
				Value: v,
				Path:  "/",
			})
		}
	} else {
		cookies = append(cookies, &http.Cookie{
			Name:  "XXL_JOB_LOGIN_IDENTITY",
			Value: raw,
			Path:  "/",
		})
	}
	if len(cookies) > 0 {
		c.httpClient.Jar.SetCookies(c.baseURL, cookies)
		c.recordCookiesLocked(cookies)
	}
}

func (c *Client) loginAtPathLocked(ctx context.Context, path string) (int, *APIError) {
	form := url.Values{}
	form.Set("userName", c.cfg.Username)
	form.Set("password", c.cfg.Password)
	form.Set("ifRemember", "on")

	endpoint := c.cfg.BaseURL + path
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return 0, NewErrorWithDetail(ErrUpstream, "创建登录请求失败", c.redactLocked(err.Error()))
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")

	resp, doErr := c.httpClient.Do(req)
	if doErr != nil {
		return 0, NewErrorWithDetail(ErrUpstream, "请求 XXL-JOB 登录接口失败", c.redactLocked(doErr.Error()))
	}
	defer resp.Body.Close()

	c.recordCookiesLocked(resp.Cookies())

	body, readErr := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if readErr != nil {
		return resp.StatusCode, NewErrorWithDetail(ErrUpstream, "读取登录响应失败", c.redactLocked(readErr.Error()))
	}

	if resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusMethodNotAllowed {
		return resp.StatusCode, NewError(ErrUpstream, fmt.Sprintf("登录接口不存在 (%d): %s", resp.StatusCode, path))
	}
	if resp.StatusCode >= 400 {
		return resp.StatusCode, NewErrorWithDetail(ErrAuth, "XXL-JOB 登录被拒绝", c.redactTruncateLocked(string(body), 200))
	}

	var env Envelope
	if unmarshalErr := json.Unmarshal(body, &env); unmarshalErr != nil {
		return resp.StatusCode, NewErrorWithDetail(ErrAuth, "登录响应不是有效 JSON，请确认上下文路径", c.redactTruncateLocked(string(body), 160))
	}
	if !env.IsSuccess() {
		msg := strings.TrimSpace(env.Msg)
		if msg == "" {
			msg = "账号或密码错误"
		}
		return resp.StatusCode, NewError(ErrAuth, c.redactLocked(msg))
	}

	// Confirm the server actually issued a cookie in jar or response.
	jarCookies := c.httpClient.Jar.Cookies(c.baseURL)
	c.recordCookiesLocked(jarCookies)
	if len(jarCookies) == 0 && len(resp.Cookies()) == 0 {
		// Some reverse proxies rewrite cookie Path/Domain; accept if verify passes.
		if verifyErr := c.verifySessionLocked(ctx); verifyErr != nil {
			return resp.StatusCode, NewError(ErrAuth, "登录成功但未收到有效会话 Cookie")
		}
	}
	return resp.StatusCode, nil
}

func (c *Client) verifySessionLocked(ctx context.Context) *APIError {
	form := url.Values{}
	form.Set("start", "0")
	form.Set("length", "1")
	endpoint := c.cfg.BaseURL + "/jobgroup/pageList"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return NewErrorWithDetail(ErrUpstream, "创建会话校验请求失败", c.redactLocked(err.Error()))
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")

	resp, doErr := c.httpClient.Do(req)
	if doErr != nil {
		if isRedirectToLogin(doErr) {
			return NewError(ErrAuth, "会话 Cookie 无效或已过期")
		}
		return NewErrorWithDetail(ErrUpstream, "校验 XXL-JOB 会话失败", c.redactLocked(doErr.Error()))
	}
	defer resp.Body.Close()

	c.recordCookiesLocked(resp.Cookies())

	body, _ := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return NewError(ErrAuth, "会话 Cookie 无效或无权访问")
	}
	if resp.StatusCode >= 400 {
		return NewErrorWithDetail(ErrUpstream, "会话校验返回错误", c.redactTruncateLocked(string(body), 200))
	}
	ct := strings.ToLower(resp.Header.Get("Content-Type"))
	if isLoginPageResponse(ct, body) {
		return NewError(ErrAuth, "会话 Cookie 无效或已过期")
	}
	var check map[string]any
	if err := json.Unmarshal(body, &check); err != nil {
		return NewErrorWithDetail(ErrAuth, "未能识别 XXL-JOB 响应格式", c.redactTruncateLocked(string(body), 160))
	}
	if _, hasData := check["data"]; !hasData {
		if _, hasTotal := check["recordsTotal"]; !hasTotal {
			if code, ok := check["code"].(float64); ok && int(code) != 200 {
				msg, _ := check["msg"].(string)
				return NewError(ErrAuth, c.redactLocked(msg))
			}
		}
	}
	return nil
}

package xxljob

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	DefaultTimeoutSecs = 15
	MinTimeoutSecs     = 5
	MaxTimeoutSecs     = 120
)

// EndpointConfig holds resolved connection and authentication settings for one
// XXL-JOB Admin instance. Secret fields must never be logged or serialized to UI.
type EndpointConfig struct {
	BaseURL       string
	Username      string
	Password      string
	SessionCookie string
	Timeout       time.Duration
	InsecureTLS   bool
}

// Secrets returns all sensitive strings for redaction.
func (c EndpointConfig) Secrets() []string {
	out := make([]string, 0, 2)
	if c.Password != "" {
		out = append(out, c.Password)
	}
	if c.SessionCookie != "" {
		out = append(out, c.SessionCookie)
		// Also redact the cookie value portion after '=' if formatted as key=value.
		for _, part := range strings.Split(c.SessionCookie, ";") {
			if _, val, ok := strings.Cut(part, "="); ok {
				v := strings.TrimSpace(val)
				if len(v) >= 6 {
					out = append(out, v)
				}
			}
		}
	}
	return out
}

// Fingerprint returns a non-reversible digest identifying this exact connection
// configuration for MCP session pooling without caching credentials in plain map keys.
func (c EndpointConfig) Fingerprint() string {
	h := sha256.New()
	_, _ = fmt.Fprintf(h, "%s|%s|%s|%s|%t|%d",
		c.BaseURL,
		c.Username,
		c.Password,
		c.SessionCookie,
		c.InsecureTLS,
		int(c.Timeout.Seconds()),
	)
	return hex.EncodeToString(h.Sum(nil))
}

var knownSuffixes = []string{
	"/toLogin",
	"/login",
	"/auth/doLogin",
	"/jobinfo",
	"/jobgroup",
	"/joblog",
	"/jobcode",
	"/user",
	"/help",
	"/chartInfo",
}

// BuildBaseURL normalizes scheme, host (including pasted full URLs), port, and
// context path into a clean base URL without a trailing slash.
func BuildBaseURL(scheme, rawHost string, port int, contextPath string) (string, *APIError) {
	host := strings.TrimSpace(rawHost)
	if host == "" {
		return "", NewError(ErrInvalidParams, "主机地址不能为空")
	}

	normScheme := strings.ToLower(strings.TrimSpace(scheme))
	if normScheme == "" {
		normScheme = "https"
	}

	normPath := strings.TrimSpace(contextPath)

	// Allow users to paste a full URL into the Host field.
	if strings.Contains(host, "://") {
		parsed, err := url.Parse(host)
		if err != nil || parsed.Host == "" {
			return "", NewError(ErrInvalidParams, "XXL-JOB URL 格式无效")
		}
		if parsed.Scheme != "http" && parsed.Scheme != "https" {
			return "", NewError(ErrInvalidParams, "仅支持 http 或 https 协议")
		}
		normScheme = parsed.Scheme
		host = parsed.Hostname()
		if p := parsed.Port(); p != "" {
			if n, err := strconv.Atoi(p); err == nil && n > 0 && n <= 65535 {
				port = n
			}
		} else if normScheme == "https" {
			port = 443
		} else {
			port = 80
		}
		parsedPath := stripKnownSuffix(strings.TrimSpace(parsed.Path))
		if parsedPath != "" {
			normPath = parsedPath
		}
	} else {
		host = strings.TrimRight(host, "/")
		if h, p, err := net.SplitHostPort(host); err == nil && h != "" {
			host = h
			if n, err := strconv.Atoi(p); err == nil && n > 0 && n <= 65535 {
				port = n
			}
		}
	}

	if normScheme != "http" && normScheme != "https" {
		return "", NewError(ErrInvalidParams, "仅支持 http 或 https 协议")
	}
	if port <= 0 || port > 65535 {
		if normScheme == "https" {
			port = 443
		} else {
			port = 80
		}
	}

	normPath = normalizeContextPath(normPath)
	hostPort := host
	if (normScheme == "http" && port != 80) || (normScheme == "https" && port != 443) {
		hostPort = net.JoinHostPort(host, strconv.Itoa(port))
	} else if strings.Contains(host, ":") && !strings.HasPrefix(host, "[") {
		hostPort = "[" + host + "]"
	}

	return normScheme + "://" + hostPort + normPath, nil
}

func normalizeContextPath(p string) string {
	p = strings.TrimSpace(p)
	if p == "" || p == "/" {
		return ""
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	p = strings.TrimRight(p, "/")
	return p
}

func stripKnownSuffix(p string) string {
	p = strings.TrimRight(p, "/")
	for _, suffix := range knownSuffixes {
		if idx := strings.Index(strings.ToLower(p), strings.ToLower(suffix)); idx >= 0 {
			// Ensure suffix starts on a segment boundary or matches full string.
			after := idx + len(suffix)
			if after == len(p) || p[after] == '/' || p[after] == '?' {
				return strings.TrimRight(p[:idx], "/")
			}
		}
	}
	return p
}

// ClampTimeout enforces safe HTTP timeout bounds.
func ClampTimeout(secs int) time.Duration {
	if secs <= 0 {
		secs = DefaultTimeoutSecs
	}
	if secs < MinTimeoutSecs {
		secs = MinTimeoutSecs
	}
	if secs > MaxTimeoutSecs {
		secs = MaxTimeoutSecs
	}
	return time.Duration(secs) * time.Second
}

// ContextPathLabel formats a normalized context path for display/form fill.
func ContextPathLabel(baseURL string) string {
	parsed, err := url.Parse(baseURL)
	if err != nil {
		return "/"
	}
	if parsed.Path == "" {
		return "/"
	}
	return parsed.Path
}

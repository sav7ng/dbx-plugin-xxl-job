package plugin

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	dbxpluginsdk "github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/dbxsdk"
	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/mcp"
	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/service"
	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

const (
	PluginID           = "io.github.sav7ng.xxljob"
	apiCallTimeout     = 90 * time.Second
	waitCallMaxTimeout = 615 * time.Second
)

type Handler struct {
	mu       sync.RWMutex
	sessions map[string]*service.Service
	mcpPool  *mcp.Pool
}

func NewHandler() *Handler {
	return &Handler{
		sessions: map[string]*service.Service{},
		mcpPool:  mcp.NewPool(),
	}
}

func (h *Handler) Handle(
	_ dbxpluginsdk.RequestContext,
	method string,
	raw json.RawMessage,
	emitter *dbxpluginsdk.Emitter,
) (any, *dbxpluginsdk.PluginError) {
	params := map[string]any{}
	if len(raw) > 0 && string(raw) != "null" {
		if err := json.Unmarshal(raw, &params); err != nil {
			return nil, dbxpluginsdk.NewError(xxljob.ErrInvalidParams, "无法解析请求参数")
		}
	}
	notify := func(name string, payload any) {
		if emitter != nil {
			_ = emitter.Event(name, payload)
		}
	}
	result, apiErr := h.Dispatch(method, params, notify)
	if apiErr != nil {
		return nil, dbxpluginsdk.NewError(apiErr.Code, apiErr.Error())
	}
	return result, nil
}

func (h *Handler) Dispatch(method string, params map[string]any, notify func(string, any)) (any, *xxljob.APIError) {
	switch method {
	case "connection/test":
		return h.testConnection(params)
	case "connection/connect":
		return h.connect(params, notify)
	case "connection/disconnect":
		return h.disconnect(params, notify)
	case "connection/action":
		return h.action(params)
	case "mcp/tools":
		return mcp.ListResponse(), nil
	case "mcp/call":
		return h.callMCPTool(params)
	}

	svc, err := h.session(strVal(params["connectionId"], ""))
	if err != nil {
		return nil, err
	}
	timeout := apiCallTimeout
	if method == "xxljob/logs/triggerAndWait" {
		timeout = waitCallMaxTimeout
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	switch method {
	case "xxljob/status":
		return svc.Status(), nil
	case "xxljob/relogin":
		return svc.Relogin(ctx)

	// Dashboard
	case "xxljob/dashboard/overview":
		return svc.Overview(ctx, strVal(params["startDate"], ""), strVal(params["endDate"], ""), boolVal(params["skipLogs"]))
	case "xxljob/dashboard/chart":
		return svc.ChartInfo(ctx, strVal(params["startDate"], ""), strVal(params["endDate"], ""))

	// Executors
	case "xxljob/executors/list":
		return svc.ListExecutors(ctx, strVal(params["appname"], ""), strVal(params["title"], ""), intVal(params["start"]), intVal(params["length"]))
	case "xxljob/executors/get":
		return svc.GetExecutor(ctx, intVal(params["id"]))
	case "xxljob/executors/create":
		var in service.ExecutorInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateExecutor(ctx, in)
	case "xxljob/executors/update":
		var in service.ExecutorInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateExecutor(ctx, in)
	case "xxljob/executors/delete":
		return svc.DeleteExecutor(ctx, intVal(params["id"]))
	case "xxljob/executors/health":
		return svc.CheckExecutorHealth(ctx, strVal(params["appname"], ""), intVal(params["id"]), intVal(params["minOnlineNodes"]))

	// Jobs
	case "xxljob/jobs/list":
		var f service.JobFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.ListJobs(ctx, f)
	case "xxljob/jobs/create":
		var in service.JobInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateJob(ctx, in)
	case "xxljob/jobs/update":
		var in service.JobInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateJob(ctx, in)
	case "xxljob/jobs/upsert":
		var in service.JobInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpsertJob(ctx, in)
	case "xxljob/jobs/delete":
		return svc.DeleteJob(ctx, intVal(params["id"]))
	case "xxljob/jobs/start":
		return svc.StartJob(ctx, intVal(params["id"]))
	case "xxljob/jobs/stop":
		return svc.StopJob(ctx, intVal(params["id"]))
	case "xxljob/jobs/trigger":
		paramStr := ""
		if raw, ok := params["executorParam"].(string); ok {
			paramStr = raw
		}
		return svc.TriggerJob(ctx, intVal(params["id"]), paramStr, strVal(params["addressList"], ""))
	case "xxljob/jobs/nextTriggerTime":
		items, e := svc.NextTriggerTime(ctx, strVal(params["scheduleType"], "CRON"), strVal(params["scheduleConf"], ""))
		if e != nil {
			return nil, e
		}
		return map[string]any{"items": items}, nil
	case "xxljob/jobs/batchAction":
		return svc.BatchJobAction(
			ctx,
			strVal(params["action"], ""),
			intVal(params["jobGroup"]),
			intSliceVal(params["jobIds"]),
			boolVal(params["onlyMatchingStatus"]),
		)

	// Logs
	case "xxljob/logs/list":
		var f service.LogFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.ListLogs(ctx, f)
	case "xxljob/logs/jobsByGroup":
		items, e := svc.GetJobsByGroup(ctx, intVal(params["jobGroup"]))
		if e != nil {
			return nil, e
		}
		return map[string]any{"items": items}, nil
	case "xxljob/logs/detailCat":
		return svc.LogDetailCat(
			ctx,
			int64Val(params["logId"]),
			intVal(params["fromLineNum"]),
			strVal(params["executorAddress"], ""),
			int64Val(params["triggerTime"]),
		)
	case "xxljob/logs/kill":
		return svc.KillLog(ctx, int64Val(params["id"]))
	case "xxljob/logs/clear":
		return svc.ClearLog(ctx, intVal(params["jobGroup"]), intVal(params["jobId"]), intVal(params["type"]))
	case "xxljob/logs/triggerAndWait":
		var in service.TriggerAndWaitInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.TriggerAndWait(ctx, in)

	// GLUE
	case "xxljob/glue/get":
		return svc.GetGlueCode(ctx, intVal(params["jobId"]), intVal(params["jobGroup"]))
	case "xxljob/glue/save":
		source := ""
		if raw, ok := params["glueSource"].(string); ok {
			source = raw
		}
		return svc.SaveGlueCode(ctx, intVal(params["jobId"]), source, strVal(params["glueRemark"], ""))

	// Users
	case "xxljob/users/list":
		role := -1
		if _, ok := params["role"]; ok && params["role"] != nil {
			role = intVal(params["role"])
		}
		return svc.ListUsers(ctx, strVal(params["username"], ""), role, intVal(params["start"]), intVal(params["length"]))
	case "xxljob/users/create":
		var in service.UserInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateUser(ctx, in)
	case "xxljob/users/update":
		var in service.UserInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateUser(ctx, in)
	case "xxljob/users/delete":
		return svc.DeleteUser(ctx, intVal(params["id"]))

	default:
		return nil, xxljob.NewError(xxljob.ErrMethodNotFound, "插件不支持该方法："+method)
	}
}

// --- Connection Lifecycle ---

type lifecycleParams struct {
	Provider struct {
		ID           string `json:"id"`
		DatabaseType string `json:"databaseType"`
	} `json:"provider"`
	Connection struct {
		ID                string         `json:"id"`
		Name              string         `json:"name"`
		Host              string         `json:"host"`
		Port              int            `json:"port"`
		Username          string         `json:"username"`
		Password          string         `json:"password"`
		ExternalConfig    map[string]any `json:"external_config"`
		ConnectionSecrets map[string]any `json:"connection_secrets"`
	} `json:"connection"`
	Runtime struct {
		Host string `json:"host"`
		Port int    `json:"port"`
	} `json:"runtime"`
	Action struct {
		ID string `json:"id"`
	} `json:"action"`
}

func resolveEndpoint(lc lifecycleParams) (xxljob.EndpointConfig, *xxljob.APIError) {
	host := strings.TrimSpace(lc.Runtime.Host)
	if host == "" {
		host = strings.TrimSpace(lc.Connection.Host)
	}
	port := lc.Runtime.Port
	if port <= 0 {
		port = lc.Connection.Port
	}
	cfg := lc.Connection.ExternalConfig
	scheme := strings.ToLower(strings.TrimSpace(strVal(cfg["scheme"], "https")))
	contextPath := strVal(cfg["context_path"], "/xxl-job-admin")

	baseURL, err := xxljob.BuildBaseURL(scheme, host, port, contextPath)
	if err != nil {
		return xxljob.EndpointConfig{}, err
	}

	username := strings.TrimSpace(lc.Connection.Username)
	password := lc.Connection.Password
	secrets := lc.Connection.ConnectionSecrets
	if password == "" && secrets != nil {
		password = strVal(secrets["password"], "")
	}
	sessionCookie := ""
	if secrets != nil {
		sessionCookie = strings.TrimSpace(strVal(secrets["session_cookie"], ""))
	}

	return xxljob.EndpointConfig{
		BaseURL:       baseURL,
		Username:      username,
		Password:      password,
		SessionCookie: sessionCookie,
		Timeout:       xxljob.ClampTimeout(intVal(cfg["connect_timeout_secs"])),
		InsecureTLS:   boolVal(cfg["skip_tls_verify"]),
	}, nil
}

func (h *Handler) testConnection(params map[string]any) (any, *xxljob.APIError) {
	var lc lifecycleParams
	if err := decodeMap(params, &lc); err != nil {
		return map[string]any{"success": false, "message": err.Error()}, nil
	}
	cfg, err := resolveEndpoint(lc)
	if err != nil {
		return map[string]any{"success": false, "message": err.Error()}, nil
	}
	client, clientErr := xxljob.NewClient(cfg)
	if clientErr != nil {
		return map[string]any{"success": false, "message": "初始化 HTTP 客户端失败"}, nil
	}
	svc := service.New(client)
	ctx, cancel := context.WithTimeout(context.Background(), cfg.Timeout)
	defer cancel()
	status, connErr := svc.Connect(ctx)
	if connErr != nil {
		return map[string]any{"success": false, "message": xxljob.Redact(connErr.Error(), svc.Client().AllSecrets()...)}, nil
	}
	mode := "Cookie 登录"
	if status.AuthMode == "cookie" {
		mode = "会话 Cookie"
	} else if status.LoginPath != "" {
		mode = "表单登录 " + status.LoginPath
	}
	userLabel := status.Username
	if userLabel == "" {
		userLabel = "cookie-session"
	}
	return map[string]any{
		"success": true,
		"message": fmt.Sprintf("连接成功：%s（%s，%s）", cfg.BaseURL, userLabel, mode),
	}, nil
}

func (h *Handler) connect(params map[string]any, notify func(string, any)) (any, *xxljob.APIError) {
	var lc lifecycleParams
	if err := decodeMap(params, &lc); err != nil {
		return nil, err
	}
	connID := strings.TrimSpace(lc.Connection.ID)
	if connID == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "缺少连接 ID")
	}
	cfg, err := resolveEndpoint(lc)
	if err != nil {
		return nil, err
	}
	client, clientErr := xxljob.NewClient(cfg)
	if clientErr != nil {
		return nil, xxljob.NewError(xxljob.ErrUpstream, "初始化 HTTP 客户端失败")
	}
	svc := service.New(client)
	ctx, cancel := context.WithTimeout(context.Background(), cfg.Timeout)
	defer cancel()
	status, connErr := svc.Connect(ctx)
	if connErr != nil {
		return nil, xxljob.NewError(connErr.Code, xxljob.Redact(connErr.Error(), svc.Client().AllSecrets()...))
	}

	h.mu.Lock()
	h.sessions[connID] = svc
	h.mu.Unlock()

	notify("xxljob/connectionChanged", map[string]any{
		"connectionId": connID,
		"state":        "connected",
		"status":       status,
	})
	return map[string]any{
		"success": true,
		"message": fmt.Sprintf("已连接 %s", cfg.BaseURL),
		"status":  status,
	}, nil
}

func (h *Handler) disconnect(params map[string]any, notify func(string, any)) (any, *xxljob.APIError) {
	connID := strVal(params["connectionId"], "")
	if connID == "" {
		if connMap, ok := params["connection"].(map[string]any); ok {
			connID = strVal(connMap["id"], "")
		}
	}
	h.mu.Lock()
	delete(h.sessions, connID)
	h.mu.Unlock()
	notify("xxljob/connectionChanged", map[string]any{
		"connectionId": connID,
		"state":        "disconnected",
	})
	return map[string]any{"success": true}, nil
}

func (h *Handler) action(params map[string]any) (any, *xxljob.APIError) {
	var lc lifecycleParams
	if err := decodeMap(params, &lc); err != nil {
		return nil, err
	}
	switch lc.Action.ID {
	case "detect-endpoint":
		return detectEndpoint(lc)
	default:
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "未知连接动作："+lc.Action.ID)
	}
}

func (h *Handler) callMCPTool(params map[string]any) (any, *xxljob.APIError) {
	lcMap, ok := params["lifecycle"].(map[string]any)
	if !ok {
		return mcp.TextResult("Missing connection lifecycle payload", true), nil
	}
	var lc lifecycleParams
	if err := decodeMap(lcMap, &lc); err != nil {
		return mcp.TextResult("Invalid lifecycle payload: "+err.Error(), true), nil
	}
	cfg, err := resolveEndpoint(lc)
	if err != nil {
		return mcp.TextResult(err.Error(), true), nil
	}
	toolName := strVal(params["tool"], "")
	timeout := apiCallTimeout
	if toolName == "trigger_and_wait" {
		timeout = waitCallMaxTimeout
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	svc, connErr := h.mcpPool.GetOrCreate(ctx, lc.Connection.ID, cfg)
	if connErr != nil {
		return mcp.TextResult(xxljob.Redact(connErr.Error(), cfg.Secrets()...), true), nil
	}
	args, _ := params["arguments"].(map[string]any)
	return mcp.Call(ctx, svc, toolName, args), nil
}

func (h *Handler) session(connID string) (*service.Service, *xxljob.APIError) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	if connID != "" {
		if svc, ok := h.sessions[connID]; ok {
			return svc, nil
		}
	}
	return nil, xxljob.NewError(xxljob.ErrNoSession, "XXL-JOB 连接会话已失效，请在侧边栏重新打开该连接")
}

func decodeMap(m map[string]any, target any) *xxljob.APIError {
	encoded, err := json.Marshal(m)
	if err != nil {
		return xxljob.NewError(xxljob.ErrInvalidParams, "无法解析参数")
	}
	if err := json.Unmarshal(encoded, target); err != nil {
		return xxljob.NewErrorWithDetail(xxljob.ErrInvalidParams, "参数格式错误", err.Error())
	}
	return nil
}

func strVal(v any, fallback string) string {
	switch x := v.(type) {
	case string:
		if strings.TrimSpace(x) != "" {
			return strings.TrimSpace(x)
		}
	case float64:
		return strconv.Itoa(int(x))
	}
	return fallback
}

func intVal(v any) int {
	return int(int64Val(v))
}

func int64Val(v any) int64 {
	switch x := v.(type) {
	case int:
		return int64(x)
	case int64:
		return x
	case float64:
		return int64(x)
	case string:
		n, _ := strconv.ParseInt(strings.TrimSpace(x), 10, 64)
		return n
	default:
		return 0
	}
}

func boolVal(v any) bool {
	switch x := v.(type) {
	case bool:
		return x
	case string:
		return strings.EqualFold(x, "true") || x == "1"
	case float64:
		return x != 0
	default:
		return false
	}
}

func intSliceVal(v any) []int {
	switch x := v.(type) {
	case []int:
		return x
	case []any:
		out := make([]int, 0, len(x))
		for _, item := range x {
			if n := intVal(item); n > 0 {
				out = append(out, n)
			}
		}
		return out
	default:
		return nil
	}
}

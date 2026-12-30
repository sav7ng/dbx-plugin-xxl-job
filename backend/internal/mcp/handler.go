package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/service"
	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

const sessionCacheTTL = 10 * time.Minute

type cachedSession struct {
	svc         *service.Service
	fingerprint string
	lastUsed    time.Time
}

// Pool caches authenticated XXL-JOB sessions for stateless mcp/call requests
// keyed by connection ID and verified by config fingerprint.
type Pool struct {
	mu       sync.Mutex
	sessions map[string]*cachedSession
}

func NewPool() *Pool {
	return &Pool{sessions: map[string]*cachedSession{}}
}

func (p *Pool) GetOrCreate(ctx context.Context, connID string, cfg xxljob.EndpointConfig) (*service.Service, *xxljob.APIError) {
	fp := cfg.Fingerprint()
	key := strings.TrimSpace(connID)
	if key == "" {
		key = fp
	}
	now := time.Now()

	p.mu.Lock()
	for k, entry := range p.sessions {
		if now.Sub(entry.lastUsed) > sessionCacheTTL {
			delete(p.sessions, k)
		}
	}
	if entry, ok := p.sessions[key]; ok && entry.fingerprint == fp {
		entry.lastUsed = now
		svc := entry.svc
		p.mu.Unlock()
		return svc, nil
	}
	p.mu.Unlock()

	client, err := xxljob.NewClient(cfg)
	if err != nil {
		return nil, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "初始化 XXL-JOB 客户端失败", xxljob.Redact(err.Error(), cfg.Secrets()...))
	}
	svc := service.New(client)
	if _, connErr := svc.Connect(ctx); connErr != nil {
		return nil, connErr
	}

	p.mu.Lock()
	p.sessions[key] = &cachedSession{svc: svc, fingerprint: fp, lastUsed: now}
	p.mu.Unlock()
	return svc, nil
}

// Call executes one MCP tool against the resolved service and returns a standard
// MCP CallToolResult payload.
func Call(ctx context.Context, svc *service.Service, tool string, args map[string]any) map[string]any {
	res, err := dispatchTool(ctx, svc, strings.TrimSpace(tool), args)
	if err != nil {
		secrets := svc.Client().AllSecrets()
		if pw := argRawStr(args, "userPassword"); pw != "" {
			secrets = append(secrets, pw)
		}
		safeMsg := xxljob.Redact(err.Error(), secrets...)
		return TextResult(safeMsg, true)
	}
	encoded, marshalErr := json.MarshalIndent(res, "", "  ")
	if marshalErr != nil {
		return TextResult("序列化工具结果失败", true)
	}
	return TextResult(string(encoded), false)
}

func TextResult(text string, isError bool) map[string]any {
	return map[string]any{
		"content": []any{map[string]any{"type": "text", "text": text}},
		"isError": isError,
	}
}

func dispatchTool(ctx context.Context, svc *service.Service, tool string, args map[string]any) (any, *xxljob.APIError) {
	switch tool {
	// dashboard
	case "get_dashboard_overview":
		return svc.Overview(ctx, argStr(args, "startDate"), argStr(args, "endDate"), false)
	case "get_chart_info":
		return svc.ChartInfo(ctx, argStr(args, "startDate"), argStr(args, "endDate"))

	// executors
	case "list_executors":
		return svc.ListExecutors(ctx, argStr(args, "appname"), argStr(args, "title"), argInt(args, "start"), argInt(args, "length"))
	case "get_executor":
		return svc.GetExecutor(ctx, argInt(args, "id"))
	case "check_executor_health":
		return svc.CheckExecutorHealth(ctx, argStr(args, "appname"), argInt(args, "id"), argInt(args, "minOnlineNodes"))
	case "create_executor":
		return svc.CreateExecutor(ctx, service.ExecutorInput{
			AppName:     argStr(args, "appname"),
			Title:       argStr(args, "title"),
			AddressType: argInt(args, "addressType"),
			AddressList: argStr(args, "addressList"),
		})
	case "update_executor":
		return svc.UpdateExecutor(ctx, service.ExecutorInput{
			ID:          argInt(args, "id"),
			AppName:     argStr(args, "appname"),
			Title:       argStr(args, "title"),
			AddressType: argInt(args, "addressType"),
			AddressList: argStr(args, "addressList"),
		})
	case "delete_executor":
		return svc.DeleteExecutor(ctx, argInt(args, "id"))

	// jobs
	case "list_jobs":
		return svc.ListJobs(ctx, service.JobFilter{
			JobGroup:        argInt(args, "jobGroup"),
			TriggerStatus:   argIntPtr(args, "triggerStatus"),
			JobDesc:         argStr(args, "jobDesc"),
			ExecutorHandler: argStr(args, "executorHandler"),
			Author:          argStr(args, "author"),
			Start:           argInt(args, "start"),
			Length:          argInt(args, "length"),
		})
	case "get_next_trigger_time":
		times, err := svc.NextTriggerTime(ctx, argStr(args, "scheduleType"), argStr(args, "scheduleConf"))
		if err != nil {
			return nil, err
		}
		return map[string]any{"items": times, "count": len(times)}, nil
	case "create_job":
		return svc.CreateJob(ctx, jobInputFromArgs(args))
	case "update_job":
		return svc.UpdateJob(ctx, jobInputFromArgs(args))
	case "upsert_job":
		return svc.UpsertJob(ctx, jobInputFromArgs(args))
	case "start_job":
		return svc.StartJob(ctx, argInt(args, "id"))
	case "stop_job":
		return svc.StopJob(ctx, argInt(args, "id"))
	case "trigger_job":
		return svc.TriggerJob(ctx, argInt(args, "id"), argStr(args, "executorParam"), argStr(args, "addressList"))
	case "batch_job_action":
		return svc.BatchJobAction(ctx, argStr(args, "action"), argInt(args, "jobGroup"), argIntSlice(args, "jobIds"), argBool(args, "onlyMatchingStatus"))
	case "delete_job":
		return svc.DeleteJob(ctx, argInt(args, "id"))

	// logs
	case "list_logs":
		filterTime := strings.TrimSpace(argStr(args, "filterTime"))
		if filterTime == "" {
			now := time.Now()
			filterTime = fmt.Sprintf(
				"%s - %s",
				now.Add(-24*time.Hour).Format("2006-01-02 15:04:05"),
				now.Add(1*time.Hour).Format("2006-01-02 15:04:05"),
			)
		}
		return svc.ListLogs(ctx, service.LogFilter{
			JobGroup:   argInt(args, "jobGroup"),
			JobID:      argInt(args, "jobId"),
			LogStatus:  argInt(args, "logStatus"),
			FilterTime: filterTime,
			Start:      argInt(args, "start"),
			Length:     argInt(args, "length"),
		})
	case "get_log_detail":
		return svc.LogDetailCat(ctx, argInt64(args, "logId"), argInt(args, "fromLineNum"), argStr(args, "executorAddress"), argInt64(args, "triggerTime"))
	case "list_jobs_by_group":
		items, err := svc.GetJobsByGroup(ctx, argInt(args, "jobGroup"))
		if err != nil {
			return nil, err
		}
		return map[string]any{"items": items, "total": len(items)}, nil
	case "trigger_and_wait":
		return svc.TriggerAndWait(ctx, service.TriggerAndWaitInput{
			JobID:          argInt(args, "jobId"),
			JobGroup:       argInt(args, "jobGroup"),
			ExecutorParam:  argStr(args, "executorParam"),
			AddressList:    argStr(args, "addressList"),
			TimeoutSecs:    argInt(args, "timeoutSecs"),
			PollIntervalMs: argInt(args, "pollIntervalMs"),
			TailLines:      argInt(args, "tailLines"),
		})
	case "kill_log":
		return svc.KillLog(ctx, argInt64(args, "id"))
	case "clear_log":
		return svc.ClearLog(ctx, argInt(args, "jobGroup"), argInt(args, "jobId"), argInt(args, "type"))

	// glue
	case "save_glue_code":
		return svc.SaveGlueCode(ctx, argInt(args, "jobId"), argRawStr(args, "glueSource"), argStr(args, "glueRemark"))

	// users
	case "list_users":
		role := -1
		if rp := argIntPtr(args, "role"); rp != nil {
			role = *rp
		}
		return svc.ListUsers(ctx, argStr(args, "username"), role, argInt(args, "start"), argInt(args, "length"))
	case "save_user":
		id := argInt(args, "id")
		in := service.UserInput{
			ID:         id,
			Username:   argStr(args, "username"),
			Password:   argRawStr(args, "userPassword"),
			Role:       argInt(args, "role"),
			Permission: argStr(args, "permission"),
		}
		if id > 0 {
			return svc.UpdateUser(ctx, in)
		}
		return svc.CreateUser(ctx, in)

	default:
		return nil, xxljob.NewError(xxljob.ErrMethodNotFound, fmt.Sprintf("Unknown MCP tool: %s", tool))
	}
}

func jobInputFromArgs(args map[string]any) service.JobInput {
	return service.JobInput{
		ID:                     argInt(args, "id"),
		JobGroup:               argInt(args, "jobGroup"),
		JobDesc:                argStr(args, "jobDesc"),
		Author:                 argStr(args, "author"),
		AlarmEmail:             argStr(args, "alarmEmail"),
		ScheduleType:           argStr(args, "scheduleType"),
		ScheduleConf:           argStr(args, "scheduleConf"),
		MisfireStrategy:        argStr(args, "misfireStrategy"),
		ExecutorRouteStrategy:  argStr(args, "executorRouteStrategy"),
		ExecutorHandler:        argStr(args, "executorHandler"),
		ExecutorParam:          argRawStr(args, "executorParam"),
		ExecutorBlockStrategy:  argStr(args, "executorBlockStrategy"),
		ExecutorTimeout:        argIntPtr(args, "executorTimeout"),
		ExecutorFailRetryCount: argIntPtr(args, "executorFailRetryCount"),
		GlueType:               argStr(args, "glueType"),
		GlueSource:             argRawStr(args, "glueSource"),
		GlueRemark:             argStr(args, "glueRemark"),
		ChildJobID:             argStr(args, "childJobId"),
		DesiredStatus:          argStr(args, "desiredStatus"),
	}
}

func argRawStr(m map[string]any, k string) string {
	if m == nil {
		return ""
	}
	if v, ok := m[k].(string); ok {
		return v
	}
	return ""
}

func argStr(m map[string]any, k string) string {
	if m == nil {
		return ""
	}
	switch v := m[k].(type) {
	case string:
		return strings.TrimSpace(v)
	case json.Number:
		return v.String()
	case float64:
		return fmt.Sprintf("%v", v)
	default:
		return ""
	}
}

func argInt(m map[string]any, k string) int {
	return int(argInt64(m, k))
}

func argInt64(m map[string]any, k string) int64 {
	if m == nil {
		return 0
	}
	switch v := m[k].(type) {
	case int:
		return int64(v)
	case int64:
		return v
	case float64:
		return int64(v)
	case json.Number:
		n, _ := v.Int64()
		return n
	case string:
		var n int64
		_, _ = fmt.Sscanf(strings.TrimSpace(v), "%d", &n)
		return n
	default:
		return 0
	}
}

func argIntPtr(m map[string]any, k string) *int {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	n := argInt(m, k)
	return &n
}

func argBool(m map[string]any, k string) bool {
	if m == nil {
		return false
	}
	switch v := m[k].(type) {
	case bool:
		return v
	case string:
		return strings.EqualFold(v, "true") || v == "1"
	case float64:
		return v != 0
	default:
		return false
	}
}

func argIntSlice(m map[string]any, k string) []int {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	switch v := raw.(type) {
	case []int:
		return v
	case []any:
		out := make([]int, 0, len(v))
		for _, item := range v {
			switch x := item.(type) {
			case float64:
				out = append(out, int(x))
			case int:
				out = append(out, x)
			case json.Number:
				if n, err := x.Int64(); err == nil {
					out = append(out, int(n))
				}
			case string:
				var n int
				if _, err := fmt.Sscanf(strings.TrimSpace(x), "%d", &n); err == nil {
					out = append(out, n)
				}
			}
		}
		return out
	default:
		return nil
	}
}

package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/service"
	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

func TestManifestMCPParityAndSchema(t *testing.T) {
	manifestPath := filepath.Join("..", "..", "..", "manifest.json")
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		t.Fatalf("read manifest.json: %v", err)
	}

	var manifest struct {
		Contributions []struct {
			Type          string `json:"type"`
			ExternalTools bool   `json:"external_tools"`
			AITools       bool   `json:"ai_tools"`
			Toolsets      []struct {
				ID string `json:"id"`
			} `json:"toolsets"`
			Tools map[string]struct {
				Toolset string `json:"toolset"`
				Access  string `json:"access"`
			} `json:"tools"`
		} `json:"contributions"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse manifest.json: %v", err)
	}

	var mcpToolsManifest map[string]struct {
		Toolset string `json:"toolset"`
		Access  string `json:"access"`
	}
	foundMCP := false
	for _, c := range manifest.Contributions {
		if c.Type == "mcp" {
			foundMCP = true
			if !c.ExternalTools || !c.AITools {
				t.Fatalf("expected external_tools and ai_tools to be true")
			}
			if len(c.Toolsets) != 6 {
				t.Fatalf("expected 6 toolsets, got %d", len(c.Toolsets))
			}
			mcpToolsManifest = c.Tools
		}
	}
	if !foundMCP {
		t.Fatalf("manifest.json missing mcp contribution")
	}

	tools := Tools()
	if len(tools) != 27 {
		t.Fatalf("expected 27 MCP tools, got %d", len(tools))
	}
	if len(mcpToolsManifest) != len(tools) {
		t.Fatalf("manifest tools count (%d) != Go Tools() count (%d)", len(mcpToolsManifest), len(tools))
	}

	validProp := regexp.MustCompile(`^[a-zA-Z0-9_]+$`)
	seen := map[string]bool{}
	for _, tool := range tools {
		if seen[tool.Name] {
			t.Fatalf("duplicate tool name: %s", tool.Name)
		}
		seen[tool.Name] = true

		decl, ok := mcpToolsManifest[tool.Name]
		if !ok {
			t.Fatalf("tool %s missing from manifest.json", tool.Name)
		}

		readOnly, _ := tool.Annotations["readOnlyHint"].(bool)
		destructive, _ := tool.Annotations["destructiveHint"].(bool)
		switch decl.Access {
		case "read":
			if !readOnly {
				t.Errorf("read tool %s must set readOnlyHint: true", tool.Name)
			}
			if destructive {
				t.Errorf("read tool %s must not set destructiveHint", tool.Name)
			}
		case "write":
			if readOnly {
				t.Errorf("write tool %s must not set readOnlyHint: true", tool.Name)
			}
		case "full":
			if readOnly {
				t.Errorf("full tool %s must not set readOnlyHint: true", tool.Name)
			}
			if !destructive {
				t.Errorf("full tool %s must set destructiveHint: true", tool.Name)
			}
		default:
			t.Errorf("invalid access level %q on %s", decl.Access, tool.Name)
		}

		props, _ := tool.InputSchema["properties"].(map[string]any)
		for key := range props {
			if !validProp.MatchString(key) {
				t.Errorf("tool %s has non-portable property key %q", tool.Name, key)
			}
			lower := strings.ToLower(key)
			if lower == "connectionid" || lower == "password" || lower == "api_token" || lower == "session_cookie" {
				t.Errorf("tool %s must not declare credential/connection field %q", tool.Name, key)
			}
		}
	}
}

func TestOrchestrationPrimitivesViaMCP(t *testing.T) {
	var updated atomic.Bool
	var stopped atomic.Int32
	var logPoll atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = r.ParseForm()
		switch r.URL.Path {
		case "/xxl-job-admin/login":
			http.SetCookie(w, &http.Cookie{Name: "XXL_JOB_LOGIN_IDENTITY", Value: "tok", Path: "/"})
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/jobgroup/pageList":
			_, _ = w.Write([]byte(`{"recordsTotal":1,"recordsFiltered":1,"data":[{"id":2,"appname":"order-service","title":"订单服务","addressType":0,"addressList":"http://10.0.0.1:9999,http://10.0.0.2:9999"}]}`))
		case "/xxl-job-admin/jobinfo/pageList":
			_, _ = w.Write([]byte(`{"recordsTotal":2,"recordsFiltered":2,"data":[{"id":10,"jobGroup":2,"jobDesc":"同步订单","author":"ops","scheduleType":"CRON","scheduleConf":"0 0 * * * ?","misfireStrategy":"DO_NOTHING","executorRouteStrategy":"FIRST","executorHandler":"orderSyncHandler","executorBlockStrategy":"SERIAL_EXECUTION","glueType":"BEAN","triggerStatus":1},{"id":11,"jobGroup":2,"jobDesc":"清理缓存","author":"ops","scheduleType":"CRON","scheduleConf":"0 0 2 * * ?","misfireStrategy":"DO_NOTHING","executorRouteStrategy":"FIRST","executorHandler":"cacheCleanHandler","executorBlockStrategy":"SERIAL_EXECUTION","glueType":"BEAN","triggerStatus":0}]}`))
		case "/xxl-job-admin/jobinfo/update":
			updated.Store(true)
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/jobinfo/stop":
			stopped.Add(1)
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/jobinfo/trigger":
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/joblog/pageList":
			n := logPoll.Add(1)
			if n == 1 {
				_, _ = w.Write([]byte(`{"recordsTotal":1,"recordsFiltered":1,"data":[{"id":100,"jobGroup":2,"jobId":10,"triggerCode":200,"handleCode":200}]}`))
				return
			}
			_, _ = w.Write([]byte(`{"recordsTotal":2,"recordsFiltered":2,"data":[{"id":101,"jobGroup":2,"jobId":10,"executorAddress":"http://10.0.0.1:9999","triggerCode":200,"handleCode":200,"triggerMsg":"ok","handleMsg":"done"},{"id":100,"jobGroup":2,"jobId":10,"triggerCode":200,"handleCode":200}]}`))
		case "/xxl-job-admin/joblog/logDetailCat":
			_, _ = w.Write([]byte(`{"code":200,"content":{"fromLineNum":1,"toLineNum":2,"logContent":"line1\nfinished ok","isEnd":true}}`))
		case "/xxl-job-admin/joblog/clearLog":
			_, _ = w.Write([]byte(`{"code":200}`))
		}
	}))
	defer srv.Close()

	client, err := xxljob.NewClient(xxljob.EndpointConfig{
		BaseURL:  srv.URL + "/xxl-job-admin",
		Username: "admin",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(client)
	ctx := context.Background()

	// 1. check_executor_health
	hRes := Call(ctx, svc, "check_executor_health", map[string]any{"appname": "order-service", "minOnlineNodes": 2})
	if isErr, _ := hRes["isError"].(bool); isErr {
		t.Fatalf("check_executor_health error: %+v", hRes)
	}
	hText := hRes["content"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(hText, `"healthy": true`) || !strings.Contains(hText, `"onlineCount": 2`) {
		t.Fatalf("unexpected health response: %s", hText)
	}

	// 2. upsert_job matches existing handler and updates instead of creating
	uRes := Call(ctx, svc, "upsert_job", map[string]any{
		"jobGroup":        2,
		"jobDesc":         "同步订单",
		"author":          "ops",
		"executorHandler": "orderSyncHandler",
		"scheduleConf":    "0 */5 * * * ?",
	})
	if isErr, _ := uRes["isError"].(bool); isErr || !updated.Load() {
		t.Fatalf("upsert_job expected update, res=%+v updated=%v", uRes, updated.Load())
	}

	// 3. batch_job_action captures previousStates & skips already-stopped jobs
	bRes := Call(ctx, svc, "batch_job_action", map[string]any{
		"action":             "stop",
		"jobGroup":           2,
		"onlyMatchingStatus": true,
	})
	if isErr, _ := bRes["isError"].(bool); isErr {
		t.Fatalf("batch_job_action error: %+v", bRes)
	}
	bText := bRes["content"].([]any)[0].(map[string]any)["text"].(string)
	if stopped.Load() != 1 || !strings.Contains(bText, `"skipped": 1`) || !strings.Contains(bText, `"previousTriggerStatus": 1`) {
		t.Fatalf("unexpected batch_job_action result (stopped=%d): %s", stopped.Load(), bText)
	}

	// 4. trigger_and_wait detects new log ID 101 and returns logTail
	wRes := Call(ctx, svc, "trigger_and_wait", map[string]any{
		"jobId":          10,
		"jobGroup":       2,
		"timeoutSecs":    10,
		"pollIntervalMs": 200,
	})
	if isErr, _ := wRes["isError"].(bool); isErr {
		t.Fatalf("trigger_and_wait error: %+v", wRes)
	}
	wText := wRes["content"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(wText, `"success": true`) || !strings.Contains(wText, `"logId": 101`) || !strings.Contains(wText, "finished ok") {
		t.Fatalf("unexpected trigger_and_wait result: %s", wText)
	}

	// 5. clear_log
	cRes := Call(ctx, svc, "clear_log", map[string]any{"jobGroup": 2, "jobId": 10, "type": 1})
	if isErr, _ := cRes["isError"].(bool); isErr {
		t.Fatalf("clear_log error: %+v", cRes)
	}
}

func TestDashboardOverviewBoundsLogQueries(t *testing.T) {
	var seenFailFilter, seenRunFilter atomic.Value
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = r.ParseForm()
		switch r.URL.Path {
		case "/xxl-job-admin/login":
			http.SetCookie(w, &http.Cookie{Name: "XXL_JOB_LOGIN_IDENTITY", Value: "tok", Path: "/"})
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/jobgroup/pageList":
			_, _ = w.Write([]byte(`{"recordsTotal":0,"recordsFiltered":0,"data":[]}`))
		case "/xxl-job-admin/jobinfo/pageList":
			_, _ = w.Write([]byte(`{"recordsTotal":0,"recordsFiltered":0,"data":[]}`))
		case "/xxl-job-admin/chartInfo":
			_, _ = w.Write([]byte(`{"code":200,"content":{"triggerDayList":[],"triggerDayCountRunningList":[],"triggerDayCountSucList":[],"triggerDayCountFailList":[]}}`))
		case "/xxl-job-admin/joblog/pageList":
			ft := r.FormValue("filterTime")
			switch r.FormValue("logStatus") {
			case "2":
				seenFailFilter.Store(ft)
			case "3":
				seenRunFilter.Store(ft)
			}
			_, _ = w.Write([]byte(`{"recordsTotal":0,"recordsFiltered":0,"data":[]}`))
		}
	}))
	defer srv.Close()

	client, err := xxljob.NewClient(xxljob.EndpointConfig{
		BaseURL:  srv.URL + "/xxl-job-admin",
		Username: "admin",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(client)
	res := Call(context.Background(), svc, "get_dashboard_overview", nil)
	if isErr, _ := res["isError"].(bool); isErr {
		t.Fatalf("get_dashboard_overview error: %+v", res)
	}
	failFT, _ := seenFailFilter.Load().(string)
	runFT, _ := seenRunFilter.Load().(string)
	if !strings.Contains(failFT, " - ") || !strings.Contains(runFT, " - ") {
		t.Fatalf("expected bounded filterTime ('start - end') on dashboard log queries, got fail=%q run=%q", failFT, runFT)
	}

	// Verify skipLogs=true skips /joblog/pageList entirely.
	seenFailFilter.Store("")
	seenRunFilter.Store("")
	skipped, skipErr := svc.Overview(context.Background(), "", "", true)
	if skipErr != nil {
		t.Fatalf("Overview(skipLogs=true) failed: %v", skipErr)
	}
	if len(skipped.PartialErrors) != 0 {
		t.Fatalf("expected no partial errors with skipLogs=true, got %v", skipped.PartialErrors)
	}
	if gotFail, _ := seenFailFilter.Load().(string); gotFail != "" {
		t.Fatalf("expected failed_logs skipped, got filterTime=%q", gotFail)
	}
	if gotRun, _ := seenRunFilter.Load().(string); gotRun != "" {
		t.Fatalf("expected running_logs skipped, got filterTime=%q", gotRun)
	}
}

func TestListLogsDefaultsBoundedFilterTime(t *testing.T) {
	var seenFilter atomic.Value
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = r.ParseForm()
		switch r.URL.Path {
		case "/xxl-job-admin/login":
			http.SetCookie(w, &http.Cookie{Name: "XXL_JOB_LOGIN_IDENTITY", Value: "tok", Path: "/"})
			_, _ = w.Write([]byte(`{"code":200}`))
		case "/xxl-job-admin/joblog/pageList":
			seenFilter.Store(r.FormValue("filterTime"))
			_, _ = w.Write([]byte(`{"recordsTotal":0,"recordsFiltered":0,"data":[]}`))
		}
	}))
	defer srv.Close()

	client, err := xxljob.NewClient(xxljob.EndpointConfig{
		BaseURL:  srv.URL + "/xxl-job-admin",
		Username: "admin",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(client)
	res := Call(context.Background(), svc, "list_logs", map[string]any{"jobId": 334})
	if isErr, _ := res["isError"].(bool); isErr {
		t.Fatalf("list_logs error: %+v", res)
	}
	got, _ := seenFilter.Load().(string)
	if !strings.Contains(got, " - ") {
		t.Fatalf("expected bounded default filterTime ('start - end') on MCP list_logs, got %q", got)
	}
}

package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

type LogFilter struct {
	JobGroup   int    `json:"jobGroup"`
	JobID      int    `json:"jobId"`
	LogStatus  int    `json:"logStatus"` // 0=all, 1=success, 2=fail, 3=running
	FilterTime string `json:"filterTime"`
	Start      int    `json:"start"`
	Length     int    `json:"length"`
}

type TriggerAndWaitInput struct {
	JobID          int    `json:"jobId"`
	JobGroup       int    `json:"jobGroup"`
	ExecutorParam  string `json:"executorParam"`
	AddressList    string `json:"addressList"`
	TimeoutSecs    int    `json:"timeoutSecs"`
	PollIntervalMs int    `json:"pollIntervalMs"`
	TailLines      int    `json:"tailLines"`
}

type TriggerAndWaitResult struct {
	Triggered       bool   `json:"triggered"`
	Completed       bool   `json:"completed"`
	TimedOut        bool   `json:"timedOut"`
	Success         bool   `json:"success"`
	JobID           int    `json:"jobId"`
	JobGroup        int    `json:"jobGroup"`
	LogID           int64  `json:"logId"`
	TriggerCode     int    `json:"triggerCode"`
	TriggerMsg      string `json:"triggerMsg,omitempty"`
	HandleCode      int    `json:"handleCode"`
	HandleMsg       string `json:"handleMsg,omitempty"`
	ExecutorAddress string `json:"executorAddress,omitempty"`
	DurationMs      int64  `json:"durationMs"`
	LogTail         string `json:"logTail,omitempty"`
}

func (s *Service) ListLogs(ctx context.Context, f LogFilter) (xxljob.PageResult[xxljob.JobLog], *xxljob.APIError) {
	if f.Start < 0 {
		f.Start = 0
	}
	if f.Length <= 0 {
		f.Length = 20
	}
	if f.Length > 200 {
		f.Length = 200
	}

	form := url.Values{}
	form.Set("jobGroup", strconv.Itoa(f.JobGroup))
	form.Set("jobId", strconv.Itoa(f.JobID))
	form.Set("logStatus", strconv.Itoa(f.LogStatus))
	form.Set("filterTime", strings.TrimSpace(f.FilterTime))
	form.Set("start", strconv.Itoa(f.Start))
	form.Set("length", strconv.Itoa(f.Length))

	raw, err := s.client.PostForm(ctx, "/joblog/pageList", form)
	if err != nil {
		return xxljob.PageResult[xxljob.JobLog]{}, err
	}
	var page xxljob.PageResponse[xxljob.JobLog]
	if uErr := json.Unmarshal(raw, &page); uErr != nil {
		return xxljob.PageResult[xxljob.JobLog]{}, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析调度日志失败", uErr.Error())
	}
	items := page.Data
	if items == nil {
		items = []xxljob.JobLog{}
	}
	total := page.RecordsFiltered
	if total == 0 && len(items) > 0 {
		total = page.RecordsTotal
	}
	if total == 0 && len(items) > 0 {
		total = len(items)
	}
	return xxljob.PageResult[xxljob.JobLog]{
		Items: items,
		Total: total,
		Start: f.Start,
		Limit: f.Length,
	}, nil
}

func (s *Service) GetJobsByGroup(ctx context.Context, jobGroup int) ([]xxljob.JobInfo, *xxljob.APIError) {
	form := url.Values{}
	form.Set("jobGroup", strconv.Itoa(jobGroup))

	env, err := s.client.PostFormEnvelope(ctx, "/joblog/getJobsByGroup", form)
	if err != nil {
		return nil, err
	}
	payload := env.Payload()
	if len(payload) == 0 {
		return []xxljob.JobInfo{}, nil
	}
	var items []xxljob.JobInfo
	if uErr := json.Unmarshal(payload, &items); uErr != nil {
		return nil, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析执行器任务选项失败", uErr.Error())
	}
	if items == nil {
		items = []xxljob.JobInfo{}
	}
	return items, nil
}

// LogDetailCat fetches incremental log output from the remote executor.
// Passes both logId (2.4.0+) and id/executorAddress/triggerTime (2.3.x compat).
func (s *Service) LogDetailCat(ctx context.Context, logID int64, fromLineNum int, executorAddress string, triggerTime int64) (xxljob.LogResult, *xxljob.APIError) {
	if logID <= 0 {
		return xxljob.LogResult{}, xxljob.NewError(xxljob.ErrInvalidParams, "日志 ID 必须大于 0")
	}
	if fromLineNum <= 0 {
		fromLineNum = 1
	}

	form := url.Values{}
	form.Set("logId", strconv.FormatInt(logID, 10))
	form.Set("id", strconv.FormatInt(logID, 10))
	form.Set("fromLineNum", strconv.Itoa(fromLineNum))
	if strings.TrimSpace(executorAddress) != "" {
		form.Set("executorAddress", strings.TrimSpace(executorAddress))
	}
	if triggerTime > 0 {
		form.Set("triggerTime", strconv.FormatInt(triggerTime, 10))
	}

	env, err := s.client.PostFormEnvelope(ctx, "/joblog/logDetailCat", form)
	if err != nil {
		return xxljob.LogResult{}, err
	}
	payload := env.Payload()
	if len(payload) == 0 {
		return xxljob.LogResult{FromLineNum: fromLineNum, ToLineNum: fromLineNum, IsEnd: true}, nil
	}
	var res xxljob.LogResult
	if uErr := json.Unmarshal(payload, &res); uErr != nil {
		return xxljob.LogResult{}, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析日志详情失败", uErr.Error())
	}
	return res, nil
}

func (s *Service) KillLog(ctx context.Context, id int64) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "日志 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.FormatInt(id, 10))
	if _, err := s.client.PostFormEnvelope(ctx, "/joblog/logKill", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id}, nil
}

// ClearLog clears historical logs using XXL-JOB's official clear type (1..9).
func (s *Service) ClearLog(ctx context.Context, jobGroup, jobID, clearType int) (map[string]any, *xxljob.APIError) {
	if clearType < 1 || clearType > 9 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "清理类型必须为 1–9")
	}
	form := url.Values{}
	form.Set("jobGroup", strconv.Itoa(jobGroup))
	form.Set("jobId", strconv.Itoa(jobID))
	form.Set("type", strconv.Itoa(clearType))
	if _, err := s.client.PostFormEnvelope(ctx, "/joblog/clearLog", form); err != nil {
		return nil, err
	}
	return map[string]any{
		"success":  true,
		"jobGroup": jobGroup,
		"jobId":    jobID,
		"type":     clearType,
	}, nil
}

// TriggerAndWait triggers a job once and polls until the resulting execution
// log reaches a terminal state or the timeout expires. Ideal for release pipelines.
func (s *Service) TriggerAndWait(ctx context.Context, in TriggerAndWaitInput) (TriggerAndWaitResult, *xxljob.APIError) {
	if in.JobID <= 0 {
		return TriggerAndWaitResult{}, xxljob.NewError(xxljob.ErrInvalidParams, "jobId 必须大于 0")
	}
	timeoutSecs := in.TimeoutSecs
	if timeoutSecs <= 0 {
		timeoutSecs = 120
	}
	if timeoutSecs < 5 {
		timeoutSecs = 5
	}
	if timeoutSecs > 600 {
		timeoutSecs = 600
	}
	pollMs := in.PollIntervalMs
	if pollMs <= 0 {
		pollMs = 1500
	}
	if pollMs < 200 {
		pollMs = 200
	}
	if pollMs > 10000 {
		pollMs = 10000
	}
	tailLines := in.TailLines
	if tailLines <= 0 {
		tailLines = 50
	}
	if tailLines > 500 {
		tailLines = 500
	}

	jobGroup := in.JobGroup
	if jobGroup <= 0 {
		if job, findErr := s.FindJobByID(ctx, in.JobID, 0); findErr == nil && job != nil {
			jobGroup = job.JobGroup
		}
	}

	// Bound log queries to a narrow window around now so MySQL hits I_trigger_time
	// instead of performing a full-table scan on large xxl_job_log tables.
	pollWindowStart := time.Now().Add(-1 * time.Hour).Format("2006-01-02 15:04:05")
	pollWindowEnd := time.Now().Add(24 * time.Hour).Format("2006-01-02 15:04:05")
	pollFilterTime := fmt.Sprintf("%s - %s", pollWindowStart, pollWindowEnd)

	// Capture baseline max log ID for this job so we track the newly triggered run.
	var baselineID int64
	if existingLogs, err := s.ListLogs(ctx, LogFilter{JobGroup: jobGroup, JobID: in.JobID, FilterTime: pollFilterTime, Start: 0, Length: 5}); err == nil {
		for _, l := range existingLogs.Items {
			if l.ID > baselineID {
				baselineID = l.ID
			}
		}
	}

	startTime := time.Now()
	if _, err := s.TriggerJob(ctx, in.JobID, in.ExecutorParam, in.AddressList); err != nil {
		return TriggerAndWaitResult{}, err
	}

	res := TriggerAndWaitResult{
		Triggered: true,
		JobID:     in.JobID,
		JobGroup:  jobGroup,
	}

	waitCtx, cancel := context.WithTimeout(ctx, time.Duration(timeoutSecs)*time.Second)
	defer cancel()

	ticker := time.NewTicker(time.Duration(pollMs) * time.Millisecond)
	defer ticker.Stop()

	var tracked *xxljob.JobLog
	for {
		logs, listErr := s.ListLogs(waitCtx, LogFilter{JobGroup: jobGroup, JobID: in.JobID, FilterTime: pollFilterTime, Start: 0, Length: 5})
		if listErr == nil {
			for i := range logs.Items {
				item := logs.Items[i]
				if tracked != nil && item.ID == tracked.ID {
					copyItem := item
					tracked = &copyItem
					break
				}
				if tracked == nil && item.ID > baselineID {
					copyItem := item
					tracked = &copyItem
					break
				}
			}
		}

		if tracked != nil {
			res.LogID = tracked.ID
			res.TriggerCode = tracked.TriggerCode
			res.TriggerMsg = tracked.TriggerMsg
			res.HandleCode = tracked.HandleCode
			res.HandleMsg = tracked.HandleMsg
			res.ExecutorAddress = tracked.ExecutorAddress

			// Terminal state: trigger failed (code != 0 && code != 200) OR handle finished (handleCode != 0).
			if tracked.TriggerCode != 0 && (tracked.TriggerCode != 200 || tracked.HandleCode != 0) {
				res.Completed = true
				res.Success = tracked.TriggerCode == 200 && tracked.HandleCode == 200
				break
			}
		}

		select {
		case <-waitCtx.Done():
			res.TimedOut = true
			res.DurationMs = time.Since(startTime).Milliseconds()
			if tracked != nil {
				res.LogTail = s.fetchLogTail(ctx, tracked.ID, tracked.ExecutorAddress, tailLines)
			}
			if res.LogID == 0 {
				res.HandleMsg = fmt.Sprintf("已触发但等待 %ds 未发现新调度日志", timeoutSecs)
			} else {
				res.HandleMsg = fmt.Sprintf("任务仍在执行中，已达到等待超时时间 %ds", timeoutSecs)
			}
			return res, nil
		case <-ticker.C:
		}
	}

	res.DurationMs = time.Since(startTime).Milliseconds()
	if tracked != nil {
		res.LogTail = s.fetchLogTail(ctx, tracked.ID, tracked.ExecutorAddress, tailLines)
	}
	return res, nil
}

func (s *Service) fetchLogTail(ctx context.Context, logID int64, executorAddress string, tailLines int) string {
	tailCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	detail, err := s.LogDetailCat(tailCtx, logID, 1, executorAddress, 0)
	if err != nil || detail.LogContent == "" {
		return ""
	}
	lines := strings.Split(strings.ReplaceAll(detail.LogContent, "\r\n", "\n"), "\n")
	if len(lines) <= tailLines {
		return detail.LogContent
	}
	return strings.Join(lines[len(lines)-tailLines:], "\n")
}

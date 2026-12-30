package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"
	"strings"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

type JobFilter struct {
	JobGroup        int    `json:"jobGroup"`
	TriggerStatus   *int   `json:"triggerStatus"`
	JobDesc         string `json:"jobDesc"`
	ExecutorHandler string `json:"executorHandler"`
	Author          string `json:"author"`
	Start           int    `json:"start"`
	Length          int    `json:"length"`
}

type JobInput struct {
	ID                     int    `json:"id"`
	JobGroup               int    `json:"jobGroup"`
	JobDesc                string `json:"jobDesc"`
	Author                 string `json:"author"`
	AlarmEmail             string `json:"alarmEmail"`
	ScheduleType           string `json:"scheduleType"`
	ScheduleConf           string `json:"scheduleConf"`
	MisfireStrategy        string `json:"misfireStrategy"`
	ExecutorRouteStrategy  string `json:"executorRouteStrategy"`
	ExecutorHandler        string `json:"executorHandler"`
	ExecutorParam          string `json:"executorParam"`
	ExecutorBlockStrategy  string `json:"executorBlockStrategy"`
	ExecutorTimeout        *int   `json:"executorTimeout"`
	ExecutorFailRetryCount *int   `json:"executorFailRetryCount"`
	GlueType               string `json:"glueType"`
	GlueSource             string `json:"glueSource"`
	GlueRemark             string `json:"glueRemark"`
	ChildJobID             string `json:"childJobId"`
	// Optional field used by upsert_job to align running state after sync.
	DesiredStatus string `json:"desiredStatus"`
}

type UpsertJobResult struct {
	Action    string `json:"action"` // "created" or "updated"
	JobID     int    `json:"jobId"`
	MatchedBy string `json:"matchedBy,omitempty"`
	Status    string `json:"status,omitempty"`
}

type JobStateSnapshot struct {
	ID                    int    `json:"id"`
	JobGroup              int    `json:"jobGroup"`
	JobDesc               string `json:"jobDesc"`
	ExecutorHandler       string `json:"executorHandler"`
	PreviousTriggerStatus int    `json:"previousTriggerStatus"`
}

type BatchActionItemResult struct {
	ID      int    `json:"id"`
	JobDesc string `json:"jobDesc"`
	Result  string `json:"result"` // "succeeded", "skipped", "failed"
	Error   string `json:"error,omitempty"`
}

type BatchJobActionResult struct {
	Action         string                  `json:"action"`
	Total          int                     `json:"total"`
	Succeeded      int                     `json:"succeeded"`
	Skipped        int                     `json:"skipped"`
	Failed         int                     `json:"failed"`
	PreviousStates []JobStateSnapshot      `json:"previousStates"`
	Results        []BatchActionItemResult `json:"results"`
}

func (s *Service) ListJobs(ctx context.Context, f JobFilter) (xxljob.PageResult[xxljob.JobInfo], *xxljob.APIError) {
	if f.Start < 0 {
		f.Start = 0
	}
	if f.Length <= 0 {
		f.Length = 50
	}
	if f.Length > 500 {
		f.Length = 500
	}
	triggerStatus := -1
	if f.TriggerStatus != nil {
		triggerStatus = *f.TriggerStatus
	}

	form := url.Values{}
	form.Set("jobGroup", strconv.Itoa(f.JobGroup))
	form.Set("triggerStatus", strconv.Itoa(triggerStatus))
	form.Set("jobDesc", strings.TrimSpace(f.JobDesc))
	form.Set("executorHandler", strings.TrimSpace(f.ExecutorHandler))
	form.Set("author", strings.TrimSpace(f.Author))
	form.Set("start", strconv.Itoa(f.Start))
	form.Set("length", strconv.Itoa(f.Length))

	raw, err := s.client.PostForm(ctx, "/jobinfo/pageList", form)
	if err != nil {
		return xxljob.PageResult[xxljob.JobInfo]{}, err
	}
	var page xxljob.PageResponse[xxljob.JobInfo]
	if uErr := json.Unmarshal(raw, &page); uErr != nil {
		return xxljob.PageResult[xxljob.JobInfo]{}, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析任务列表失败", uErr.Error())
	}
	items := page.Data
	if items == nil {
		items = []xxljob.JobInfo{}
	}
	total := page.RecordsFiltered
	if total == 0 && len(items) > 0 {
		total = page.RecordsTotal
	}
	if total == 0 && len(items) > 0 {
		total = len(items)
	}
	return xxljob.PageResult[xxljob.JobInfo]{
		Items: items,
		Total: total,
		Start: f.Start,
		Limit: f.Length,
	}, nil
}

// FindJobByID locates a single job using /jobinfo/pageList across a group (or all groups).
func (s *Service) FindJobByID(ctx context.Context, id int, jobGroup int) (*xxljob.JobInfo, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	start := 0
	const pageSize = 200
	for i := 0; i < 10; i++ {
		page, err := s.ListJobs(ctx, JobFilter{
			JobGroup: jobGroup,
			Start:    start,
			Length:   pageSize,
		})
		if err != nil {
			return nil, err
		}
		for idx := range page.Items {
			if page.Items[idx].ID == id {
				job := page.Items[idx]
				return &job, nil
			}
		}
		start += len(page.Items)
		if len(page.Items) == 0 || start >= page.Total {
			break
		}
	}
	return nil, xxljob.NewError(xxljob.ErrNotFound, fmt.Sprintf("未找到任务 ID=%d", id))
}

func applyJobDefaults(in *JobInput) {
	if strings.TrimSpace(in.ScheduleType) == "" {
		in.ScheduleType = "CRON"
	}
	if strings.TrimSpace(in.MisfireStrategy) == "" {
		in.MisfireStrategy = "DO_NOTHING"
	}
	if strings.TrimSpace(in.ExecutorRouteStrategy) == "" {
		in.ExecutorRouteStrategy = "FIRST"
	}
	if strings.TrimSpace(in.ExecutorBlockStrategy) == "" {
		in.ExecutorBlockStrategy = "SERIAL_EXECUTION"
	}
	if strings.TrimSpace(in.GlueType) == "" {
		in.GlueType = "BEAN"
	}
	if strings.TrimSpace(in.GlueRemark) == "" {
		in.GlueRemark = "GLUE代码初始化"
	}
}

func buildJobForm(in JobInput, includeID bool) url.Values {
	form := url.Values{}
	if includeID {
		form.Set("id", strconv.Itoa(in.ID))
	}
	form.Set("jobGroup", strconv.Itoa(in.JobGroup))
	form.Set("jobDesc", strings.TrimSpace(in.JobDesc))
	form.Set("author", strings.TrimSpace(in.Author))
	form.Set("alarmEmail", strings.TrimSpace(in.AlarmEmail))
	form.Set("scheduleType", strings.TrimSpace(in.ScheduleType))
	form.Set("scheduleConf", strings.TrimSpace(in.ScheduleConf))
	form.Set("misfireStrategy", strings.TrimSpace(in.MisfireStrategy))
	form.Set("executorRouteStrategy", strings.TrimSpace(in.ExecutorRouteStrategy))
	form.Set("executorHandler", strings.TrimSpace(in.ExecutorHandler))
	form.Set("executorParam", in.ExecutorParam)
	form.Set("executorBlockStrategy", strings.TrimSpace(in.ExecutorBlockStrategy))
	timeout := 0
	if in.ExecutorTimeout != nil && *in.ExecutorTimeout >= 0 {
		timeout = *in.ExecutorTimeout
	}
	retries := 0
	if in.ExecutorFailRetryCount != nil && *in.ExecutorFailRetryCount >= 0 {
		retries = *in.ExecutorFailRetryCount
	}
	form.Set("executorTimeout", strconv.Itoa(timeout))
	form.Set("executorFailRetryCount", strconv.Itoa(retries))
	form.Set("glueType", strings.TrimSpace(in.GlueType))
	if !includeID {
		form.Set("glueSource", in.GlueSource)
		form.Set("glueRemark", strings.TrimSpace(in.GlueRemark))
	}
	form.Set("childJobId", strings.TrimSpace(in.ChildJobID))
	return form
}

func parseReturnedJobID(payload json.RawMessage) int {
	trimmed := strings.TrimSpace(string(payload))
	if trimmed == "" || trimmed == "null" {
		return 0
	}
	var idInt int
	if err := json.Unmarshal(payload, &idInt); err == nil {
		return idInt
	}
	var idStr string
	if err := json.Unmarshal(payload, &idStr); err == nil {
		v, _ := strconv.Atoi(strings.TrimSpace(idStr))
		return v
	}
	return 0
}

func (s *Service) CreateJob(ctx context.Context, in JobInput) (map[string]any, *xxljob.APIError) {
	applyJobDefaults(&in)
	if in.JobGroup <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "请选择执行器")
	}
	if strings.TrimSpace(in.JobDesc) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务描述不能为空")
	}
	if strings.TrimSpace(in.Author) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "负责人不能为空")
	}
	if in.ScheduleType != "NONE" && strings.TrimSpace(in.ScheduleConf) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "请填写调度配置（Cron 或固定频率秒数）")
	}
	if in.GlueType == "BEAN" && strings.TrimSpace(in.ExecutorHandler) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "BEAN 模式下 JobHandler 不能为空")
	}

	form := buildJobForm(in, false)
	env, err := s.client.PostFormEnvelope(ctx, "/jobinfo/add", form)
	if err != nil {
		return nil, err
	}
	newID := parseReturnedJobID(env.Payload())
	return map[string]any{
		"success": true,
		"id":      newID,
	}, nil
}

// UpdateJob merges partial updates with the existing job definition so MCP or
// automation callers never accidentally clear omitted required fields.
func (s *Service) UpdateJob(ctx context.Context, in JobInput) (map[string]any, *xxljob.APIError) {
	if in.ID <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}

	existing, findErr := s.FindJobByID(ctx, in.ID, in.JobGroup)
	if findErr == nil && existing != nil {
		if in.JobGroup <= 0 {
			in.JobGroup = existing.JobGroup
		}
		if strings.TrimSpace(in.JobDesc) == "" {
			in.JobDesc = existing.JobDesc
		}
		if strings.TrimSpace(in.Author) == "" {
			in.Author = existing.Author
		}
		if in.AlarmEmail == "" {
			in.AlarmEmail = existing.AlarmEmail
		}
		if strings.TrimSpace(in.ScheduleType) == "" {
			in.ScheduleType = existing.ScheduleType
		}
		if strings.TrimSpace(in.ScheduleConf) == "" && in.ScheduleType == existing.ScheduleType {
			in.ScheduleConf = existing.ScheduleConf
		}
		if strings.TrimSpace(in.MisfireStrategy) == "" {
			in.MisfireStrategy = existing.MisfireStrategy
		}
		if strings.TrimSpace(in.ExecutorRouteStrategy) == "" {
			in.ExecutorRouteStrategy = existing.ExecutorRouteStrategy
		}
		if strings.TrimSpace(in.ExecutorHandler) == "" {
			in.ExecutorHandler = existing.ExecutorHandler
		}
		if in.ExecutorParam == "" {
			in.ExecutorParam = existing.ExecutorParam
		}
		if strings.TrimSpace(in.ExecutorBlockStrategy) == "" {
			in.ExecutorBlockStrategy = existing.ExecutorBlockStrategy
		}
		if in.ExecutorTimeout == nil {
			v := existing.ExecutorTimeout
			in.ExecutorTimeout = &v
		}
		if in.ExecutorFailRetryCount == nil {
			v := existing.ExecutorFailRetryCount
			in.ExecutorFailRetryCount = &v
		}
		if strings.TrimSpace(in.GlueType) == "" {
			in.GlueType = existing.GlueType
		}
		if in.ChildJobID == "" {
			in.ChildJobID = existing.ChildJobID
		}
	}

	applyJobDefaults(&in)
	if in.JobGroup <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "执行器 ID 必须大于 0")
	}
	if strings.TrimSpace(in.JobDesc) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务描述不能为空")
	}
	if strings.TrimSpace(in.Author) == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "负责人不能为空")
	}

	form := buildJobForm(in, true)
	if _, err := s.client.PostFormEnvelope(ctx, "/jobinfo/update", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": in.ID}, nil
}

func (s *Service) DeleteJob(ctx context.Context, id int) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))
	if _, err := s.client.PostFormEnvelope(ctx, "/jobinfo/remove", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id}, nil
}

func (s *Service) StartJob(ctx context.Context, id int) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))
	if _, err := s.client.PostFormEnvelope(ctx, "/jobinfo/start", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id, "triggerStatus": 1}, nil
}

func (s *Service) StopJob(ctx context.Context, id int) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))
	if _, err := s.client.PostFormEnvelope(ctx, "/jobinfo/stop", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id, "triggerStatus": 0}, nil
}

func (s *Service) TriggerJob(ctx context.Context, id int, executorParam, addressList string) (map[string]any, *xxljob.APIError) {
	if id <= 0 {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "任务 ID 必须大于 0")
	}
	form := url.Values{}
	form.Set("id", strconv.Itoa(id))
	form.Set("executorParam", executorParam)
	form.Set("addressList", strings.TrimSpace(addressList))
	if _, err := s.client.PostFormEnvelope(ctx, "/jobinfo/trigger", form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id}, nil
}

func (s *Service) NextTriggerTime(ctx context.Context, scheduleType, scheduleConf string) ([]string, *xxljob.APIError) {
	st := strings.TrimSpace(scheduleType)
	if st == "" {
		st = "CRON"
	}
	sc := strings.TrimSpace(scheduleConf)
	if sc == "" {
		return nil, xxljob.NewError(xxljob.ErrInvalidParams, "调度配置不能为空")
	}
	form := url.Values{}
	form.Set("scheduleType", st)
	form.Set("scheduleConf", sc)
	env, err := s.client.PostFormEnvelope(ctx, "/jobinfo/nextTriggerTime", form)
	if err != nil {
		return nil, err
	}
	payload := env.Payload()
	if len(payload) == 0 {
		return []string{}, nil
	}
	var times []string
	if uErr := json.Unmarshal(payload, &times); uErr != nil {
		return nil, xxljob.NewErrorWithDetail(xxljob.ErrUpstream, "解析下次执行时间失败", uErr.Error())
	}
	if times == nil {
		times = []string{}
	}
	return times, nil
}

// UpsertJob is an idempotent release-orchestration primitive: matches an
// existing job within jobGroup by executorHandler (for BEAN) or jobDesc, then
// updates it in-place or creates a new one.
func (s *Service) UpsertJob(ctx context.Context, in JobInput) (UpsertJobResult, *xxljob.APIError) {
	applyJobDefaults(&in)
	if in.JobGroup <= 0 {
		return UpsertJobResult{}, xxljob.NewError(xxljob.ErrInvalidParams, "jobGroup 必须大于 0")
	}

	var matched *xxljob.JobInfo
	matchedBy := ""

	handler := strings.TrimSpace(in.ExecutorHandler)
	desc := strings.TrimSpace(in.JobDesc)

	if handler != "" && in.GlueType == "BEAN" {
		page, err := s.ListJobs(ctx, JobFilter{
			JobGroup:        in.JobGroup,
			ExecutorHandler: handler,
			Start:           0,
			Length:          50,
		})
		if err != nil {
			return UpsertJobResult{}, err
		}
		for i := range page.Items {
			if page.Items[i].ExecutorHandler == handler && (desc == "" || page.Items[i].JobDesc == desc) {
				candidate := page.Items[i]
				matched = &candidate
				matchedBy = "executorHandler"
				break
			}
		}
		if matched == nil && len(page.Items) == 1 && page.Items[0].ExecutorHandler == handler {
			candidate := page.Items[0]
			matched = &candidate
			matchedBy = "executorHandler"
		}
	}

	if matched == nil && desc != "" {
		page, err := s.ListJobs(ctx, JobFilter{
			JobGroup: in.JobGroup,
			JobDesc:  desc,
			Start:    0,
			Length:   50,
		})
		if err != nil {
			return UpsertJobResult{}, err
		}
		for i := range page.Items {
			if page.Items[i].JobDesc == desc {
				candidate := page.Items[i]
				matched = &candidate
				matchedBy = "jobDesc"
				break
			}
		}
	}

	var result UpsertJobResult
	if matched != nil {
		in.ID = matched.ID
		if _, err := s.UpdateJob(ctx, in); err != nil {
			return UpsertJobResult{}, err
		}
		result = UpsertJobResult{
			Action:    "updated",
			JobID:     matched.ID,
			MatchedBy: matchedBy,
		}
	} else {
		created, err := s.CreateJob(ctx, in)
		if err != nil {
			return UpsertJobResult{}, err
		}
		newID, _ := created["id"].(int)
		result = UpsertJobResult{
			Action: "created",
			JobID:  newID,
		}
	}

	desired := strings.ToLower(strings.TrimSpace(in.DesiredStatus))
	if result.JobID > 0 && (desired == "running" || desired == "start" || desired == "stopped" || desired == "stop") {
		if desired == "running" || desired == "start" {
			if _, err := s.StartJob(ctx, result.JobID); err != nil {
				return result, err
			}
			result.Status = "running"
		} else {
			if _, err := s.StopJob(ctx, result.JobID); err != nil {
				return result, err
			}
			result.Status = "stopped"
		}
	}
	return result, nil
}

// BatchJobAction starts or stops a list of jobs (or all jobs in a jobGroup),
// returning previousStates snapshots for safe rollback/restore after release.
func (s *Service) BatchJobAction(ctx context.Context, action string, jobGroup int, jobIDs []int, onlyMatchingStatus bool) (BatchJobActionResult, *xxljob.APIError) {
	act := strings.ToLower(strings.TrimSpace(action))
	if act != "start" && act != "stop" {
		return BatchJobActionResult{}, xxljob.NewError(xxljob.ErrInvalidParams, "action 仅支持 start 或 stop")
	}
	if len(jobIDs) == 0 && jobGroup <= 0 {
		return BatchJobActionResult{}, xxljob.NewError(xxljob.ErrInvalidParams, "请指定 jobIds 或 jobGroup")
	}

	idSet := map[int]bool{}
	for _, id := range jobIDs {
		if id > 0 {
			idSet[id] = true
		}
	}

	targets := make([]xxljob.JobInfo, 0)
	if len(idSet) > 0 {
		// Load jobs to capture accurate previous trigger status snapshots.
		page, err := s.ListJobs(ctx, JobFilter{JobGroup: jobGroup, Start: 0, Length: 500})
		if err != nil {
			return BatchJobActionResult{}, err
		}
		found := map[int]bool{}
		for _, item := range page.Items {
			if idSet[item.ID] {
				targets = append(targets, item)
				found[item.ID] = true
			}
		}
		for _, id := range jobIDs {
			if id > 0 && !found[id] {
				targets = append(targets, xxljob.JobInfo{ID: id, JobGroup: jobGroup, TriggerStatus: -1})
			}
		}
	} else {
		start := 0
		for i := 0; i < 10; i++ {
			page, err := s.ListJobs(ctx, JobFilter{JobGroup: jobGroup, Start: start, Length: 200})
			if err != nil {
				return BatchJobActionResult{}, err
			}
			targets = append(targets, page.Items...)
			start += len(page.Items)
			if len(page.Items) == 0 || start >= page.Total {
				break
			}
		}
	}

	res := BatchJobActionResult{
		Action:         act,
		Total:          len(targets),
		PreviousStates: make([]JobStateSnapshot, 0, len(targets)),
		Results:        make([]BatchActionItemResult, 0, len(targets)),
	}
	desiredStatus := 1
	if act == "stop" {
		desiredStatus = 0
	}

	for _, job := range targets {
		res.PreviousStates = append(res.PreviousStates, JobStateSnapshot{
			ID:                    job.ID,
			JobGroup:              job.JobGroup,
			JobDesc:               job.JobDesc,
			ExecutorHandler:       job.ExecutorHandler,
			PreviousTriggerStatus: job.TriggerStatus,
		})
		if onlyMatchingStatus && job.TriggerStatus == desiredStatus {
			res.Skipped++
			res.Results = append(res.Results, BatchActionItemResult{
				ID:      job.ID,
				JobDesc: job.JobDesc,
				Result:  "skipped",
			})
			continue
		}
		var opErr *xxljob.APIError
		if act == "start" {
			_, opErr = s.StartJob(ctx, job.ID)
		} else {
			_, opErr = s.StopJob(ctx, job.ID)
		}
		if opErr != nil {
			res.Failed++
			res.Results = append(res.Results, BatchActionItemResult{
				ID:      job.ID,
				JobDesc: job.JobDesc,
				Result:  "failed",
				Error:   opErr.Error(),
			})
		} else {
			res.Succeeded++
			res.Results = append(res.Results, BatchActionItemResult{
				ID:      job.ID,
				JobDesc: job.JobDesc,
				Result:  "succeeded",
			})
		}
	}
	return res, nil
}

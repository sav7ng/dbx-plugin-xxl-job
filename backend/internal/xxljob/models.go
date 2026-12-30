package xxljob

import (
	"encoding/json"
	"strconv"
	"strings"
	"time"
)

// FlexTime decodes XXL-JOB timestamps that may arrive as epoch milliseconds,
// ISO-8601 strings, "YYYY-MM-DD HH:mm:ss", empty strings, or null, and always
// serializes cleanly as a display-friendly string.
type FlexTime string

func (ft *FlexTime) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*ft = ""
		return nil
	}
	if strings.HasPrefix(trimmed, `"`) {
		var s string
		if err := json.Unmarshal(data, &s); err != nil {
			return err
		}
		*ft = FlexTime(normalizeTimeString(s))
		return nil
	}
	var num json.Number
	if err := json.Unmarshal(data, &num); err != nil {
		return err
	}
	if ms, err := num.Int64(); err == nil {
		if ms <= 0 {
			*ft = ""
			return nil
		}
		// Distinguish seconds vs milliseconds.
		if ms < 1e12 {
			*ft = FlexTime(time.Unix(ms, 0).Format("2006-01-02 15:04:05"))
		} else {
			*ft = FlexTime(time.UnixMilli(ms).Format("2006-01-02 15:04:05"))
		}
		return nil
	}
	*ft = FlexTime(num.String())
	return nil
}

func (ft FlexTime) String() string {
	return string(ft)
}

func normalizeTimeString(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" || strings.HasPrefix(s, "0000-") {
		return ""
	}
	// Preserve naive local timestamps without shifting timezones.
	for _, layout := range []string{
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
	} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Format("2006-01-02 15:04:05")
		}
	}
	// Convert timezone-aware ISO timestamps into local display time.
	for _, layout := range []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02T15:04:05.000+0000",
		"2006-01-02T15:04:05.000-0700",
	} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Local().Format("2006-01-02 15:04:05")
		}
	}
	if ms, err := strconv.ParseInt(s, 10, 64); err == nil && ms > 0 {
		if ms < 1e12 {
			return time.Unix(ms, 0).Format("2006-01-02 15:04:05")
		}
		return time.UnixMilli(ms).Format("2006-01-02 15:04:05")
	}
	return s
}

// FlexInt64 tolerates numbers or numeric strings.
type FlexInt64 int64

func (fi *FlexInt64) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*fi = 0
		return nil
	}
	if strings.HasPrefix(trimmed, `"`) {
		var s string
		if err := json.Unmarshal(data, &s); err != nil {
			return err
		}
		s = strings.TrimSpace(s)
		if s == "" {
			*fi = 0
			return nil
		}
		v, err := strconv.ParseInt(s, 10, 64)
		if err != nil {
			return nil
		}
		*fi = FlexInt64(v)
		return nil
	}
	var v int64
	if err := json.Unmarshal(data, &v); err != nil {
		return err
	}
	*fi = FlexInt64(v)
	return nil
}

// Envelope decodes both XXL-JOB 2.x ReturnT ({code, msg, content}) and
// 3.x Response ({code, msg, data}).
type Envelope struct {
	Code    int             `json:"code"`
	Msg     string          `json:"msg"`
	Content json.RawMessage `json:"content"`
	Data    json.RawMessage `json:"data"`
}

func (e Envelope) IsSuccess() bool {
	return e.Code == 200
}

func (e Envelope) Payload() json.RawMessage {
	c := strings.TrimSpace(string(e.Content))
	if c != "" && c != "null" {
		return e.Content
	}
	d := strings.TrimSpace(string(e.Data))
	if d != "" && d != "null" {
		return e.Data
	}
	return nil
}

// PageResponse mirrors XXL-JOB's DataTables pagination payload.
type PageResponse[T any] struct {
	RecordsTotal    int `json:"recordsTotal"`
	RecordsFiltered int `json:"recordsFiltered"`
	Data            []T `json:"data"`
}

// PageResult is the normalized list response returned to UI & MCP.
type PageResult[T any] struct {
	Items []T `json:"items"`
	Total int `json:"total"`
	Start int `json:"start"`
	Limit int `json:"limit"`
}

// ConnectionStatus summarizes the active XXL-JOB Admin connection state.
type ConnectionStatus struct {
	BaseURL     string `json:"baseUrl"`
	Username    string `json:"username"`
	AuthMode    string `json:"authMode"`
	LoginPath   string `json:"loginPath"`
	Connected   bool   `json:"connected"`
	ConnectedAt string `json:"connectedAt"`
	LastError   string `json:"lastError,omitempty"`
}

// JobGroup represents an XXL-JOB executor group (xxl_job_group).
type JobGroup struct {
	ID           int      `json:"id"`
	AppName      string   `json:"appname"`
	Title        string   `json:"title"`
	AddressType  int      `json:"addressType"`
	AddressList  string   `json:"addressList"`
	UpdateTime   FlexTime `json:"updateTime"`
	RegistryList []string `json:"registryList"`
	OnlineCount  int      `json:"onlineCount"`
}

func (g *JobGroup) Normalize() {
	seen := map[string]bool{}
	nodes := make([]string, 0)
	addList := func(items []string) {
		for _, item := range items {
			trimmed := strings.TrimSpace(item)
			if trimmed == "" || seen[trimmed] {
				continue
			}
			seen[trimmed] = true
			nodes = append(nodes, trimmed)
		}
	}
	addList(g.RegistryList)
	if len(nodes) == 0 && strings.TrimSpace(g.AddressList) != "" {
		addList(strings.Split(g.AddressList, ","))
	}
	g.RegistryList = nodes
	g.OnlineCount = len(nodes)
}

// JobInfo represents an XXL-JOB task definition (xxl_job_info).
type JobInfo struct {
	ID                     int       `json:"id"`
	JobGroup               int       `json:"jobGroup"`
	JobDesc                string    `json:"jobDesc"`
	AddTime                FlexTime  `json:"addTime"`
	UpdateTime             FlexTime  `json:"updateTime"`
	Author                 string    `json:"author"`
	AlarmEmail             string    `json:"alarmEmail"`
	ScheduleType           string    `json:"scheduleType"`
	ScheduleConf           string    `json:"scheduleConf"`
	MisfireStrategy        string    `json:"misfireStrategy"`
	ExecutorRouteStrategy  string    `json:"executorRouteStrategy"`
	ExecutorHandler        string    `json:"executorHandler"`
	ExecutorParam          string    `json:"executorParam"`
	ExecutorBlockStrategy  string    `json:"executorBlockStrategy"`
	ExecutorTimeout        int       `json:"executorTimeout"`
	ExecutorFailRetryCount int       `json:"executorFailRetryCount"`
	GlueType               string    `json:"glueType"`
	GlueSource             string    `json:"glueSource"`
	GlueRemark             string    `json:"glueRemark"`
	GlueUpdatetime         FlexTime  `json:"glueUpdatetime"`
	ChildJobID             string    `json:"childJobId"`
	TriggerStatus          int       `json:"triggerStatus"`
	TriggerLastTime        FlexInt64 `json:"triggerLastTime"`
	TriggerNextTime        FlexInt64 `json:"triggerNextTime"`
}

// JobLog represents an XXL-JOB execution log record (xxl_job_log).
type JobLog struct {
	ID                     int64    `json:"id"`
	JobGroup               int      `json:"jobGroup"`
	JobID                  int      `json:"jobId"`
	ExecutorAddress        string   `json:"executorAddress"`
	ExecutorHandler        string   `json:"executorHandler"`
	ExecutorParam          string   `json:"executorParam"`
	ExecutorShardingParam  string   `json:"executorShardingParam"`
	ExecutorFailRetryCount int      `json:"executorFailRetryCount"`
	TriggerTime            FlexTime `json:"triggerTime"`
	TriggerCode            int      `json:"triggerCode"`
	TriggerMsg             string   `json:"triggerMsg"`
	HandleTime             FlexTime `json:"handleTime"`
	HandleCode             int      `json:"handleCode"`
	HandleMsg              string   `json:"handleMsg"`
	AlarmStatus            int      `json:"alarmStatus"`
}

// LogResult represents the response of /joblog/logDetailCat.
type LogResult struct {
	FromLineNum int    `json:"fromLineNum"`
	ToLineNum   int    `json:"toLineNum"`
	LogContent  string `json:"logContent"`
	IsEnd       bool   `json:"isEnd"`
}

// ChartInfo represents /chartInfo time-series statistics.
type ChartInfo struct {
	TriggerDayList             []string `json:"triggerDayList"`
	TriggerDayCountRunningList []int    `json:"triggerDayCountRunningList"`
	TriggerDayCountSucList     []int    `json:"triggerDayCountSucList"`
	TriggerDayCountFailList    []int    `json:"triggerDayCountFailList"`
	TriggerCountRunningTotal   int      `json:"triggerCountRunningTotal"`
	TriggerCountSucTotal       int      `json:"triggerCountSucTotal"`
	TriggerCountFailTotal      int      `json:"triggerCountFailTotal"`
}

// JobUser represents an XXL-JOB Admin user account (password excluded from read output).
type JobUser struct {
	ID         int    `json:"id"`
	Username   string `json:"username"`
	Role       int    `json:"role"`
	Permission string `json:"permission"`
}

// GlueHistoryEntry represents one historical revision in jobcode view.
type GlueHistoryEntry struct {
	ID         int      `json:"id"`
	GlueRemark string   `json:"glueRemark"`
	GlueSource string   `json:"glueSource"`
	AddTime    FlexTime `json:"addTime"`
}

// GlueCodeInfo bundles a job's current GLUE code and metadata.
type GlueCodeInfo struct {
	JobID          int                `json:"jobId"`
	JobDesc        string             `json:"jobDesc"`
	GlueType       string             `json:"glueType"`
	GlueSource     string             `json:"glueSource"`
	GlueRemark     string             `json:"glueRemark"`
	GlueUpdatetime FlexTime           `json:"glueUpdatetime"`
	History        []GlueHistoryEntry `json:"history,omitempty"`
}

// DashboardOverview aggregates cluster KPIs, charts, executors, and recent logs.
type DashboardOverview struct {
	JobTotal             int        `json:"jobTotal"`
	JobRunningCount      int        `json:"jobRunningCount"`
	JobStoppedCount      int        `json:"jobStoppedCount"`
	ExecutorTotal        int        `json:"executorTotal"`
	OnlineExecutorCount  int        `json:"onlineExecutorCount"`
	OfflineExecutorCount int        `json:"offlineExecutorCount"`
	TotalOnlineNodes     int        `json:"totalOnlineNodes"`
	SuccessRatePct       float64    `json:"successRatePct"`
	Chart                ChartInfo  `json:"chart"`
	Executors            []JobGroup `json:"executors"`
	RunningLogs          []JobLog   `json:"runningLogs"`
	FailedLogs           []JobLog   `json:"failedLogs"`
	PartialErrors        []string   `json:"partialErrors,omitempty"`
}

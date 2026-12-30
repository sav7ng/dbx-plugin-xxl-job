package mcp

// ToolSpec defines one DBX MCP tool declaration returned by mcp/tools.
// Only genuinely read-only tools set readOnlyHint: true; full (delete/clear)
// tools set destructiveHint: true.
type ToolSpec struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	Annotations map[string]any `json:"annotations,omitempty"`
}

func readAnno() map[string]any {
	return map[string]any{"readOnlyHint": true}
}

func deleteAnno() map[string]any {
	return map[string]any{"destructiveHint": true}
}

func objSchema(props map[string]any, required ...string) map[string]any {
	if props == nil {
		props = map[string]any{}
	}
	schema := map[string]any{
		"type":       "object",
		"properties": props,
	}
	if len(required) > 0 {
		schema["required"] = required
	}
	return schema
}

func strProp(desc string) map[string]any {
	return map[string]any{"type": "string", "description": desc}
}

func enumProp(desc string, values ...string) map[string]any {
	return map[string]any{"type": "string", "description": desc, "enum": values}
}

func intProp(desc string) map[string]any {
	return map[string]any{"type": "integer", "description": desc}
}

func boolProp(desc string) map[string]any {
	return map[string]any{"type": "boolean", "description": desc}
}

func intArrProp(desc string) map[string]any {
	return map[string]any{
		"type":        "array",
		"description": desc,
		"items":       map[string]any{"type": "integer"},
	}
}

// Tools returns all 27 XXL-JOB MCP tools across 6 toolsets (dashboard,
// executors, jobs, logs, glue, users). Keep strictly in sync with manifest.json.
func Tools() []ToolSpec {
	return []ToolSpec{
		// --- dashboard (2) ---
		{
			Name:        "get_dashboard_overview",
			Description: "Get XXL-JOB cluster overview KPIs: job counts (running/stopped), executor online/offline counts, total online nodes, success rate, chart metrics, and recent running/failed logs.",
			InputSchema: objSchema(map[string]any{
				"startDate": strProp("Optional chart start date (YYYY-MM-DD or YYYY-MM-DD HH:mm:ss). Defaults to 7 days ago."),
				"endDate":   strProp("Optional chart end date (YYYY-MM-DD or YYYY-MM-DD HH:mm:ss). Defaults to today."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "get_chart_info",
			Description: "Query XXL-JOB time-series trigger statistics (/chartInfo) for a date range.",
			InputSchema: objSchema(map[string]any{
				"startDate": strProp("Start date (YYYY-MM-DD or YYYY-MM-DD HH:mm:ss)."),
				"endDate":   strProp("End date (YYYY-MM-DD or YYYY-MM-DD HH:mm:ss)."),
			}),
			Annotations: readAnno(),
		},

		// --- executors (6) ---
		{
			Name:        "list_executors",
			Description: "List XXL-JOB executor groups with registration mode and online node addresses.",
			InputSchema: objSchema(map[string]any{
				"appname": strProp("Optional AppName substring filter."),
				"title":   strProp("Optional executor title substring filter."),
				"start":   intProp("Pagination offset (default 0)."),
				"length":  intProp("Page size (default 50, max 500)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "get_executor",
			Description: "Get details and online nodes for a single XXL-JOB executor group by ID.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Executor group ID."),
			}, "id"),
			Annotations: readAnno(),
		},
		{
			Name:        "check_executor_health",
			Description: "Release-gate health check: verify an executor (by appname or id) has at least minOnlineNodes registered and online.",
			InputSchema: objSchema(map[string]any{
				"appname":        strProp("Exact executor AppName (required if id is omitted)."),
				"id":             intProp("Executor group ID (optional if appname is provided)."),
				"minOnlineNodes": intProp("Minimum required online node count (default 1)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "create_executor",
			Description: "Create a new XXL-JOB executor group.",
			InputSchema: objSchema(map[string]any{
				"appname":     strProp("Executor AppName."),
				"title":       strProp("Display title."),
				"addressType": intProp("Registration type: 0=auto register, 1=manual list."),
				"addressList": strProp("Comma-separated executor addresses when addressType=1."),
			}, "appname", "title"),
		},
		{
			Name:        "update_executor",
			Description: "Update an existing XXL-JOB executor group.",
			InputSchema: objSchema(map[string]any{
				"id":          intProp("Executor group ID."),
				"appname":     strProp("Executor AppName."),
				"title":       strProp("Display title."),
				"addressType": intProp("Registration type: 0=auto register, 1=manual list."),
				"addressList": strProp("Comma-separated executor addresses when addressType=1."),
			}, "id"),
		},
		{
			Name:        "delete_executor",
			Description: "Delete an XXL-JOB executor group by ID (destructive).",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Executor group ID."),
			}, "id"),
			Annotations: deleteAnno(),
		},

		// --- jobs (10) ---
		{
			Name:        "list_jobs",
			Description: "List XXL-JOB tasks with optional executor group, status, description, handler, and author filters.",
			InputSchema: objSchema(map[string]any{
				"jobGroup":        intProp("Executor group ID (0 for all groups)."),
				"triggerStatus":   intProp("Trigger status filter: -1=all, 0=stopped, 1=running."),
				"jobDesc":         strProp("Optional job description filter."),
				"executorHandler": strProp("Optional JobHandler filter."),
				"author":          strProp("Optional author filter."),
				"start":           intProp("Pagination offset (default 0)."),
				"length":          intProp("Page size (default 50, max 500)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "get_next_trigger_time",
			Description: "Validate a CRON or FIX_RATE schedule and preview the next 5 trigger timestamps.",
			InputSchema: objSchema(map[string]any{
				"scheduleType": enumProp("Schedule type.", "CRON", "FIX_RATE"),
				"scheduleConf": strProp("Cron expression or fixed-rate interval in seconds."),
			}, "scheduleType", "scheduleConf"),
			Annotations: readAnno(),
		},
		{
			Name:        "create_job",
			Description: "Create a new scheduled job in XXL-JOB.",
			InputSchema: objSchema(map[string]any{
				"jobGroup":               intProp("Executor group ID."),
				"jobDesc":                strProp("Job description."),
				"author":                 strProp("Owner/author."),
				"alarmEmail":             strProp("Optional alert email(s), comma-separated."),
				"scheduleType":           enumProp("Schedule type (default CRON).", "NONE", "CRON", "FIX_RATE"),
				"scheduleConf":           strProp("Cron expression or fixed-rate interval seconds."),
				"misfireStrategy":        enumProp("Misfire strategy (default DO_NOTHING).", "DO_NOTHING", "FIRE_ONCE_NOW"),
				"executorRouteStrategy":  enumProp("Routing strategy (default FIRST).", "FIRST", "LAST", "ROUND", "RANDOM", "CONSISTENT_HASH", "LEAST_FREQUENTLY_USED", "LEAST_RECENTLY_USED", "FAILOVER", "BUSYOVER", "SHARDING_BROADCAST"),
				"executorHandler":        strProp("JobHandler name (required for BEAN mode)."),
				"executorParam":          strProp("Default job parameter."),
				"executorBlockStrategy":  enumProp("Block handling strategy (default SERIAL_EXECUTION).", "SERIAL_EXECUTION", "DISCARD_LATER", "COVER_EARLY"),
				"executorTimeout":        intProp("Execution timeout in seconds (0 for unlimited)."),
				"executorFailRetryCount": intProp("Failure retry count."),
				"glueType":               enumProp("Execution mode (default BEAN).", "BEAN", "GLUE_GROOVY", "GLUE_SHELL", "GLUE_PYTHON", "GLUE_PHP", "GLUE_NODEJS", "GLUE_POWERSHELL"),
				"glueSource":             strProp("Initial GLUE source code (for non-BEAN modes)."),
				"glueRemark":             strProp("Initial GLUE remark."),
				"childJobId":             strProp("Comma-separated child job IDs."),
			}, "jobGroup", "jobDesc", "author"),
		},
		{
			Name:        "update_job",
			Description: "Update an existing XXL-JOB task (merges omitted fields with current job definition).",
			InputSchema: objSchema(map[string]any{
				"id":                     intProp("Job ID."),
				"jobGroup":               intProp("Executor group ID."),
				"jobDesc":                strProp("Job description."),
				"author":                 strProp("Owner/author."),
				"alarmEmail":             strProp("Alert email(s)."),
				"scheduleType":           enumProp("Schedule type.", "NONE", "CRON", "FIX_RATE"),
				"scheduleConf":           strProp("Cron expression or fixed-rate seconds."),
				"misfireStrategy":        enumProp("Misfire strategy.", "DO_NOTHING", "FIRE_ONCE_NOW"),
				"executorRouteStrategy":  enumProp("Routing strategy.", "FIRST", "LAST", "ROUND", "RANDOM", "CONSISTENT_HASH", "LEAST_FREQUENTLY_USED", "LEAST_RECENTLY_USED", "FAILOVER", "BUSYOVER", "SHARDING_BROADCAST"),
				"executorHandler":        strProp("JobHandler name."),
				"executorParam":          strProp("Default job parameter."),
				"executorBlockStrategy":  enumProp("Block handling strategy.", "SERIAL_EXECUTION", "DISCARD_LATER", "COVER_EARLY"),
				"executorTimeout":        intProp("Timeout seconds."),
				"executorFailRetryCount": intProp("Failure retry count."),
				"glueType":               enumProp("Execution mode.", "BEAN", "GLUE_GROOVY", "GLUE_SHELL", "GLUE_PYTHON", "GLUE_PHP", "GLUE_NODEJS", "GLUE_POWERSHELL"),
				"childJobId":             strProp("Comma-separated child job IDs."),
			}, "id"),
		},
		{
			Name:        "upsert_job",
			Description: "Idempotent release-orchestration primitive: match an existing job by jobGroup + executorHandler (BEAN) or jobDesc, update if found or create otherwise, and optionally enforce running/stopped state.",
			InputSchema: objSchema(map[string]any{
				"jobGroup":               intProp("Executor group ID."),
				"jobDesc":                strProp("Job description."),
				"author":                 strProp("Owner/author."),
				"alarmEmail":             strProp("Optional alert email(s)."),
				"scheduleType":           enumProp("Schedule type (default CRON).", "NONE", "CRON", "FIX_RATE"),
				"scheduleConf":           strProp("Cron expression or fixed-rate seconds."),
				"misfireStrategy":        enumProp("Misfire strategy (default DO_NOTHING).", "DO_NOTHING", "FIRE_ONCE_NOW"),
				"executorRouteStrategy":  enumProp("Routing strategy (default FIRST).", "FIRST", "LAST", "ROUND", "RANDOM", "CONSISTENT_HASH", "LEAST_FREQUENTLY_USED", "LEAST_RECENTLY_USED", "FAILOVER", "BUSYOVER", "SHARDING_BROADCAST"),
				"executorHandler":        strProp("JobHandler name (primary match key in BEAN mode)."),
				"executorParam":          strProp("Default job parameter."),
				"executorBlockStrategy":  enumProp("Block handling strategy (default SERIAL_EXECUTION).", "SERIAL_EXECUTION", "DISCARD_LATER", "COVER_EARLY"),
				"executorTimeout":        intProp("Timeout seconds."),
				"executorFailRetryCount": intProp("Failure retry count."),
				"glueType":               enumProp("Execution mode (default BEAN).", "BEAN", "GLUE_GROOVY", "GLUE_SHELL", "GLUE_PYTHON", "GLUE_PHP", "GLUE_NODEJS", "GLUE_POWERSHELL"),
				"childJobId":             strProp("Comma-separated child job IDs."),
				"desiredStatus":          enumProp("Optional target trigger status after sync.", "running", "stopped"),
			}, "jobGroup", "jobDesc", "author"),
		},
		{
			Name:        "start_job",
			Description: "Start (enable scheduling for) a job by ID.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Job ID."),
			}, "id"),
		},
		{
			Name:        "stop_job",
			Description: "Stop (pause scheduling for) a job by ID.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Job ID."),
			}, "id"),
		},
		{
			Name:        "trigger_job",
			Description: "Trigger a one-off execution of a job immediately with optional parameter override and target executor address.",
			InputSchema: objSchema(map[string]any{
				"id":            intProp("Job ID."),
				"executorParam": strProp("Optional dynamic parameter override."),
				"addressList":   strProp("Optional target executor address (comma-separated)."),
			}, "id"),
		},
		{
			Name:        "batch_job_action",
			Description: "Batch start or stop multiple jobs (by jobIds or entire jobGroup), returning previousStates snapshots for safe rollback/restore during software releases.",
			InputSchema: objSchema(map[string]any{
				"action":             enumProp("Batch action to execute.", "start", "stop"),
				"jobGroup":           intProp("Executor group ID (used to scope jobs or select all jobs in group when jobIds omitted)."),
				"jobIds":             intArrProp("Explicit list of job IDs to act on."),
				"onlyMatchingStatus": boolProp("When true, skip jobs already in the desired state."),
			}, "action"),
		},
		{
			Name:        "delete_job",
			Description: "Delete an XXL-JOB task permanently by ID (destructive).",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Job ID."),
			}, "id"),
			Annotations: deleteAnno(),
		},

		// --- logs (6) ---
		{
			Name:        "list_logs",
			Description: "Query XXL-JOB execution logs with group, job, status, and time-range filters.",
			InputSchema: objSchema(map[string]any{
				"jobGroup":   intProp("Executor group ID (0 for all)."),
				"jobId":      intProp("Job ID (0 for all)."),
				"logStatus":  intProp("Status filter: 0=all, 1=success, 2=fail, 3=running."),
				"filterTime": strProp("Optional range 'YYYY-MM-DD HH:mm:ss - YYYY-MM-DD HH:mm:ss'."),
				"start":      intProp("Pagination offset (default 0)."),
				"length":     intProp("Page size (default 20, max 200)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "get_log_detail",
			Description: "Fetch incremental execution log lines from the remote executor (/joblog/logDetailCat).",
			InputSchema: objSchema(map[string]any{
				"logId":           intProp("Execution log ID."),
				"fromLineNum":     intProp("1-based starting line number (default 1)."),
				"executorAddress": strProp("Optional executor address for XXL-JOB 2.3.x compatibility."),
				"triggerTime":     intProp("Optional trigger epoch millis for XXL-JOB 2.3.x compatibility."),
			}, "logId"),
			Annotations: readAnno(),
		},
		{
			Name:        "list_jobs_by_group",
			Description: "List job options belonging to an executor group (used for log filtering).",
			InputSchema: objSchema(map[string]any{
				"jobGroup": intProp("Executor group ID."),
			}, "jobGroup"),
			Annotations: readAnno(),
		},
		{
			Name:        "trigger_and_wait",
			Description: "Release-orchestration primitive: trigger a job once and poll its newly created execution log until completion or timeout, returning final status, durationMs, and logTail.",
			InputSchema: objSchema(map[string]any{
				"jobId":          intProp("Job ID to trigger."),
				"jobGroup":       intProp("Optional executor group ID (auto-detected if omitted)."),
				"executorParam":  strProp("Optional dynamic parameter override."),
				"addressList":    strProp("Optional target executor address."),
				"timeoutSecs":    intProp("Wait timeout in seconds (default 120, range 5-600)."),
				"pollIntervalMs": intProp("Poll interval in milliseconds (default 1500, range 200-10000)."),
				"tailLines":      intProp("Maximum trailing log lines to include (default 50)."),
			}, "jobId"),
		},
		{
			Name:        "kill_log",
			Description: "Terminate a currently running job execution by log ID.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Execution log ID."),
			}, "id"),
		},
		{
			Name:        "clear_log",
			Description: "Clear historical XXL-JOB logs by official retention policy type 1..9 (destructive).",
			InputSchema: objSchema(map[string]any{
				"jobGroup": intProp("Executor group ID (0 for all)."),
				"jobId":    intProp("Job ID (0 for all)."),
				"type":     intProp("Clear type: 1=1mo ago, 2=3mo ago, 3=6mo ago, 4=1y ago, 5=1k+ ago, 6=10k+ ago, 7=30k+ ago, 8=100k+ ago, 9=all."),
			}, "type"),
			Annotations: deleteAnno(),
		},

		// --- glue (1) ---
		{
			Name:        "save_glue_code",
			Description: "Save GLUE source code and revision remark for a GLUE-mode job.",
			InputSchema: objSchema(map[string]any{
				"jobId":      intProp("Job ID."),
				"glueSource": strProp("Full GLUE source code."),
				"glueRemark": strProp("Revision remark."),
			}, "jobId", "glueSource"),
		},

		// --- users (2) ---
		{
			Name:        "list_users",
			Description: "List XXL-JOB Admin users and executor permissions (admin role required).",
			InputSchema: objSchema(map[string]any{
				"username": strProp("Optional username filter."),
				"role":     intProp("Role filter: -1=all, 0=normal user, 1=admin."),
				"start":    intProp("Pagination offset (default 0)."),
				"length":   intProp("Page size (default 50, max 200)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "save_user",
			Description: "Create (when id omitted) or update (when id > 0) an XXL-JOB Admin user and its executor permissions (admin role required).",
			InputSchema: objSchema(map[string]any{
				"id":           intProp("User ID (omit or 0 to create)."),
				"username":     strProp("Username."),
				"userPassword": strProp("Target user password (required when creating; optional when updating)."),
				"role":         intProp("Role: 0=normal user, 1=admin."),
				"permission":   strProp("Comma-separated executor group IDs allowed for normal users."),
			}, "username"),
		},
	}
}

func ListResponse() map[string]any {
	return map[string]any{"tools": Tools()}
}

export interface PageResult<T> {
  items: T[];
  total: number;
  start: number;
  limit: number;
}

export interface ConnectionStatus {
  baseUrl: string;
  username: string;
  authMode: 'login' | 'cookie' | string;
  loginPath: string;
  connected: boolean;
  connectedAt: string;
  lastError?: string;
}

export interface JobGroup {
  id: number;
  appname: string;
  title: string;
  addressType: number; // 0=auto, 1=manual
  addressList: string;
  updateTime?: string;
  registryList: string[];
  onlineCount: number;
}

export interface JobInfo {
  id: number;
  jobGroup: number;
  jobDesc: string;
  addTime?: string;
  updateTime?: string;
  author: string;
  alarmEmail?: string;
  scheduleType: string;
  scheduleConf: string;
  misfireStrategy: string;
  executorRouteStrategy: string;
  executorHandler: string;
  executorParam?: string;
  executorBlockStrategy: string;
  executorTimeout: number;
  executorFailRetryCount: number;
  glueType: string;
  glueSource?: string;
  glueRemark?: string;
  glueUpdatetime?: string;
  childJobId?: string;
  triggerStatus: number; // 0=stopped, 1=running
  triggerLastTime?: number;
  triggerNextTime?: number;
}

export interface JobLog {
  id: number;
  jobGroup: number;
  jobId: number;
  executorAddress?: string;
  executorHandler?: string;
  executorParam?: string;
  executorShardingParam?: string;
  executorFailRetryCount?: number;
  triggerTime?: string;
  triggerCode: number;
  triggerMsg?: string;
  handleTime?: string;
  handleCode: number;
  handleMsg?: string;
  alarmStatus?: number;
}

export interface LogResult {
  fromLineNum: number;
  toLineNum: number;
  logContent: string;
  isEnd: boolean;
}

export interface ChartInfo {
  triggerDayList: string[];
  triggerDayCountRunningList: number[];
  triggerDayCountSucList: number[];
  triggerDayCountFailList: number[];
  triggerCountRunningTotal: number;
  triggerCountSucTotal: number;
  triggerCountFailTotal: number;
}

export interface JobUser {
  id: number;
  username: string;
  role: number; // 0=normal, 1=admin
  permission?: string;
}

export interface GlueCodeInfo {
  jobId: number;
  jobDesc: string;
  glueType: string;
  glueSource: string;
  glueRemark: string;
  glueUpdatetime?: string;
}

export interface DashboardOverview {
  jobTotal: number;
  jobRunningCount: number;
  jobStoppedCount: number;
  executorTotal: number;
  onlineExecutorCount: number;
  offlineExecutorCount: number;
  totalOnlineNodes: number;
  successRatePct: number;
  chart: ChartInfo;
  executors: JobGroup[];
  runningLogs: JobLog[];
  failedLogs: JobLog[];
  partialErrors?: string[];
}

export interface TriggerAndWaitResult {
  triggered: boolean;
  completed: boolean;
  timedOut: boolean;
  success: boolean;
  jobId: number;
  jobGroup: number;
  logId: number;
  triggerCode: number;
  triggerMsg?: string;
  handleCode: number;
  handleMsg?: string;
  executorAddress?: string;
  durationMs: number;
  logTail?: string;
}

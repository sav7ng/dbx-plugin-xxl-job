export type LocaleKey = 'zh-CN' | 'en';

export function normalizeLocale(raw?: string): LocaleKey {
  if (!raw) return 'zh-CN';
  const v = raw.trim().toLowerCase();
  if (v.startsWith('en')) return 'en';
  return 'zh-CN';
}

export interface Messages {
  appName: string;
  appSubtitle: string;
  groupOverview: string;
  groupScheduling: string;
  groupSystem: string;
  navDashboard: string;
  navJobs: string;
  navLogs: string;
  navExecutors: string;
  navUsers: string;
  navMcp: string;
  refresh: string;
  relogin: string;
  search: string;
  reset: string;
  create: string;
  edit: string;
  delete: string;
  save: string;
  cancel: string;
  confirm: string;
  actions: string;
  all: string;
  status: string;
  executor: string;
  allExecutors: string;
}

const ZH: Messages = {
  appName: 'XXL-JOB',
  appSubtitle: '分布式任务调度',
  groupOverview: '调度概览',
  groupScheduling: '核心调度',
  groupSystem: '系统管理',
  navDashboard: '运行报表',
  navJobs: '任务管理',
  navLogs: '调度日志',
  navExecutors: '执行器管理',
  navUsers: '用户管理',
  navMcp: '连接与 MCP',
  refresh: '刷新',
  relogin: '刷新会话',
  search: '搜索',
  reset: '重置',
  create: '新建',
  edit: '编辑',
  delete: '删除',
  save: '保存',
  cancel: '取消',
  confirm: '确认',
  actions: '操作',
  all: '全部',
  status: '状态',
  executor: '执行器',
  allExecutors: '全部执行器',
};

const EN: Messages = {
  appName: 'XXL-JOB',
  appSubtitle: 'Task Scheduler',
  groupOverview: 'Overview',
  groupScheduling: 'Scheduling',
  groupSystem: 'System',
  navDashboard: 'Dashboard',
  navJobs: 'Jobs',
  navLogs: 'Execution Logs',
  navExecutors: 'Executors',
  navUsers: 'Users',
  navMcp: 'Connection & MCP',
  refresh: 'Refresh',
  relogin: 'Refresh Session',
  search: 'Search',
  reset: 'Reset',
  create: 'New',
  edit: 'Edit',
  delete: 'Delete',
  save: 'Save',
  cancel: 'Cancel',
  confirm: 'Confirm',
  actions: 'Actions',
  all: 'All',
  status: 'Status',
  executor: 'Executor',
  allExecutors: 'All Executors',
};

export function getMessages(locale: LocaleKey): Messages {
  return locale === 'en' ? EN : ZH;
}

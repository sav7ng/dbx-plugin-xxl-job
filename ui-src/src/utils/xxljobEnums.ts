import type { LocaleKey } from '../i18n/messages';

export interface EnumOption {
  value: string;
  zh: string;
  en: string;
}

export const SCHEDULE_TYPES: EnumOption[] = [
  { value: 'NONE', zh: '无', en: 'None' },
  { value: 'CRON', zh: 'CRON 表达式', en: 'CRON' },
  { value: 'FIX_RATE', zh: '固定速度（秒）', en: 'Fixed Rate (s)' },
];

export const MISFIRE_STRATEGIES: EnumOption[] = [
  { value: 'DO_NOTHING', zh: '忽略', en: 'Do Nothing' },
  { value: 'FIRE_ONCE_NOW', zh: '立即执行一次', en: 'Fire Once Now' },
];

export const ROUTE_STRATEGIES: EnumOption[] = [
  { value: 'FIRST', zh: '第一个', en: 'First' },
  { value: 'LAST', zh: '最后一个', en: 'Last' },
  { value: 'ROUND', zh: '轮询', en: 'Round Robin' },
  { value: 'RANDOM', zh: '随机', en: 'Random' },
  { value: 'CONSISTENT_HASH', zh: '一致性哈希', en: 'Consistent Hash' },
  { value: 'LEAST_FREQUENTLY_USED', zh: '最不经常使用 (LFU)', en: 'LFU' },
  { value: 'LEAST_RECENTLY_USED', zh: '最近最久未使用 (LRU)', en: 'LRU' },
  { value: 'FAILOVER', zh: '故障转移', en: 'Failover' },
  { value: 'BUSYOVER', zh: '忙碌转移', en: 'Busyover' },
  { value: 'SHARDING_BROADCAST', zh: '分片广播', en: 'Sharding Broadcast' },
];

export const BLOCK_STRATEGIES: EnumOption[] = [
  { value: 'SERIAL_EXECUTION', zh: '单机串行', en: 'Serial Execution' },
  { value: 'DISCARD_LATER', zh: '丢弃后续调度', en: 'Discard Later' },
  { value: 'COVER_EARLY', zh: '覆盖之前调度', en: 'Cover Early' },
];

export const GLUE_TYPES: EnumOption[] = [
  { value: 'BEAN', zh: 'BEAN', en: 'BEAN' },
  { value: 'GLUE_GROOVY', zh: 'GLUE (Java)', en: 'GLUE (Java)' },
  { value: 'GLUE_SHELL', zh: 'GLUE (Shell)', en: 'GLUE (Shell)' },
  { value: 'GLUE_PYTHON', zh: 'GLUE (Python)', en: 'GLUE (Python)' },
  { value: 'GLUE_PHP', zh: 'GLUE (PHP)', en: 'GLUE (PHP)' },
  { value: 'GLUE_NODEJS', zh: 'GLUE (Nodejs)', en: 'GLUE (Nodejs)' },
  { value: 'GLUE_POWERSHELL', zh: 'GLUE (PowerShell)', en: 'GLUE (PowerShell)' },
];

export const CLEAR_LOG_OPTIONS: Array<{ value: number; zh: string; en: string }> = [
  { value: 1, zh: '清理一个月之前的日志', en: 'Clear logs older than 1 month' },
  { value: 2, zh: '清理三个月之前的日志', en: 'Clear logs older than 3 months' },
  { value: 3, zh: '清理六个月之前的日志', en: 'Clear logs older than 6 months' },
  { value: 4, zh: '清理一年之前的日志', en: 'Clear logs older than 1 year' },
  { value: 5, zh: '清理一千条以前日志数据', en: 'Keep latest 1,000 logs' },
  { value: 6, zh: '清理一万条以前日志数据', en: 'Keep latest 10,000 logs' },
  { value: 7, zh: '清理三万条以前日志数据', en: 'Keep latest 30,000 logs' },
  { value: 8, zh: '清理十万条以前日志数据', en: 'Keep latest 100,000 logs' },
  { value: 9, zh: '清理所有日志数据', en: 'Clear ALL logs' },
];

export function formatEnumLabel(list: EnumOption[], value: string | undefined, locale: LocaleKey): string {
  const found = list.find((item) => item.value === value);
  if (!found) return value || '-';
  return locale === 'en' ? found.en : found.zh;
}

export function formatMcpToolset(toolset: string, locale: LocaleKey): string {
  const map: Record<string, [string, string]> = {
    dashboard: ['运行报表', 'Dashboard'],
    executors: ['执行器与门禁', 'Executors'],
    jobs: ['任务与批控', 'Jobs'],
    logs: ['日志与等待', 'Logs'],
    glue: ['GLUE 代码', 'GLUE'],
    users: ['用户管理', 'Users'],
  };
  const pair = map[toolset];
  if (!pair) return toolset;
  return locale === 'en' ? pair[1] : pair[0];
}

export function formatMcpAccess(access: string, locale: LocaleKey): string {
  if (access === 'read') return locale === 'en' ? 'Read' : '只读';
  if (access === 'write') return locale === 'en' ? 'Write' : '读写';
  if (access === 'full') return locale === 'en' ? 'Destructive' : '高危';
  return access;
}

export function formatAddressType(addressType: number, locale: LocaleKey): string {
  if (addressType === 1) return locale === 'en' ? 'Manual' : '手动录入';
  return locale === 'en' ? 'Auto' : '自动注册';
}

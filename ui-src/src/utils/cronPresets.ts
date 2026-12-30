export type CronPresetGroup = 'frequent' | 'hourly' | 'daily' | 'weekly' | 'monthly';

export interface CronPreset {
  group: CronPresetGroup;
  labelZh: string;
  labelEn: string;
  expr: string;
}

export const CRON_PRESET_GROUPS: Array<{ key: CronPresetGroup; zh: string; en: string }> = [
  { key: 'frequent', zh: '高频', en: 'Frequent' },
  { key: 'hourly', zh: '每小时', en: 'Hourly' },
  { key: 'daily', zh: '每日', en: 'Daily' },
  { key: 'weekly', zh: '每周', en: 'Weekly' },
  { key: 'monthly', zh: '每月', en: 'Monthly' },
];

export const CRON_PRESETS: CronPreset[] = [
  { group: 'frequent', labelZh: '每 10 秒', labelEn: 'Every 10s', expr: '0/10 * * * * ?' },
  { group: 'frequent', labelZh: '每 30 秒', labelEn: 'Every 30s', expr: '0/30 * * * * ?' },
  { group: 'frequent', labelZh: '每分钟', labelEn: 'Every minute', expr: '0 * * * * ?' },
  { group: 'frequent', labelZh: '每 5 分钟', labelEn: 'Every 5 min', expr: '0 0/5 * * * ?' },
  { group: 'frequent', labelZh: '每 15 分钟', labelEn: 'Every 15 min', expr: '0 0/15 * * * ?' },
  { group: 'frequent', labelZh: '每 30 分钟', labelEn: 'Every 30 min', expr: '0 0/30 * * * ?' },
  { group: 'hourly', labelZh: '每小时整点', labelEn: 'Top of hour', expr: '0 0 * * * ?' },
  { group: 'hourly', labelZh: '每 2 小时', labelEn: 'Every 2h', expr: '0 0 0/2 * * ?' },
  { group: 'hourly', labelZh: '每小时第 30 分', labelEn: 'At :30 past', expr: '0 30 * * * ?' },
  { group: 'daily', labelZh: '每日 00:00', labelEn: 'Daily 00:00', expr: '0 0 0 * * ?' },
  { group: 'daily', labelZh: '每日 02:00', labelEn: 'Daily 02:00', expr: '0 0 2 * * ?' },
  { group: 'daily', labelZh: '每日 09:00', labelEn: 'Daily 09:00', expr: '0 0 9 * * ?' },
  { group: 'daily', labelZh: '每日 12:00 & 18:00', labelEn: 'Daily 12:00 & 18:00', expr: '0 0 12,18 * * ?' },
  { group: 'weekly', labelZh: '工作日 09:00', labelEn: 'Weekdays 09:00', expr: '0 0 9 ? * MON-FRI' },
  { group: 'weekly', labelZh: '每周一 01:00', labelEn: 'Monday 01:00', expr: '0 0 1 ? * MON' },
  { group: 'weekly', labelZh: '每周日 03:00', labelEn: 'Sunday 03:00', expr: '0 0 3 ? * SUN' },
  { group: 'monthly', labelZh: '每月 1 日 00:00', labelEn: '1st day 00:00', expr: '0 0 0 1 * ?' },
  { group: 'monthly', labelZh: '每月最后一天 23:00', labelEn: 'Last day 23:00', expr: '0 0 23 L * ?' },
];

export interface FixRatePreset {
  seconds: string;
  labelZh: string;
  labelEn: string;
}

export const FIX_RATE_PRESETS: FixRatePreset[] = [
  { seconds: '10', labelZh: '10 秒', labelEn: '10s' },
  { seconds: '30', labelZh: '30 秒', labelEn: '30s' },
  { seconds: '60', labelZh: '1 分钟', labelEn: '1 min' },
  { seconds: '300', labelZh: '5 分钟', labelEn: '5 min' },
  { seconds: '1800', labelZh: '30 分钟', labelEn: '30 min' },
  { seconds: '3600', labelZh: '1 小时', labelEn: '1 hour' },
];

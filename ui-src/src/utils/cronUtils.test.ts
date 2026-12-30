import { describe, expect, it } from 'vitest';
import {
  describeCron,
  describeSchedule,
  formatRelativeCountdown,
  parseQuartzCron,
  updateCronField,
} from './cronUtils';

describe('cronUtils', () => {
  it('validates Quartz Cron expressions and DOM/DOW ? mutual exclusion', () => {
    expect(parseQuartzCron('0 0/5 * * * ?').valid).toBe(true);
    expect(parseQuartzCron('0 0 9 ? * MON-FRI').valid).toBe(true);
    expect(parseQuartzCron('0 0 12 * * ? 2026').valid).toBe(true);

    expect(parseQuartzCron('').valid).toBe(false);
    expect(parseQuartzCron('* * * * *').valid).toBe(false); // 5-field rejected
    expect(parseQuartzCron('0 0 * * * *').valid).toBe(false); // both non-?
    expect(parseQuartzCron('0 0 * ? * ?').valid).toBe(false); // both ?
  });

  it('produces readable Chinese and English descriptions', () => {
    expect(describeCron('0/30 * * * * ?', 'zh-CN')).toBe('每 30 秒执行一次');
    expect(describeCron('0 0/5 * * * ?', 'zh-CN')).toBe('每 5 分钟执行一次');
    expect(describeCron('0 7/10 * * * ?', 'zh-CN')).toBe('每 10 分钟执行一次（从第 7 分开始）');
    expect(describeCron('0 7/10 * * * ?', 'en')).toBe('Every 10 minutes (from :07)');
    expect(describeCron('0 0 2 * * ?', 'zh-CN')).toBe('每日 02:00 执行');
    expect(describeCron('0 0 9 ? * MON-FRI', 'zh-CN')).toContain('周一至周五');
    expect(describeCron('0 0 23 L * ?', 'zh-CN')).toBe('每月最后一天 23:00 执行');
    expect(describeCron('0 0 0 1 * ?', 'en')).toBe('Monthly on day 1 at 00:00');
    expect(describeSchedule('FIX_RATE', '300', 'zh-CN')).toBe('每 300 秒（5 分钟）');
    expect(describeSchedule('NONE', '', 'zh-CN')).toBe('仅支持手动 / API 触发');
  });

  it('auto-enforces Quartz ? mutual exclusion when updating DOM/DOW', () => {
    expect(updateCronField('0 0 9 ? * MON', 3, '15')).toBe('0 0 9 15 * ?');
    expect(updateCronField('0 0 9 15 * ?', 5, 'MON-FRI')).toBe('0 0 9 ? * MON-FRI');
    expect(updateCronField('0 0 9 ? * MON', 5, '?')).toBe('0 0 9 * * ?');
  });

  it('formats relative countdown accurately', () => {
    const now = new Date('2026-12-30T14:00:00').getTime();
    expect(formatRelativeCountdown('2026-12-30 14:00:30', 'zh-CN', now)).toBe('30 秒后');
    expect(formatRelativeCountdown('2026-12-30 14:05:00', 'zh-CN', now)).toBe('5 分钟后');
    expect(formatRelativeCountdown('2026-12-30 16:30:00', 'zh-CN', now)).toBe('2 小时 30 分后');
    expect(formatRelativeCountdown('2027-01-01 16:00:00', 'en', now)).toBe('in 2d 2h');
  });
});

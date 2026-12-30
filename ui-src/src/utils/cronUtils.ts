import dayjs from 'dayjs';
import type { LocaleKey } from '../i18n/messages';

export interface CronFieldMeta {
  index: number;
  key: 'second' | 'minute' | 'hour' | 'day' | 'month' | 'week' | 'year';
  zh: string;
  en: string;
  range: string;
  min: number;
  max: number;
}

export const CRON_FIELD_META: CronFieldMeta[] = [
  { index: 0, key: 'second', zh: '秒', en: 'Sec', range: '0-59', min: 0, max: 59 },
  { index: 1, key: 'minute', zh: '分', en: 'Min', range: '0-59', min: 0, max: 59 },
  { index: 2, key: 'hour', zh: '时', en: 'Hour', range: '0-23', min: 0, max: 23 },
  { index: 3, key: 'day', zh: '日', en: 'Day', range: '1-31', min: 1, max: 31 },
  { index: 4, key: 'month', zh: '月', en: 'Mon', range: '1-12', min: 1, max: 12 },
  { index: 5, key: 'week', zh: '周', en: 'Week', range: '1-7 / SUN-SAT', min: 1, max: 7 },
  { index: 6, key: 'year', zh: '年', en: 'Year', range: '1970-2099', min: 1970, max: 2099 },
];

export const WEEKDAY_NAMES_ZH: Record<string, string> = {
  '1': '周日', SUN: '周日',
  '2': '周一', MON: '周一',
  '3': '周二', TUE: '周二',
  '4': '周三', WED: '周三',
  '5': '周四', THU: '周四',
  '6': '周五', FRI: '周五',
  '7': '周六', SAT: '周六',
};

export const WEEKDAY_NAMES_EN: Record<string, string> = {
  '1': 'Sun', SUN: 'Sun',
  '2': 'Mon', MON: 'Mon',
  '3': 'Tue', TUE: 'Tue',
  '4': 'Wed', WED: 'Wed',
  '5': 'Thu', THU: 'Thu',
  '6': 'Fri', FRI: 'Fri',
  '7': 'Sat', SAT: 'Sat',
};

const FIELD_PATTERNS: RegExp[] = [
  /^(\*|\d{1,2}(-\d{1,2})?(\/\d{1,2})?|\*\/\d{1,2})(,(\d{1,2}(-\d{1,2})?(\/\d{1,2})?))*$/, // second
  /^(\*|\d{1,2}(-\d{1,2})?(\/\d{1,2})?|\*\/\d{1,2})(,(\d{1,2}(-\d{1,2})?(\/\d{1,2})?))*$/, // minute
  /^(\*|\d{1,2}(-\d{1,2})?(\/\d{1,2})?|\*\/\d{1,2})(,(\d{1,2}(-\d{1,2})?(\/\d{1,2})?))*$/, // hour
  /^(\*|\?|L|LW|L-\d{1,2}|\d{1,2}W|\d{1,2}(-\d{1,2})?(\/\d{1,2})?|\*\/\d{1,2})(,(\d{1,2}(-\d{1,2})?(\/\d{1,2})?))*$/i, // day
  /^(\*|([1-9]|1[0-2]|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(-([1-9]|1[0-2]|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC))?(\/\d{1,2})?|\*\/\d{1,2})(,(([1-9]|1[0-2]|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(-([1-9]|1[0-2]|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC))?))*$/i, // month
  /^(\*|\?|L|[1-7]L|[1-7]#[1-5]|([1-7]|SUN|MON|TUE|WED|THU|FRI|SAT)(-([1-7]|SUN|MON|TUE|WED|THU|FRI|SAT))?(\/\d{1,2})?)(,(([1-7]|SUN|MON|TUE|WED|THU|FRI|SAT)(-([1-7]|SUN|MON|TUE|WED|THU|FRI|SAT))?))*$/i, // week
  /^(\*|\d{4}(-\d{4})?(\/\d{1,2})?)(,\d{4})*$/, // year
];

export interface ParsedCronResult {
  valid: boolean;
  fields: string[];
  errorZh?: string;
  errorEn?: string;
}

export function parseQuartzCron(expr?: string): ParsedCronResult {
  const trimmed = (expr || '').trim();
  if (!trimmed) {
    return { valid: false, fields: [], errorZh: '请输入 Cron 表达式', errorEn: 'Enter a Cron expression' };
  }
  const fields = trimmed.split(/\s+/);
  if (fields.length < 6 || fields.length > 7) {
    return {
      valid: false,
      fields,
      errorZh: `Quartz Cron 需要 6 或 7 位（当前 ${fields.length} 位）：秒 分 时 日 月 周 [年]`,
      errorEn: `Quartz Cron requires 6 or 7 fields (got ${fields.length}): Sec Min Hour Day Mon Week [Year]`,
    };
  }

  for (let i = 0; i < fields.length; i += 1) {
    if (!FIELD_PATTERNS[i].test(fields[i])) {
      const meta = CRON_FIELD_META[i];
      return {
        valid: false,
        fields,
        errorZh: `「${meta.zh}」字段格式无效：${fields[i]}（允许范围 ${meta.range}）`,
        errorEn: `Invalid ${meta.en} field: ${fields[i]} (expected ${meta.range})`,
      };
    }
  }

  const dom = fields[3];
  const dow = fields[5];
  if (dom === '?' && dow === '?') {
    return {
      valid: false,
      fields,
      errorZh: '「日」和「周」不能同时为 ?，请至少指定其一或设为 *',
      errorEn: 'Day-of-month and Day-of-week cannot both be ?',
    };
  }
  if (dom !== '?' && dow !== '?') {
    return {
      valid: false,
      fields,
      errorZh: 'Quartz 规范要求「日」和「周」必须有一项为 ?',
      errorEn: 'Quartz requires either Day-of-month or Day-of-week to be ?',
    };
  }

  return { valid: true, fields };
}

function pad2(val: string): string {
  return /^\d$/.test(val) ? `0${val}` : val;
}

function formatWeekToken(token: string, locale: LocaleKey): string {
  const dict = locale === 'en' ? WEEKDAY_NAMES_EN : WEEKDAY_NAMES_ZH;
  const upper = token.toUpperCase();
  if (upper.includes('-')) {
    const [a, b] = upper.split('-');
    return `${dict[a] || a}${locale === 'en' ? '-' : '至'}${dict[b] || b}`;
  }
  if (upper.includes(',')) {
    return upper
      .split(',')
      .map((part) => dict[part] || part)
      .join(locale === 'en' ? ', ' : '、');
  }
  if (upper.endsWith('L') && upper.length > 1) {
    const d = dict[upper.slice(0, -1)] || upper.slice(0, -1);
    return locale === 'en' ? `last ${d}` : `最后一个${d}`;
  }
  if (upper.includes('#')) {
    const [w, nth] = upper.split('#');
    const d = dict[w] || w;
    return locale === 'en' ? `#${nth} ${d}` : `第${nth}个${d}`;
  }
  return dict[upper] || upper;
}

export function describeCron(expr?: string, locale: LocaleKey = 'zh-CN'): string {
  const parsed = parseQuartzCron(expr);
  if (!parsed.valid) {
    return locale === 'en' ? (parsed.errorEn || 'Invalid Cron') : (parsed.errorZh || '无效 Cron 表达式');
  }
  const [sec, min, hour, dom, mon, dow, year] = parsed.fields;
  const isEn = locale === 'en';
  const yearPrefix = year && year !== '*' ? (isEn ? `In ${year}, ` : `${year} 年 `) : '';

  // Every N seconds (supports non-zero start, e.g. 5/15)
  const secStep = sec.match(/^(\*|\d+)\/(\d+)$/);
  if (secStep && min === '*' && hour === '*' && dom === '*' && mon === '*' && dow === '?') {
    const start = secStep[1];
    const step = secStep[2];
    const startHint = start === '*' || start === '0' ? '' : (isEn ? ` (from :${pad2(start)})` : `（从第 ${start} 秒开始）`);
    return `${yearPrefix}${isEn ? `Every ${step} seconds${startHint}` : `每 ${step} 秒执行一次${startHint}`}`;
  }
  if (sec === '*' && min === '*' && hour === '*' && dom === '*' && mon === '*' && dow === '?') {
    return `${yearPrefix}${isEn ? 'Every second' : '每秒执行一次'}`;
  }

  // Every minute / every N minutes (supports non-zero start, e.g. 7/10)
  if (/^\d+$/.test(sec) && min === '*' && hour === '*' && dom === '*' && mon === '*' && dow === '?') {
    return `${yearPrefix}${isEn ? `Every minute (at :${pad2(sec)}s)` : sec === '0' ? '每分钟执行一次' : `每分钟第 ${sec} 秒执行`}`;
  }
  const minStep = min.match(/^(\*|\d+)\/(\d+)$/);
  if (/^\d+$/.test(sec) && minStep && hour === '*' && dom === '*' && mon === '*' && dow === '?') {
    const start = minStep[1];
    const step = minStep[2];
    const startHint = start === '*' || start === '0' ? '' : (isEn ? ` (from :${pad2(start)})` : `（从第 ${start} 分开始）`);
    return `${yearPrefix}${isEn ? `Every ${step} minutes${startHint}` : `每 ${step} 分钟执行一次${startHint}`}`;
  }

  // Hourly / every N hours (supports non-zero start, e.g. 2/4)
  if (/^\d+$/.test(sec) && /^\d+$/.test(min) && hour === '*' && dom === '*' && mon === '*' && dow === '?') {
    if (min === '0' && sec === '0') {
      return `${yearPrefix}${isEn ? 'Every hour on the hour' : '每小时整点执行'}`;
    }
    return `${yearPrefix}${isEn ? `Every hour at :${pad2(min)}${sec !== '0' ? `:${pad2(sec)}` : ''}` : `每小时第 ${min} 分${sec !== '0' ? ` ${sec} 秒` : ''}执行`}`;
  }
  const hourStep = hour.match(/^(\*|\d+)\/(\d+)$/);
  if (/^\d+$/.test(sec) && /^\d+$/.test(min) && hourStep && dom === '*' && mon === '*' && dow === '?') {
    const start = hourStep[1];
    const step = hourStep[2];
    const startHint = start === '*' || start === '0' ? '' : (isEn ? ` from ${pad2(start)}:00` : `，从 ${pad2(start)} 时起`);
    return `${yearPrefix}${isEn ? `Every ${step} hours at :${pad2(min)}${startHint}` : `每 ${step} 小时（:${pad2(min)}${startHint}）执行`}`;
  }

  const timeStr =
    /^\d+$/.test(hour) && /^\d+$/.test(min) && /^\d+$/.test(sec)
      ? sec === '0'
        ? `${pad2(hour)}:${pad2(min)}`
        : `${pad2(hour)}:${pad2(min)}:${pad2(sec)}`
      : null;

  // Daily
  if (timeStr && dom === '*' && mon === '*' && dow === '?') {
    return `${yearPrefix}${isEn ? `Daily at ${timeStr}` : `每日 ${timeStr} 执行`}`;
  }

  // Daily multiple hours
  if (/^\d+(,\d+)+$/.test(hour) && /^\d+$/.test(min) && /^\d+$/.test(sec) && dom === '*' && mon === '*' && dow === '?') {
    const times = hour.split(',').map((h) => `${pad2(h)}:${pad2(min)}`).join(isEn ? ', ' : '、');
    return `${yearPrefix}${isEn ? `Daily at ${times}` : `每日 ${times} 执行`}`;
  }

  // Weekly / Weekdays
  if (timeStr && dom === '?' && mon === '*' && dow !== '*') {
    const wk = formatWeekToken(dow, locale);
    return `${yearPrefix}${isEn ? `${wk} at ${timeStr}` : `每${wk.startsWith('周') ? wk : ` ${wk}`} ${timeStr} 执行`}`;
  }

  // Monthly
  if (timeStr && mon === '*' && dow === '?' && dom !== '*') {
    if (dom.toUpperCase() === 'L') {
      return `${yearPrefix}${isEn ? `Last day of month at ${timeStr}` : `每月最后一天 ${timeStr} 执行`}`;
    }
    if (/^\d+$/.test(dom)) {
      return `${yearPrefix}${isEn ? `Monthly on day ${dom} at ${timeStr}` : `每月 ${dom} 日 ${timeStr} 执行`}`;
    }
  }

  // Structured fallback description
  const parts: string[] = [];
  if (mon !== '*') parts.push(isEn ? `Mon ${mon}` : `${mon}月`);
  if (dom !== '*' && dom !== '?') parts.push(isEn ? `Day ${dom}` : `${dom}日`);
  if (dow !== '*' && dow !== '?') parts.push(formatWeekToken(dow, locale));
  if (hour !== '*') parts.push(isEn ? `Hour ${hour}` : `${hour}时`);
  if (min !== '*') parts.push(isEn ? `Min ${min}` : `${min}分`);
  if (sec !== '*' && sec !== '0') parts.push(isEn ? `Sec ${sec}` : `${sec}秒`);
  if (parts.length === 0) return `${yearPrefix}${isEn ? 'Scheduled by Cron' : '按 Cron 规则调度'}`;
  return `${yearPrefix}${parts.join(' ')}${isEn ? '' : ' 执行'}`;
}

export function describeSchedule(
  scheduleType: string | undefined,
  scheduleConf: string | undefined,
  locale: LocaleKey = 'zh-CN',
): string {
  const isEn = locale === 'en';
  if (!scheduleType || scheduleType === 'NONE') {
    return isEn ? 'Manual trigger only' : '仅支持手动 / API 触发';
  }
  const conf = (scheduleConf || '').trim();
  if (!conf) return '-';
  if (scheduleType === 'FIX_RATE') {
    const secs = Number(conf);
    if (!Number.isFinite(secs) || secs <= 0) {
      return isEn ? 'Invalid interval (seconds)' : '无效的固定频率秒数';
    }
    if (secs >= 3600 && secs % 3600 === 0) {
      const h = secs / 3600;
      return isEn ? `Every ${secs}s (${h}h)` : `每 ${secs} 秒（${h} 小时）`;
    }
    if (secs >= 60 && secs % 60 === 0) {
      const m = secs / 60;
      return isEn ? `Every ${secs}s (${m} min)` : `每 ${secs} 秒（${m} 分钟）`;
    }
    return isEn ? `Every ${secs}s` : `每 ${secs} 秒执行一次`;
  }
  return describeCron(conf, locale);
}

export function formatRelativeCountdown(
  timestampStr: string,
  locale: LocaleKey = 'zh-CN',
  nowMs: number = Date.now(),
): string {
  const target = dayjs(timestampStr);
  if (!target.isValid()) return '';
  const diffSec = Math.round((target.valueOf() - nowMs) / 1000);
  const isEn = locale === 'en';
  if (diffSec <= 0) return isEn ? 'Now' : '即将执行';
  if (diffSec < 60) return isEn ? `in ${diffSec}s` : `${diffSec} 秒后`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isEn ? `in ${diffMin}m` : `${diffMin} 分钟后`;
  const diffHour = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (diffHour < 24) {
    return remMin > 0
      ? (isEn ? `in ${diffHour}h ${remMin}m` : `${diffHour} 小时 ${remMin} 分后`)
      : (isEn ? `in ${diffHour}h` : `${diffHour} 小时后`);
  }
  const diffDay = Math.floor(diffHour / 24);
  const remHour = diffHour % 24;
  return remHour > 0
    ? (isEn ? `in ${diffDay}d ${remHour}h` : `${diffDay} 天 ${remHour} 小时后`)
    : (isEn ? `in ${diffDay}d` : `${diffDay} 天后`);
}

export function formatWeekdayShort(timestampStr: string, locale: LocaleKey = 'zh-CN'): string {
  const d = dayjs(timestampStr);
  if (!d.isValid()) return '';
  const zhDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const enDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (locale === 'en' ? enDays : zhDays)[d.day()] || '';
}

/**
 * Updates a single slot of a Quartz Cron expression while automatically
 * maintaining the Quartz Day-of-Month (index 3) / Day-of-Week (index 5) `?`
 * mutual-exclusion invariant.
 */
export function updateCronField(expr: string | undefined, fieldIndex: number, newValue: string): string {
  const baseFields = (expr || '').trim().split(/\s+/).filter(Boolean);
  const fields = ['0', '0', '0', '*', '*', '?'];
  for (let i = 0; i < Math.min(baseFields.length, 7); i += 1) {
    fields[i] = baseFields[i];
  }
  fields[fieldIndex] = newValue;

  // Enforce Quartz mutual exclusion between DOM (3) and DOW (5).
  if (fieldIndex === 3 && newValue !== '?') {
    fields[5] = '?';
  } else if (fieldIndex === 5 && newValue !== '?') {
    fields[3] = '?';
  } else if (fields[3] === '?' && fields[5] === '?') {
    if (fieldIndex === 3) fields[5] = '*';
    else fields[3] = '*';
  }

  return fields.join(' ');
}

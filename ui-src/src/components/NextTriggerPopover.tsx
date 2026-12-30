import React, { useCallback, useRef, useState } from 'react';
import { Button, Flex, Popover, Spin, Tag, Tooltip, Typography, message } from 'antd';
import type { TooltipPlacement } from 'antd/es/tooltip';
import { ClockCircleOutlined, CopyOutlined, ReloadOutlined } from '@ant-design/icons';
import { copyText, invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import {
  describeSchedule,
  formatRelativeCountdown,
  formatWeekdayShort,
  parseQuartzCron,
} from '../utils/cronUtils';

const NEXT_CACHE_TTL_MS = 30_000;
const nextTriggerCache = new Map<string, { items: string[]; fetchedAt: number }>();

interface NextTriggerPopoverProps {
  scheduleType?: string;
  scheduleConf?: string;
  title?: string;
  trigger?: 'hover' | 'click' | Array<'hover' | 'click'>;
  placement?: TooltipPlacement;
  children: React.ReactElement;
}

export const NextTriggerPopover: React.FC<NextTriggerPopoverProps> = ({
  scheduleType,
  scheduleConf,
  title,
  trigger = ['hover', 'click'],
  placement = 'bottomLeft',
  children,
}) => {
  const { connectionId, locale } = useWorkbench();
  const isEn = locale === 'en';
  const [items, setItems] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const seqRef = useRef(0);

  const st = (scheduleType || 'NONE').toUpperCase();
  const sc = (scheduleConf || '').trim();
  const disabled = st === 'NONE' || !sc;
  const cacheKey = `${connectionId}::${st}::${sc}`;

  const fetchNext = useCallback(
    async (force = false) => {
      if (disabled || !connectionId) return;
      if (st === 'CRON') {
        const parsed = parseQuartzCron(sc);
        if (!parsed.valid) {
          setItems([]);
          setError(isEn ? (parsed.errorEn || 'Invalid Cron') : (parsed.errorZh || 'Cron 格式无效'));
          return;
        }
      }
      const cached = nextTriggerCache.get(cacheKey);
      if (!force && cached && Date.now() - cached.fetchedAt < NEXT_CACHE_TTL_MS) {
        setItems(cached.items);
        setError('');
        return;
      }
      const seq = ++seqRef.current;
      setLoading(true);
      setError('');
      try {
        const res = await invokeRPC<{ items: string[] }>('xxljob/jobs/nextTriggerTime', {
          connectionId,
          scheduleType: st,
          scheduleConf: sc,
        });
        if (seq !== seqRef.current) return;
        const list = res.items || [];
        nextTriggerCache.set(cacheKey, { items: list, fetchedAt: Date.now() });
        setItems(list);
      } catch (err) {
        if (seq !== seqRef.current) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [disabled, connectionId, st, sc, cacheKey, isEn],
  );

  if (disabled) {
    return (
      <Tooltip title={isEn ? 'Manual trigger only (no automatic schedule)' : '仅支持手动 / API 触发（无自动调度）'}>
        {children}
      </Tooltip>
    );
  }

  const handleCopy = async (text: string, labelZh: string, labelEn: string) => {
    const ok = await copyText(text);
    if (ok) message.success(isEn ? `Copied ${labelEn}: ${text}` : `已复制${labelZh}：${text}`);
  };

  const content = (
    <div className="xj-next-popover" onClick={(e) => e.stopPropagation()}>
      <Flex align="center" justify="space-between" gap={8} style={{ marginBottom: 6 }}>
        <Flex align="center" gap={6} style={{ minWidth: 0 }}>
          <Tag color="blue" style={{ margin: 0, fontSize: 10.5, flexShrink: 0 }}>
            {st === 'FIX_RATE' ? (isEn ? 'FIX_RATE' : '固定频率') : 'CRON'}
          </Tag>
          <Typography.Text
            className="mono-text tabular-nums"
            ellipsis={{ tooltip: sc }}
            style={{ fontSize: 12, fontWeight: 600 }}
          >
            {sc}
          </Typography.Text>
        </Flex>
        <Flex align="center" gap={2} style={{ flexShrink: 0 }}>
          <Tooltip title={isEn ? 'Copy expression' : '复制表达式'}>
            <Button
              type="text"
              size="small"
              icon={<CopyOutlined />}
              onClick={() => void handleCopy(sc, '表达式', 'expression')}
            />
          </Tooltip>
          <Tooltip title={isEn ? 'Refresh' : '重新计算'}>
            <Button
              type="text"
              size="small"
              icon={<ReloadOutlined spin={loading} />}
              onClick={() => void fetchNext(true)}
            />
          </Tooltip>
        </Flex>
      </Flex>

      <div className="xj-next-popover-desc">
        {title ? `${title} · ` : ''}
        {describeSchedule(st, sc, locale)}
      </div>

      <div className="xj-next-popover-divider" />

      <Flex align="center" justify="space-between" style={{ marginBottom: 6 }}>
        <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
          <ClockCircleOutlined style={{ marginRight: 4 }} />
          {isEn ? 'Next 5 trigger times' : '未来 5 次预计运行'}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 10.5 }}>
          {isEn ? 'Click time to copy' : '点击时间可复制'}
        </Typography.Text>
      </Flex>

      {loading && items.length === 0 ? (
        <Flex justify="center" align="center" style={{ padding: '14px 0' }}>
          <Spin size="small" />
        </Flex>
      ) : error ? (
        <Typography.Text type="danger" style={{ fontSize: 12, display: 'block', padding: '4px 0' }}>
          {error}
        </Typography.Text>
      ) : items.length === 0 ? (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {isEn ? 'No upcoming runs returned.' : '暂无后续执行时间'}
        </Typography.Text>
      ) : (
        <div className="xj-next-run-list">
          {items.map((ts, idx) => {
            const isFirst = idx === 0;
            const weekday = formatWeekdayShort(ts, locale);
            const countdown = isFirst ? formatRelativeCountdown(ts, locale) : '';
            return (
              <button
                key={`${ts}-${idx}`}
                type="button"
                className={`xj-next-run-item${isFirst ? ' xj-next-run-item--first' : ''}`}
                onClick={() => void handleCopy(ts, '运行时间', 'timestamp')}
              >
                <span className="xj-next-run-idx tabular-nums">{idx + 1}</span>
                <span className="mono-text tabular-nums" style={{ flex: 1, fontSize: 12 }}>
                  {ts}
                </span>
                <span style={{ fontSize: 11, color: 'var(--xj-text-tertiary)', flexShrink: 0 }}>
                  {weekday}
                </span>
                {isFirst && countdown && (
                  <Tag color="processing" style={{ margin: 0, fontSize: 10.5, lineHeight: '16px', padding: '0 5px' }}>
                    {countdown}
                  </Tag>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <Popover
      content={content}
      trigger={trigger}
      placement={placement}
      mouseEnterDelay={0.2}
      onOpenChange={(open) => {
        if (open) void fetchNext(false);
      }}
      overlayInnerStyle={{ padding: '12px 14px' }}
    >
      {children}
    </Popover>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Flex,
  Input,
  InputNumber,
  Radio,
  Space,
  Spin,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CopyOutlined,
  ExclamationCircleFilled,
  ReloadOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { copyText, invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import { CRON_PRESETS, CRON_PRESET_GROUPS } from '../utils/cronPresets';
import {
  CRON_FIELD_META,
  describeCron,
  formatRelativeCountdown,
  formatWeekdayShort,
  parseQuartzCron,
  updateCronField,
} from '../utils/cronUtils';

interface CronEditorProps {
  value?: string;
  onChange?: (val: string) => void;
  connectionId: string;
}

type FieldMode = 'every' | 'unset' | 'interval' | 'range' | 'specific' | 'last';

function parseFieldEditorState(fieldVal: string, index: number): {
  mode: FieldMode;
  intervalStart: number;
  intervalStep: number;
  rangeFrom: number;
  rangeTo: number;
  specific: number[];
} {
  const meta = CRON_FIELD_META[index];
  const raw = (fieldVal || '*').trim().toUpperCase();
  const base = {
    mode: 'every' as FieldMode,
    intervalStart: meta.min,
    intervalStep: index <= 1 ? 5 : 1,
    rangeFrom: meta.min,
    rangeTo: Math.min(meta.max, meta.min + 5),
    specific: [meta.min],
  };

  if (raw === '*') return { ...base, mode: 'every' };
  if (raw === '?') return { ...base, mode: 'unset' };
  if (raw === 'L' && index === 3) return { ...base, mode: 'last' };

  const stepMatch = raw.match(/^(\*|\d+)\/(\d+)$/);
  if (stepMatch) {
    return {
      ...base,
      mode: 'interval',
      intervalStart: stepMatch[1] === '*' ? meta.min : Number(stepMatch[1]),
      intervalStep: Math.max(1, Number(stepMatch[2])),
    };
  }

  const rangeMatch = raw.match(/^(\d+)-(\d+)$/);
  if (rangeMatch) {
    return {
      ...base,
      mode: 'range',
      rangeFrom: Number(rangeMatch[1]),
      rangeTo: Number(rangeMatch[2]),
    };
  }

  if (/^\d+(,\d+)*$/.test(raw)) {
    return {
      ...base,
      mode: 'specific',
      specific: raw.split(',').map((n) => Number(n)).filter((n) => !Number.isNaN(n)),
    };
  }

  return base;
}

export const CronEditor: React.FC<CronEditorProps> = ({ value = '', onChange, connectionId }) => {
  const { locale } = useWorkbench();
  const isEn = locale === 'en';
  const [builderOpen, setBuilderOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('presets');
  const [nextTimes, setNextTimes] = useState<string[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const seqRef = useRef(0);

  const parsed = useMemo(() => parseQuartzCron(value), [value]);
  const slots = useMemo(() => {
    const fallback = ['0', '0/5', '*', '*', '*', '?'];
    if (parsed.fields.length >= 6) return parsed.fields.slice(0, 7);
    return fallback.map((f, idx) => parsed.fields[idx] ?? f);
  }, [parsed.fields]);

  const fetchPreview = useCallback(
    async (expr: string) => {
      if (!connectionId) return;
      const check = parseQuartzCron(expr);
      if (!check.valid) {
        setNextTimes([]);
        setPreviewError('');
        return;
      }
      const seq = ++seqRef.current;
      setPreviewLoading(true);
      setPreviewError('');
      try {
        const res = await invokeRPC<{ items: string[] }>('xxljob/jobs/nextTriggerTime', {
          connectionId,
          scheduleType: 'CRON',
          scheduleConf: expr.trim(),
        });
        if (seq !== seqRef.current) return;
        setNextTimes(res.items || []);
      } catch (err) {
        if (seq !== seqRef.current) return;
        setNextTimes([]);
        setPreviewError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === seqRef.current) setPreviewLoading(false);
      }
    },
    [connectionId],
  );

  // Auto-debounced next 5 runs preview whenever expression changes
  useEffect(() => {
    const trimmed = (value || '').trim();
    if (!trimmed || !parseQuartzCron(trimmed).valid) {
      setNextTimes([]);
      setPreviewError('');
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchPreview(trimmed);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [value, fetchPreview]);

  const handleCopyExpr = async () => {
    if (!value) return;
    const ok = await copyText(value.trim());
    if (ok) message.success(isEn ? 'Copied Cron expression' : '已复制 Cron 表达式');
  };

  const handleSlotClick = (idx: number) => {
    if (idx >= 6) return;
    setBuilderOpen(true);
    setActiveTab(String(idx));
  };

  const renderFieldBuilder = (idx: number) => {
    const meta = CRON_FIELD_META[idx];
    const current = slots[idx] || '*';
    const state = parseFieldEditorState(current, idx);
    const allowUnset = idx === 3 || idx === 5;
    const allowLast = idx === 3;

    const emit = (nextToken: string) => {
      const updated = updateCronField(value || '0 0/5 * * * ?', idx, nextToken);
      onChange?.(updated);
    };

    const gridValues = Array.from({ length: meta.max - meta.min + 1 }, (_, i) => meta.min + i);
    const weekLabelsZh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const weekLabelsEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return (
      <Space direction="vertical" size={10} style={{ width: '100%' }}>
        <Radio.Group
          value={state.mode}
          onChange={(e) => {
            const m = e.target.value as FieldMode;
            if (m === 'every') emit('*');
            else if (m === 'unset') emit('?');
            else if (m === 'last') emit('L');
            else if (m === 'interval') emit(`${state.intervalStart}/${state.intervalStep}`);
            else if (m === 'range') emit(`${state.rangeFrom}-${state.rangeTo}`);
            else if (m === 'specific') emit(state.specific.join(',') || String(meta.min));
          }}
        >
          <Space direction="vertical" size={8} style={{ width: '100%' }}>
            <Radio value="every">
              {isEn ? `Every ${meta.en}` : `每${meta.zh} (*)`}
            </Radio>
            {allowUnset && (
              <Radio value="unset">
                {isEn ? 'Not specified (?)' : '不指定 (?) — 与另一项互斥'}
              </Radio>
            )}
            {allowLast && (
              <Radio value="last">
                {isEn ? 'Last day of month (L)' : '本月最后一天 (L)'}
              </Radio>
            )}
            <Radio value="interval">
              <Space size={6} wrap>
                <span>{isEn ? 'From' : '从'}</span>
                <InputNumber
                  size="small"
                  min={meta.min}
                  max={meta.max}
                  value={state.intervalStart}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(v) => emit(`${v ?? meta.min}/${state.intervalStep}`)}
                  style={{ width: 64 }}
                />
                <span>{isEn ? `every` : `${meta.zh}开始，每`}</span>
                <InputNumber
                  size="small"
                  min={1}
                  max={meta.max}
                  value={state.intervalStep}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(v) => emit(`${state.intervalStart}/${v ?? 1}`)}
                  style={{ width: 64 }}
                />
                <span>{isEn ? meta.en : `${meta.zh}执行一次`}</span>
              </Space>
            </Radio>
            <Radio value="range">
              <Space size={6} wrap>
                <span>{isEn ? 'Range from' : '周期从'}</span>
                <InputNumber
                  size="small"
                  min={meta.min}
                  max={meta.max}
                  value={state.rangeFrom}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(v) => emit(`${v ?? meta.min}-${state.rangeTo}`)}
                  style={{ width: 64 }}
                />
                <span>{isEn ? 'to' : '至'}</span>
                <InputNumber
                  size="small"
                  min={meta.min}
                  max={meta.max}
                  value={state.rangeTo}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(v) => emit(`${state.rangeFrom}-${v ?? meta.max}`)}
                  style={{ width: 64 }}
                />
              </Space>
            </Radio>
            <Radio value="specific">
              {isEn ? `Specific ${meta.en} values` : `指定${meta.zh}`}
            </Radio>
          </Space>
        </Radio.Group>

        {state.mode === 'specific' && (
          <Checkbox.Group
            value={state.specific}
            onChange={(vals) => {
              const sorted = (vals as number[]).slice().sort((a, b) => a - b);
              emit(sorted.length > 0 ? sorted.join(',') : String(meta.min));
            }}
            style={{ width: '100%' }}
          >
            <div className="xj-cron-grid">
              {gridValues.map((num) => (
                <Checkbox key={num} value={num} style={{ marginInlineStart: 0, fontSize: 12 }}>
                  {idx === 5
                    ? (isEn ? weekLabelsEn[num - 1] : weekLabelsZh[num - 1])
                    : String(num).padStart(2, '0')}
                </Checkbox>
              ))}
            </div>
          </Checkbox.Group>
        )}
      </Space>
    );
  };

  const tabItems = [
    {
      key: 'presets',
      label: isEn ? 'Presets' : '快捷模板',
      children: (
        <Space direction="vertical" size={8} style={{ width: '100%' }}>
          {CRON_PRESET_GROUPS.map((group) => {
            const groupPresets = CRON_PRESETS.filter((p) => p.group === group.key);
            return (
              <Flex key={group.key} align="flex-start" gap={8}>
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 11.5, width: 46, flexShrink: 0, paddingTop: 3 }}
                >
                  {isEn ? group.en : group.zh}
                </Typography.Text>
                <Space size={[6, 6]} wrap>
                  {groupPresets.map((p) => {
                    const active = (value || '').trim() === p.expr;
                    return (
                      <Tooltip key={p.expr} title={<span className="mono-text">{p.expr}</span>}>
                        <Tag
                          color={active ? 'processing' : undefined}
                          style={{ cursor: 'pointer', margin: 0 }}
                          onClick={() => onChange?.(p.expr)}
                        >
                          {isEn ? p.labelEn : p.labelZh}
                        </Tag>
                      </Tooltip>
                    );
                  })}
                </Space>
              </Flex>
            );
          })}
        </Space>
      ),
    },
    ...CRON_FIELD_META.slice(0, 6).map((m) => ({
      key: String(m.index),
      label: isEn ? m.en : m.zh,
      children: renderFieldBuilder(m.index),
    })),
  ];

  return (
    <Space direction="vertical" size={8} style={{ width: '100%' }}>
      {/* Input row */}
      <Flex gap={8} align="center">
        <Input
          className="mono-text"
          allowClear
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder="0 0/5 * * * ?"
          prefix={
            value ? (
              parsed.valid ? (
                <CheckCircleFilled style={{ color: '#10b981' }} />
              ) : (
                <ExclamationCircleFilled style={{ color: '#ef4444' }} />
              )
            ) : null
          }
          suffix={
            <Tooltip title={isEn ? 'Copy Cron expression' : '复制 Cron 表达式'}>
              <CopyOutlined
                style={{ cursor: value ? 'pointer' : 'not-allowed', color: 'var(--xj-text-tertiary)' }}
                onClick={() => void handleCopyExpr()}
              />
            </Tooltip>
          }
        />
        <Button
          icon={<SettingOutlined />}
          type={builderOpen ? 'primary' : 'default'}
          onClick={() => setBuilderOpen((v) => !v)}
        >
          {isEn ? 'Builder' : '可视化'}
        </Button>
      </Flex>

      {/* Field breakdown pills */}
      <div className="xj-cron-slots">
        {slots.map((tok, idx) => {
          const meta = CRON_FIELD_META[idx];
          if (!meta) return null;
          const active = builderOpen && activeTab === String(idx);
          return (
            <Tooltip
              key={meta.key}
              title={isEn ? `Click to edit ${meta.en} (${meta.range})` : `点击编辑「${meta.zh}」(${meta.range})`}
            >
              <button
                type="button"
                className={`xj-cron-slot${active ? ' xj-cron-slot--active' : ''}`}
                onClick={() => handleSlotClick(idx)}
              >
                <span className="xj-cron-slot-label">{isEn ? meta.en : meta.zh}</span>
                <span className="xj-cron-slot-value mono-text">{tok}</span>
              </button>
            </Tooltip>
          );
        })}
      </div>

      {/* Live semantic description */}
      {value && (
        <Typography.Text
          type={parsed.valid ? 'secondary' : 'danger'}
          style={{ fontSize: 12 }}
        >
          {parsed.valid
            ? describeCron(value, locale)
            : (isEn ? parsed.errorEn : parsed.errorZh)}
        </Typography.Text>
      )}

      {/* Collapsible visual builder */}
      {builderOpen && (
        <div className="xj-cron-builder">
          <Tabs
            size="small"
            activeKey={activeTab}
            onChange={setActiveTab}
            items={tabItems}
            style={{ marginBottom: 0 }}
          />
        </div>
      )}

      {/* Auto-debounced Next 5 Runs preview */}
      {(previewLoading || previewError || nextTimes.length > 0) && (
        <Alert
          type={previewError ? 'error' : 'info'}
          showIcon={false}
          style={{ padding: '10px 12px' }}
          message={
            <Flex align="center" justify="space-between" style={{ marginBottom: previewError || nextTimes.length > 0 ? 6 : 0 }}>
              <Space size={6} style={{ fontSize: 12, fontWeight: 500 }}>
                <ClockCircleOutlined />
                <span>{isEn ? 'Next 5 trigger times (live preview)' : '未来 5 次调度时间（自动预览）'}</span>
                {previewLoading && <Spin size="small" />}
              </Space>
              <Button
                type="text"
                size="small"
                icon={<ReloadOutlined spin={previewLoading} />}
                onClick={() => void fetchPreview(value)}
                style={{ height: 22 }}
              />
            </Flex>
          }
          description={
            previewError ? (
              <span style={{ fontSize: 12 }}>{previewError}</span>
            ) : nextTimes.length > 0 ? (
              <div className="xj-next-run-list">
                {nextTimes.map((ts, idx) => (
                  <button
                    key={`${ts}-${idx}`}
                    type="button"
                    className={`xj-next-run-item${idx === 0 ? ' xj-next-run-item--first' : ''}`}
                    onClick={() => void copyText(ts).then((ok) => ok && message.success(isEn ? `Copied: ${ts}` : `已复制：${ts}`))}
                  >
                    <span className="xj-next-run-idx tabular-nums">{idx + 1}</span>
                    <span className="mono-text tabular-nums" style={{ flex: 1, fontSize: 12 }}>{ts}</span>
                    <span style={{ fontSize: 11, color: 'var(--xj-text-tertiary)' }}>
                      {formatWeekdayShort(ts, locale)}
                    </span>
                    {idx === 0 && (
                      <Tag color="processing" style={{ margin: 0, fontSize: 10.5, lineHeight: '16px', padding: '0 5px' }}>
                        {formatRelativeCountdown(ts, locale)}
                      </Tag>
                    )}
                  </button>
                ))}
              </div>
            ) : null
          }
        />
      )}
    </Space>
  );
};

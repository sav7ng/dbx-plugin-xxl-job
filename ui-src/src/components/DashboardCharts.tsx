import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Card, Col, Divider, Row, Segmented, Space, Tag, Typography } from 'antd';
import { CheckCircleOutlined, WarningOutlined } from '@ant-design/icons';
import { useWorkbench } from '../context/WorkbenchContext';
import type { ChartInfo, DashboardOverview } from '../types/xxljob';
import {
  buildAreaPath,
  buildMonotoneSplinePath,
  computeNiceMax,
  formatAxisCount,
  pickNearestIndex,
  type ChartPoint,
} from '../utils/chartGeometry';
import { AnimatedNumber } from './AnimatedNumber';

export type ChartRangeKey = 'today' | '7d' | '30d';
type TrendSeriesKey = 'success' | 'fail' | 'running';

interface DailyTrendRow {
  day: string;
  shortDay: string;
  suc: number;
  fail: number;
  run: number;
  total: number;
}

const TREND_HEIGHT = 114;
const TREND_PAD = { top: 10, right: 8, bottom: 6, left: 34 } as const;

const SERIES_META: Record<
  TrendSeriesKey,
  { color: string; strokeWidth: number; topOpacity: number; bottomOpacity: number }
> = {
  success: { color: '#10b981', strokeWidth: 2, topOpacity: 0.26, bottomOpacity: 0.02 },
  fail: { color: '#ef4444', strokeWidth: 1.75, topOpacity: 0.22, bottomOpacity: 0.01 },
  running: { color: '#1677ff', strokeWidth: 1.5, topOpacity: 0.18, bottomOpacity: 0.01 },
};

interface DailyTrendAreaChartProps {
  rows: DailyTrendRow[];
  isEn: boolean;
}

const DailyTrendAreaChart: React.FC<DailyTrendAreaChartProps> = ({ rows, isEn }) => {
  const uid = useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(320);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeSeries, setActiveSeries] = useState<TrendSeriesKey | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hasFail = useMemo(() => rows.some((r) => r.fail > 0), [rows]);
  const hasRun = useMemo(() => rows.some((r) => r.run > 0), [rows]);
  const peakValue = useMemo(
    () => Math.max(0, ...rows.flatMap((r) => [r.suc, r.fail, r.run])),
    [rows],
  );
  const yMax = useMemo(() => computeNiceMax(peakValue), [peakValue]);

  const plotW = Math.max(1, width - TREND_PAD.left - TREND_PAD.right);
  const plotH = Math.max(1, TREND_HEIGHT - TREND_PAD.top - TREND_PAD.bottom);
  const baselineY = TREND_PAD.top + plotH;
  const isSingle = rows.length === 1;
  const singleSpan: [number, number] | undefined = isSingle
    ? [TREND_PAD.left, TREND_PAD.left + plotW]
    : undefined;

  const seriesPoints = useMemo(() => {
    const toY = (v: number) => baselineY - (Math.max(0, v) / yMax) * plotH;
    const toX = (idx: number) =>
      rows.length <= 1
        ? TREND_PAD.left + plotW / 2
        : TREND_PAD.left + (idx / (rows.length - 1)) * plotW;

    const success: ChartPoint[] = rows.map((r, i) => ({ x: toX(i), y: toY(r.suc) }));
    const fail: ChartPoint[] = rows.map((r, i) => ({ x: toX(i), y: toY(r.fail) }));
    const running: ChartPoint[] = rows.map((r, i) => ({ x: toX(i), y: toY(r.run) }));
    return { success, fail, running };
  }, [rows, yMax, plotW, plotH, baselineY]);

  const legendItems: { key: TrendSeriesKey; label: string; color: string }[] = useMemo(
    () => [
      { key: 'success', label: isEn ? 'Success' : '成功', color: SERIES_META.success.color },
      { key: 'fail', label: isEn ? 'Failed' : '失败', color: SERIES_META.fail.color },
      { key: 'running', label: isEn ? 'Running' : '进行中', color: SERIES_META.running.color },
    ],
    [isEn],
  );

  // Order ensures fail spikes render cleanly above success area.
  const renderedKeys: TrendSeriesKey[] = useMemo(() => {
    const keys: TrendSeriesKey[] = ['success'];
    if (hasRun || activeSeries === 'running') keys.push('running');
    if (hasFail || activeSeries === 'fail') keys.push('fail');
    return keys;
  }, [hasFail, hasRun, activeSeries]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (rows.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    setHoveredIdx(pickNearestIndex(mouseX, rows.length, TREND_PAD.left, plotW));
  };

  const hoveredRow = hoveredIdx !== null ? rows[hoveredIdx] || null : null;
  const hoveredX =
    hoveredIdx !== null && seriesPoints.success[hoveredIdx]
      ? seriesPoints.success[hoveredIdx].x
      : 0;
  const tooltipOnLeft = hoveredX > TREND_PAD.left + plotW * 0.56;

  return (
    <div className="xj-trend-wrap">
      <div className="xj-trend-legend">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {legendItems.map((item) => {
            const active = activeSeries === item.key;
            const dimmed = activeSeries !== null && !active;
            return (
              <span
                key={item.key}
                className="xj-trend-legend-item"
                style={{
                  opacity: dimmed ? 0.45 : 1,
                  background: active ? 'var(--xj-bg-muted)' : 'transparent',
                }}
                onMouseEnter={() => setActiveSeries(item.key)}
                onMouseLeave={() => setActiveSeries(null)}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: item.color }} />
                <span>{item.label}</span>
              </span>
            );
          })}
        </div>
        <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--xj-text-tertiary)' }}>
          {isEn ? `Peak ${formatAxisCount(peakValue)}` : `峰值 ${formatAxisCount(peakValue)}`}
        </span>
      </div>

      <div
        ref={boxRef}
        className="xj-trend-svg-box"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <svg
          width={width}
          height={TREND_HEIGHT}
          viewBox={`0 0 ${width} ${TREND_HEIGHT}`}
          aria-label={isEn ? 'Daily Trigger Trend Area Chart' : '每日调度趋势面积折线图'}
        >
          <defs>
            {(['success', 'fail', 'running'] as const).map((key) => {
              const meta = SERIES_META[key];
              return (
                <linearGradient key={key} id={`${uid}-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={meta.color} stopOpacity={meta.topOpacity} />
                  <stop offset="100%" stopColor={meta.color} stopOpacity={meta.bottomOpacity} />
                </linearGradient>
              );
            })}
          </defs>

          {/* Horizontal gridlines & Y ticks */}
          {[
            { y: TREND_PAD.top, label: formatAxisCount(yMax), solid: false },
            { y: TREND_PAD.top + plotH / 2, label: formatAxisCount(yMax / 2), solid: false },
            { y: baselineY, label: '0', solid: true },
          ].map((tick) => (
            <g key={tick.y}>
              <line
                x1={TREND_PAD.left}
                x2={TREND_PAD.left + plotW}
                y1={tick.y}
                y2={tick.y}
                stroke={tick.solid ? 'var(--xj-border-strong)' : 'var(--xj-border-subtle)'}
                strokeDasharray={tick.solid ? undefined : '3 3'}
                strokeWidth={1}
                opacity={tick.solid ? 0.65 : 0.9}
              />
              <text
                x={TREND_PAD.left - 6}
                y={tick.y + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="var(--xj-text-tertiary)"
                className="tabular-nums"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Series areas & smooth lines */}
          {renderedKeys.map((key) => {
            const meta = SERIES_META[key];
            const pts = seriesPoints[key];
            const isDimmed = activeSeries !== null && activeSeries !== key;
            const isFocused = activeSeries === key;
            const areaD = buildAreaPath(pts, baselineY, singleSpan);
            const lineD = isSingle
              ? `M ${TREND_PAD.left},${pts[0].y} L ${TREND_PAD.left + plotW},${pts[0].y}`
              : buildMonotoneSplinePath(pts);

            return (
              <g
                key={key}
                className="xj-trend-series"
                style={{ opacity: isDimmed ? 0.22 : 1 }}
              >
                {areaD && <path d={areaD} fill={`url(#${uid}-${key})`} />}
                {lineD && (
                  <path
                    d={lineD}
                    fill="none"
                    stroke={meta.color}
                    strokeWidth={isFocused ? meta.strokeWidth + 0.6 : meta.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={isSingle ? '4 4' : undefined}
                  />
                )}
                {(isSingle || rows.length <= 10) &&
                  pts.map((pt, i) => (
                    <circle
                      key={rows[i]?.day || i}
                      cx={pt.x}
                      cy={pt.y}
                      r={isSingle ? 4 : 2.5}
                      fill={isSingle ? meta.color : 'var(--xj-bg-surface)'}
                      stroke={isSingle ? 'var(--xj-bg-surface)' : meta.color}
                      strokeWidth={isSingle ? 2 : 1.6}
                    />
                  ))}
              </g>
            );
          })}

          {/* Interactive crosshair & active dots */}
          {hoveredIdx !== null && hoveredRow && (
            <g pointerEvents="none">
              <line
                x1={hoveredX}
                x2={hoveredX}
                y1={TREND_PAD.top}
                y2={baselineY}
                stroke="var(--xj-border-strong)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              {renderedKeys.map((key) => {
                const pt = seriesPoints[key][hoveredIdx];
                if (!pt) return null;
                const color = SERIES_META[key].color;
                return (
                  <g key={key}>
                    <circle cx={pt.x} cy={pt.y} r={7} fill={color} opacity={0.18} />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={4}
                      fill={color}
                      stroke="var(--xj-bg-surface)"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}
            </g>
          )}
        </svg>

        {hoveredRow && (
          <div
            className="xj-trend-tooltip"
            style={
              tooltipOnLeft
                ? { right: Math.max(4, width - hoveredX + 10) }
                : { left: Math.max(TREND_PAD.left, hoveredX + 10) }
            }
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--xj-text-primary)',
                marginBottom: 4,
              }}
              className="tabular-nums"
            >
              <span>{hoveredRow.day}</span>
              <span style={{ color: 'var(--xj-text-tertiary)', fontWeight: 500 }}>
                {isEn ? `${hoveredRow.total}` : `${hoveredRow.total} 次`}
              </span>
            </div>
            {[
              { key: 'success' as const, label: isEn ? 'Success' : '成功', value: hoveredRow.suc, color: SERIES_META.success.color },
              { key: 'fail' as const, label: isEn ? 'Failed' : '失败', value: hoveredRow.fail, color: SERIES_META.fail.color },
              { key: 'running' as const, label: isEn ? 'Running' : '进行中', value: hoveredRow.run, color: SERIES_META.running.color },
            ].map((item) => (
              <div
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  fontSize: 11,
                  lineHeight: 1.55,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--xj-text-secondary)' }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: item.color }} />
                  {item.label}
                </span>
                <strong
                  className="tabular-nums"
                  style={{
                    color: item.key === 'fail' && item.value > 0 ? '#ef4444' : 'var(--xj-text-primary)',
                  }}
                >
                  {item.value}
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* X axis date ticks aligned with plot area */}
      <div
        className="tabular-nums"
        style={{
          display: 'flex',
          justifyContent: isSingle ? 'center' : 'space-between',
          paddingLeft: TREND_PAD.left,
          paddingRight: TREND_PAD.right,
          fontSize: 11,
          color: 'var(--xj-text-tertiary)',
          paddingTop: 2,
        }}
      >
        <span>{rows[0]?.shortDay}</span>
        {rows.length > 2 && <span>{rows[Math.floor(rows.length / 2)]?.shortDay}</span>}
        {rows.length >= 2 && <span>{rows[rows.length - 1]?.shortDay}</span>}
      </div>
    </div>
  );
};

interface DashboardChartsProps {
  overview: DashboardOverview | null;
  chart: ChartInfo | null;
  rangeKey: ChartRangeKey;
  onRangeChange: (key: ChartRangeKey) => void;
}

export const DashboardCharts: React.FC<DashboardChartsProps> = ({
  overview,
  chart,
  rangeKey,
  onRangeChange,
}) => {
  const { locale } = useWorkbench();
  const isEn = locale === 'en';
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const sucTotal = chart?.triggerCountSucTotal || 0;
  const failTotal = chart?.triggerCountFailTotal || 0;
  const runTotal = chart?.triggerCountRunningTotal || 0;
  const triggerSum = sucTotal + failTotal + runTotal;
  const successRate = sucTotal + failTotal > 0 ? Math.round((sucTotal / (sucTotal + failTotal)) * 1000) / 10 : 0;

  const donutItems = useMemo(
    () => [
      { key: 'success', label: isEn ? 'Success' : '成功', color: '#10b981', count: sucTotal },
      { key: 'fail', label: isEn ? 'Failed' : '失败', color: '#ef4444', count: failTotal },
      { key: 'running', label: isEn ? 'Running' : '进行中', color: '#1677ff', count: runTotal },
    ],
    [isEn, sucTotal, failTotal, runTotal],
  );

  const radius = 48;
  const strokeWidth = 16;
  const circumference = 2 * Math.PI * radius;

  const donutSegments = useMemo(() => {
    if (triggerSum <= 0) return [];
    let offset = 0;
    return donutItems
      .filter((i) => i.count > 0)
      .map((i) => {
        const length = (i.count / triggerSum) * circumference;
        const seg = { ...i, length, offset };
        offset += length;
        return seg;
      });
  }, [donutItems, triggerSum, circumference]);

  const hoveredItem = hoveredKey ? donutItems.find((i) => i.key === hoveredKey) || null : null;

  const dailyRows = useMemo<DailyTrendRow[]>(() => {
    const days = chart?.triggerDayList || [];
    const sucList = chart?.triggerDayCountSucList || [];
    const failList = chart?.triggerDayCountFailList || [];
    const runList = chart?.triggerDayCountRunningList || [];
    return days.map((day, idx) => {
      const suc = sucList[idx] || 0;
      const fail = failList[idx] || 0;
      const run = runList[idx] || 0;
      return { day, shortDay: day.slice(5), suc, fail, run, total: suc + fail + run };
    });
  }, [chart]);

  const execTotal = overview?.executorTotal || 0;
  const execOnline = overview?.onlineExecutorCount || 0;
  const execOffline = overview?.offlineExecutorCount || 0;
  const execOnlinePct = execTotal > 0 ? Math.round((execOnline / execTotal) * 100) : 0;

  const jobTotal = overview?.jobTotal || 0;
  const jobRunning = overview?.jobRunningCount || 0;
  const jobStopped = overview?.jobStoppedCount || 0;

  return (
    <Row gutter={[16, 16]}>
      {/* Card 1: Execution Result Donut */}
      <Col xs={24} lg={8}>
        <Card
          bordered
          size="small"
          style={{ height: '100%' }}
          title={isEn ? 'Trigger Outcomes' : '调度结果分布'}
          extra={
            <Typography.Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
              {isEn ? `${triggerSum} runs` : `共 ${triggerSum} 次`}
            </Typography.Text>
          }
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, minHeight: 162 }}>
            <div style={{ position: 'relative', width: 132, height: 132, flexShrink: 0 }}>
              <svg width="132" height="132" viewBox="0 0 132 132" aria-label="Trigger Outcomes Donut">
                <circle cx="66" cy="66" r={radius} fill="none" stroke="var(--xj-bg-muted)" strokeWidth={strokeWidth} />
                {donutSegments.map((seg) => {
                  const isHovered = hoveredKey === seg.key;
                  const dimmed = hoveredKey !== null && !isHovered;
                  return (
                    <circle
                      key={seg.key}
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={`${seg.length} ${circumference}`}
                      strokeDashoffset={-seg.offset}
                      transform="rotate(-90 66 66)"
                      className="xj-donut-seg"
                      style={{ opacity: dimmed ? 0.35 : 1 }}
                      onMouseEnter={() => setHoveredKey(seg.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    />
                  );
                })}
              </svg>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  textAlign: 'center',
                }}
              >
                <span className="tabular-nums" style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.1, color: 'var(--xj-text-primary)' }}>
                  <AnimatedNumber
                    value={hoveredItem ? hoveredItem.count : successRate}
                    decimals={hoveredItem ? 0 : (Number.isInteger(successRate) ? 0 : 1)}
                    suffix={hoveredItem ? '' : '%'}
                    duration={460}
                    bounceOnChange={false}
                  />
                </span>
                <span style={{ fontSize: 11, color: 'var(--xj-text-tertiary)', marginTop: 2 }}>
                  {hoveredItem ? hoveredItem.label : (isEn ? 'Success Rate' : '成功率')}
                </span>
              </div>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              {donutItems.map((item) => {
                const pct = triggerSum > 0 ? Math.round((item.count / triggerSum) * 100) : 0;
                const active = hoveredKey === item.key;
                return (
                  <div
                    key={item.key}
                    onMouseEnter={() => setHoveredKey(item.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '4px 6px',
                      marginInline: -6,
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: active ? 'var(--xj-bg-muted)' : 'transparent',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: item.color }} />
                      <Typography.Text style={{ fontSize: 12, color: 'var(--xj-text-secondary)' }}>
                        {item.label}
                      </Typography.Text>
                    </span>
                    <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--xj-text-primary)' }}>
                      <strong>{item.count}</strong>{' '}
                      <span style={{ color: 'var(--xj-text-tertiary)', fontSize: 11 }}>{pct}%</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      </Col>

      {/* Card 2: Daily Trigger Trend */}
      <Col xs={24} lg={8}>
        <Card
          bordered
          size="small"
          style={{ height: '100%' }}
          title={isEn ? 'Daily Trend' : '每日调度趋势'}
          extra={
            <Segmented<ChartRangeKey>
              size="small"
              value={rangeKey}
              onChange={onRangeChange}
              options={[
                { value: 'today', label: isEn ? '1d' : '今日' },
                { value: '7d', label: isEn ? '7d' : '近7天' },
                { value: '30d', label: isEn ? '30d' : '近30天' },
              ]}
            />
          }
        >
          {dailyRows.length === 0 ? (
            <div style={{ minHeight: 162, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--xj-text-tertiary)' }}>
              {isEn ? 'No trigger data in selected range' : '当前时间范围内暂无调度数据'}
            </div>
          ) : (
            <DailyTrendAreaChart rows={dailyRows} isEn={isEn} />
          )}
        </Card>
      </Col>

      {/* Card 3: Executor Health & Job Mix */}
      <Col xs={24} lg={8}>
        <Card
          bordered
          size="small"
          style={{ height: '100%' }}
          title={isEn ? 'Executor & Job Health' : '执行器健康与任务构成'}
          extra={
            execOffline > 0 ? (
              <Tag color="warning" icon={<WarningOutlined />} style={{ margin: 0, fontSize: 11 }}>
                {isEn ? `${execOffline} offline` : `离线 ${execOffline}`}
              </Tag>
            ) : (
              <Tag color="success" icon={<CheckCircleOutlined />} style={{ margin: 0, fontSize: 11 }}>
                {isEn ? 'Healthy' : '全部在线'}
              </Tag>
            )
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 162 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <Typography.Text style={{ fontSize: 12, color: 'var(--xj-text-secondary)' }}>
                  {isEn ? 'Executor Online Ratio' : '执行器在线率'}
                </Typography.Text>
                <Typography.Text strong className="tabular-nums" style={{ fontSize: 13, color: 'var(--xj-primary)' }}>
                  <AnimatedNumber value={execOnlinePct} suffix="%" duration={540} />
                </Typography.Text>
              </div>
              <div style={{ width: '100%', height: 10, borderRadius: 999, background: 'var(--xj-bg-muted)', overflow: 'hidden' }}>
                <div
                  className="xj-bar-fill"
                  style={{
                    width: `${execOnlinePct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: 'linear-gradient(90deg, #1677ff 0%, #0ea5e9 100%)',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 14 }}>
                {[
                  { label: isEn ? 'Executors' : '执行器总数', value: execTotal },
                  { label: isEn ? 'Nodes' : '在线节点', value: overview?.totalOnlineNodes || 0 },
                  { label: isEn ? 'Offline' : '无节点组', value: execOffline },
                ].map((m) => (
                  <div
                    key={m.label}
                    style={{
                      background: 'var(--xj-bg-subcard)',
                      border: '1px solid var(--xj-border-subtle)',
                      borderRadius: 8,
                      padding: '6px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 600, color: 'var(--xj-text-primary)' }}>
                      <AnimatedNumber value={m.value} duration={560} />
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--xj-text-tertiary)' }}>{m.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <Divider style={{ margin: '10px 0 8px' }} />

            <div>
              <div style={{ display: 'flex', width: '100%', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--xj-bg-muted)', marginBottom: 8 }}>
                {jobTotal > 0 && (
                  <>
                    <div className="xj-bar-fill" style={{ width: `${(jobRunning / jobTotal) * 100}%`, background: '#10b981' }} />
                    <div className="xj-bar-fill" style={{ width: `${(jobStopped / jobTotal) * 100}%`, background: '#94a3b8' }} />
                  </>
                )}
              </div>
              <Space size={14} style={{ fontSize: 12 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981' }} />
                  <span style={{ color: 'var(--xj-text-secondary)' }}>{isEn ? 'Running' : '运行中'}</span>
                  <strong className="tabular-nums">{jobRunning}</strong>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#94a3b8' }} />
                  <span style={{ color: 'var(--xj-text-secondary)' }}>{isEn ? 'Stopped' : '已停止'}</span>
                  <strong className="tabular-nums">{jobStopped}</strong>
                </span>
              </Space>
            </div>
          </div>
        </Card>
      </Col>
    </Row>
  );
};

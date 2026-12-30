import React, { useMemo, useState } from 'react';
import { Card, Col, Divider, Row, Segmented, Space, Tag, Tooltip, Typography } from 'antd';
import { CheckCircleOutlined, WarningOutlined } from '@ant-design/icons';
import { useWorkbench } from '../context/WorkbenchContext';
import type { ChartInfo, DashboardOverview } from '../types/xxljob';
import { AnimatedNumber } from './AnimatedNumber';

export type ChartRangeKey = 'today' | '7d' | '30d';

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

  const dailyBars = useMemo(() => {
    const days = chart?.triggerDayList || [];
    const sucList = chart?.triggerDayCountSucList || [];
    const failList = chart?.triggerDayCountFailList || [];
    const runList = chart?.triggerDayCountRunningList || [];
    const rows = days.map((day, idx) => {
      const suc = sucList[idx] || 0;
      const fail = failList[idx] || 0;
      const run = runList[idx] || 0;
      return { day, shortDay: day.slice(5), suc, fail, run, total: suc + fail + run };
    });
    const maxTotal = Math.max(1, ...rows.map((r) => r.total));
    return { rows, maxTotal };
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
          {dailyBars.rows.length === 0 ? (
            <div style={{ minHeight: 162, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--xj-text-tertiary)' }}>
              {isEn ? 'No trigger data in selected range' : '当前时间范围内暂无调度数据'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 162 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: dailyBars.rows.length > 14 ? 3 : 8, height: 132, paddingTop: 12 }}>
                {dailyBars.rows.map((bar) => {
                  const totalH = Math.max(bar.total > 0 ? 6 : 2, Math.round((bar.total / dailyBars.maxTotal) * 108));
                  const failPct = bar.total > 0 ? (bar.fail / bar.total) * 100 : 0;
                  const runPct = bar.total > 0 ? (bar.run / bar.total) * 100 : 0;
                  const sucPct = Math.max(0, 100 - failPct - runPct);
                  return (
                    <Tooltip
                      key={bar.day}
                      title={`${bar.day} · ${isEn ? 'Suc' : '成功'} ${bar.suc} / ${isEn ? 'Fail' : '失败'} ${bar.fail} / ${isEn ? 'Run' : '进行中'} ${bar.run}`}
                    >
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
                        <div
                          style={{
                            width: '100%',
                            maxWidth: 28,
                            height: totalH,
                            borderRadius: 4,
                            overflow: 'hidden',
                            background: 'var(--xj-bg-muted)',
                            display: 'flex',
                            flexDirection: 'column-reverse',
                          }}
                        >
                          {bar.suc > 0 && <div style={{ height: `${sucPct}%`, background: '#10b981' }} />}
                          {bar.run > 0 && <div style={{ height: `${runPct}%`, background: '#1677ff' }} />}
                          {bar.fail > 0 && <div style={{ height: `${failPct}%`, background: '#ef4444' }} />}
                        </div>
                      </div>
                    </Tooltip>
                  );
                })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--xj-text-tertiary)', paddingTop: 6 }}>
                <span className="tabular-nums">{dailyBars.rows[0]?.shortDay}</span>
                {dailyBars.rows.length > 2 && (
                  <span className="tabular-nums">{dailyBars.rows[Math.floor(dailyBars.rows.length / 2)]?.shortDay}</span>
                )}
                <span className="tabular-nums">{dailyBars.rows[dailyBars.rows.length - 1]?.shortDay}</span>
              </div>
            </div>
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

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Flex,
  Input,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ClusterOutlined,
  ExclamationCircleOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  ReloadOutlined,
  ScheduleOutlined,
  StopOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { DashboardCharts, type ChartRangeKey } from '../components/DashboardCharts';
import { JobFormDrawer } from '../components/JobFormDrawer';
import { KpiCard } from '../components/KpiCard';
import { LiveLogDrawer } from '../components/LiveLogDrawer';
import { ExecCodeTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { useWorkbench } from '../context/WorkbenchContext';
import type { ChartInfo, DashboardOverview, JobLog, PageResult } from '../types/xxljob';
import {
  DASHBOARD_CACHE_KEY,
  isValidCacheEntry,
  mergeOverviewWithCache,
  readDashboardMemCache,
  writeDashboardMemCache,
  type DashboardCacheEntry,
} from '../utils/dashboardCache';
import { formatAddressType } from '../utils/xxljobEnums';

function rangeToBounds(key: ChartRangeKey): { startDate: string; endDate: string } {
  const now = dayjs();
  const endDate = `${now.format('YYYY-MM-DD')} 23:59:59`;
  if (key === 'today') return { startDate: `${now.format('YYYY-MM-DD')} 00:00:00`, endDate };
  if (key === '30d') return { startDate: `${now.subtract(29, 'day').format('YYYY-MM-DD')} 00:00:00`, endDate };
  return { startDate: `${now.subtract(6, 'day').format('YYYY-MM-DD')} 00:00:00`, endDate };
}

function recentLogWindow(hoursBack: number): string {
  const now = dayjs();
  const start = now.subtract(hoursBack, 'hour').format('YYYY-MM-DD HH:mm:ss');
  const end = now.add(5, 'minute').format('YYYY-MM-DD HH:mm:ss');
  return `${start} - ${end}`;
}

export const DashboardPage: React.FC = () => {
  const {
    connectionId,
    locale,
    status,
    statusError,
    refreshTick,
    executorMap,
    setPendingJobFilter,
    setPendingLogFilter,
    isPinned,
    togglePin,
    triggerRefresh,
    remember,
    recall,
  } = useWorkbench();
  const isEn = locale === 'en';
  const navigate = useNavigate();

  const initialCache = readDashboardMemCache(connectionId);
  const [rangeKey, setRangeKey] = useState<ChartRangeKey>(initialCache?.rangeKey || '7d');
  const [overview, setOverview] = useState<DashboardOverview | null>(initialCache?.overview || null);
  const [chart, setChart] = useState<ChartInfo | null>(
    initialCache?.chartsByRange?.[initialCache.rangeKey] || initialCache?.overview?.chart || null,
  );
  const [updatedAt, setUpdatedAt] = useState<number | null>(initialCache?.updatedAt || null);
  const [fromCache, setFromCache] = useState<boolean>(Boolean(initialCache));
  const [refreshing, setRefreshing] = useState(false);
  const [failedLogsLoading, setFailedLogsLoading] = useState(false);
  const [runningLogsLoading, setRunningLogsLoading] = useState(false);
  const [failedLogsError, setFailedLogsError] = useState('');
  const [runningLogsError, setRunningLogsError] = useState('');
  const [error, setError] = useState('');
  const [createJobOpen, setCreateJobOpen] = useState(false);
  const [activeLog, setActiveLog] = useState<JobLog | null>(null);
  const [execFilterStatus, setExecFilterStatus] = useState<'all' | 'online' | 'offline'>('all');
  const [execKeyword, setExecKeyword] = useState('');

  const rangeKeyRef = useRef<ChartRangeKey>(rangeKey);
  const overviewRef = useRef<DashboardOverview | null>(overview);
  const chartsByRangeRef = useRef<Partial<Record<ChartRangeKey, ChartInfo>>>(
    initialCache?.chartsByRange ? { ...initialCache.chartsByRange } : {},
  );
  const requestSeqRef = useRef(0);
  const failedSeqRef = useRef(0);
  const runningSeqRef = useRef(0);
  const chartSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    rangeKeyRef.current = rangeKey;
  }, [rangeKey]);

  useEffect(() => {
    overviewRef.current = overview;
  }, [overview]);

  const persistCache = useCallback(
    (nextOverview: DashboardOverview, nextRange: ChartRangeKey, nextChart: ChartInfo | null, ts: number) => {
      if (!connectionId) return;
      const trimmedOverview: DashboardOverview = {
        ...nextOverview,
        runningLogs: (nextOverview.runningLogs || []).slice(0, 10),
        failedLogs: (nextOverview.failedLogs || []).slice(0, 10),
      };
      if (nextChart) {
        chartsByRangeRef.current = {
          ...chartsByRangeRef.current,
          [nextRange]: nextChart,
        };
      }
      const entry: DashboardCacheEntry = {
        overview: trimmedOverview,
        chartsByRange: { ...chartsByRangeRef.current },
        rangeKey: nextRange,
        updatedAt: ts,
      };
      writeDashboardMemCache(connectionId, entry);
      void remember(DASHBOARD_CACHE_KEY, entry);
    },
    [connectionId, remember],
  );

  // Hydrate cache immediately on connection change (memory first, then persistent host storage).
  useEffect(() => {
    if (!connectionId) return;
    let cancelled = false;

    const mem = readDashboardMemCache(connectionId);
    if (mem) {
      chartsByRangeRef.current = { ...mem.chartsByRange };
      rangeKeyRef.current = mem.rangeKey;
      overviewRef.current = mem.overview;
      setRangeKey(mem.rangeKey);
      setOverview(mem.overview);
      setChart(mem.chartsByRange[mem.rangeKey] || mem.overview.chart || null);
      setUpdatedAt(mem.updatedAt);
      setFromCache(true);
      setError('');
      setFailedLogsError('');
      setRunningLogsError('');
      return;
    }

    chartsByRangeRef.current = {};
    overviewRef.current = null;
    setOverview(null);
    setChart(null);
    setUpdatedAt(null);
    setFromCache(false);
    setError('');
    setFailedLogsError('');
    setRunningLogsError('');

    void recall<DashboardCacheEntry>(DASHBOARD_CACHE_KEY).then((saved) => {
      if (cancelled || !mountedRef.current || !isValidCacheEntry(saved)) return;
      if (overviewRef.current) return;
      const nextRange: ChartRangeKey = saved.rangeKey === 'today' || saved.rangeKey === '30d' ? saved.rangeKey : '7d';
      const savedCharts = saved.chartsByRange ? { ...saved.chartsByRange } : {};
      if (!savedCharts[nextRange] && saved.overview.chart) {
        savedCharts[nextRange] = saved.overview.chart;
      }
      chartsByRangeRef.current = savedCharts;
      rangeKeyRef.current = nextRange;
      overviewRef.current = saved.overview;
      writeDashboardMemCache(connectionId, {
        overview: saved.overview,
        chartsByRange: savedCharts,
        rangeKey: nextRange,
        updatedAt: saved.updatedAt,
      });
      setRangeKey(nextRange);
      setOverview(saved.overview);
      setChart(savedCharts[nextRange] || saved.overview.chart || null);
      setUpdatedAt(saved.updatedAt);
      setFromCache(true);
    });

    return () => {
      cancelled = true;
    };
  }, [connectionId, recall]);

  // Independent fast log queries with tight indexed windows so slow log scans never block KPIs/charts.
  const loadFailedLogs = useCallback(async () => {
    if (!connectionId) return;
    const seq = ++failedSeqRef.current;
    setFailedLogsLoading(true);
    setFailedLogsError('');
    try {
      const res = await invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
        connectionId,
        jobGroup: 0,
        jobId: 0,
        logStatus: 2,
        filterTime: recentLogWindow(6),
        start: 0,
        length: 10,
      });
      if (!mountedRef.current || seq !== failedSeqRef.current) return;
      const items = res.items || [];
      setFailedLogsError('');
      if (overviewRef.current) {
        const nextOv: DashboardOverview = { ...overviewRef.current, failedLogs: items };
        overviewRef.current = nextOv;
        setOverview(nextOv);
        persistCache(nextOv, rangeKeyRef.current, chartsByRangeRef.current[rangeKeyRef.current] || nextOv.chart, Date.now());
      }
    } catch (err) {
      if (!mountedRef.current || seq !== failedSeqRef.current) return;
      setFailedLogsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current && seq === failedSeqRef.current) {
        setFailedLogsLoading(false);
      }
    }
  }, [connectionId, persistCache]);

  const loadRunningLogs = useCallback(async () => {
    if (!connectionId) return;
    const seq = ++runningSeqRef.current;
    setRunningLogsLoading(true);
    setRunningLogsError('');
    try {
      const res = await invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
        connectionId,
        jobGroup: 0,
        jobId: 0,
        logStatus: 3,
        filterTime: recentLogWindow(1),
        start: 0,
        length: 10,
      });
      if (!mountedRef.current || seq !== runningSeqRef.current) return;
      const items = res.items || [];
      setRunningLogsError('');
      if (overviewRef.current) {
        const nextOv: DashboardOverview = { ...overviewRef.current, runningLogs: items };
        overviewRef.current = nextOv;
        setOverview(nextOv);
        persistCache(nextOv, rangeKeyRef.current, chartsByRangeRef.current[rangeKeyRef.current] || nextOv.chart, Date.now());
      }
    } catch (err) {
      if (!mountedRef.current || seq !== runningSeqRef.current) return;
      setRunningLogsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current && seq === runningSeqRef.current) {
        setRunningLogsLoading(false);
      }
    }
  }, [connectionId, persistCache]);

  const loadOverview = useCallback(async () => {
    if (!connectionId) return;
    const seq = ++requestSeqRef.current;
    const currentRange = rangeKeyRef.current;
    setRefreshing(true);
    setError('');
    try {
      const bounds = rangeToBounds(currentRange);
      const data = await invokeRPC<DashboardOverview>('xxljob/dashboard/overview', {
        connectionId,
        skipLogs: true,
        ...bounds,
      });
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      const prev = overviewRef.current;
      const mergedBase = mergeOverviewWithCache(prev, data);
      const merged: DashboardOverview = {
        ...mergedBase,
        failedLogs: prev?.failedLogs || [],
        runningLogs: prev?.runningLogs || [],
      };
      const ts = Date.now();
      overviewRef.current = merged;
      setOverview(merged);
      setChart(merged.chart);
      setUpdatedAt(ts);
      setFromCache(Boolean(data.partialErrors?.length));
      persistCache(merged, currentRange, merged.chart, ts);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : String(err));
      if (overviewRef.current) {
        setFromCache(true);
      }
    } finally {
      if (mountedRef.current && seq === requestSeqRef.current) {
        setRefreshing(false);
      }
    }
  }, [connectionId, persistCache]);

  const refreshAll = useCallback(() => {
    void loadOverview();
    void loadFailedLogs();
    void loadRunningLogs();
  }, [loadOverview, loadFailedLogs, loadRunningLogs]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll, refreshTick]);

  const handleRangeChange = async (next: ChartRangeKey) => {
    setRangeKey(next);
    rangeKeyRef.current = next;

    const cachedChart = chartsByRangeRef.current[next];
    if (cachedChart) {
      setChart(cachedChart);
    }

    if (!connectionId) return;
    const seq = ++chartSeqRef.current;
    setRefreshing(true);
    try {
      const bounds = rangeToBounds(next);
      const nextChart = await invokeRPC<ChartInfo>('xxljob/dashboard/chart', {
        connectionId,
        ...bounds,
      });
      if (!mountedRef.current || seq !== chartSeqRef.current) return;
      setChart(nextChart);
      const currentOverview = overviewRef.current;
      if (currentOverview) {
        const ts = Date.now();
        persistCache(currentOverview, next, nextChart, ts);
        setUpdatedAt(ts);
      }
    } catch (err) {
      if (!mountedRef.current || seq !== chartSeqRef.current) return;
      if (cachedChart) {
        message.warning(
          isEn
            ? `Failed to refresh chart, showing cached data: ${err instanceof Error ? err.message : String(err)}`
            : `趋势图刷新失败，已展示缓存数据：${err instanceof Error ? err.message : String(err)}`,
        );
      } else {
        message.error(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (mountedRef.current && seq === chartSeqRef.current) {
        setRefreshing(false);
      }
    }
  };

  const handleKill = async (logId: number) => {
    try {
      await invokeRPC('xxljob/logs/kill', { connectionId, id: logId });
      message.success(isEn ? 'Kill signal sent' : '已发送终止指令');
      void loadRunningLogs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const totalRuns = (chart?.triggerCountSucTotal || 0) + (chart?.triggerCountFailTotal || 0) + (chart?.triggerCountRunningTotal || 0);
  const finishedRuns = (chart?.triggerCountSucTotal || 0) + (chart?.triggerCountFailTotal || 0);
  const successRate = finishedRuns > 0 ? Math.round(((chart?.triggerCountSucTotal || 0) / finishedRuns) * 1000) / 10 : 0;
  const updatedTimeLabel = updatedAt ? dayjs(updatedAt).format('HH:mm:ss') : '';
  const isDegraded = fromCache || Boolean(failedLogsError) || Boolean(runningLogsError);

  return (
    <Space direction="vertical" size={18} style={{ width: '100%' }}>
      {/* Greeting / Cluster Banner */}
      <div className="xj-greeting-banner">
        <Flex justify="space-between" align="flex-end" wrap gap={16}>
          <div>
            <h1 className="xj-hero-title">
              {isEn ? 'XXL-JOB Scheduler Overview' : 'XXL-JOB 调度运行报表'}
            </h1>
            <Space size={10} wrap style={{ marginTop: 6, fontSize: 12, color: 'var(--xj-text-secondary)' }}>
              <span className="mono-text">{status?.baseUrl || '-'}</span>
              {status?.username && <Tag style={{ margin: 0 }}>{`@${status.username}`}</Tag>}
              <Tag color="blue" style={{ margin: 0 }}>
                {status?.loginPath || '2.4.0 compatible'}
              </Tag>
            </Space>
          </div>

          <Flex vertical align="flex-end" gap={8}>
            {(refreshing || updatedTimeLabel) && (
              <Tooltip title={isEn ? 'Click to refresh now' : '点击立即同步最新数据'}>
                <button
                  type="button"
                  onClick={refreshAll}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    lineHeight: 1.2,
                    color: 'var(--xj-text-tertiary)',
                  }}
                  className="tabular-nums"
                >
                  {refreshing ? (
                    <>
                      <SyncOutlined spin style={{ fontSize: 10 }} />
                      <span>{isEn ? 'Syncing...' : '同步中...'}</span>
                    </>
                  ) : (
                    <span>
                      {isDegraded
                        ? (isEn ? `Cached ${updatedTimeLabel}` : `缓存于 ${updatedTimeLabel}`)
                        : (isEn ? `Updated ${updatedTimeLabel}` : `更新于 ${updatedTimeLabel}`)}
                    </span>
                  )}
                </button>
              </Tooltip>
            )}
            <Space size={8} wrap>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateJobOpen(true)}>
                {isEn ? 'New Job' : '新建任务'}
              </Button>
              <Button
                icon={<FileTextOutlined />}
                onClick={() => {
                  setPendingLogFilter({ logStatus: 2 });
                  navigate('/logs');
                }}
              >
                {isEn ? 'Failed Logs' : '查看失败日志'}
              </Button>
            </Space>
          </Flex>
        </Flex>
      </div>

      {statusError && <Alert type="error" showIcon message={statusError} />}
      {error && (
        <Alert
          type={overview ? 'warning' : 'error'}
          showIcon
          closable
          onClose={() => setError('')}
          message={
            overview
              ? (isEn ? 'Background refresh failed; showing cached data' : '后台刷新失败，当前展示本地缓存数据')
              : (isEn ? 'Failed to load dashboard' : '运行报表加载失败')
          }
          description={error}
        />
      )}
      {overview?.partialErrors && overview.partialErrors.length > 0 && (
        <Alert
          type="warning"
          showIcon
          closable
          message={
            isEn
              ? 'Some dashboard panels returned warnings (cached data preserved where available)'
              : '部分指标拉取出现警告（已有缓存的区块已保留展示）'
          }
          description={overview.partialErrors.join(' · ')}
        />
      )}

      {/* 4 KPI Cards */}
      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}>
          <KpiCard
            label={isEn ? 'Total Jobs' : '任务数量'}
            value={overview?.jobTotal || 0}
            hint={isEn ? `Running ${overview?.jobRunningCount || 0} · Stopped ${overview?.jobStoppedCount || 0}` : `运行中 ${overview?.jobRunningCount || 0} · 已停止 ${overview?.jobStoppedCount || 0}`}
            icon={<ScheduleOutlined />}
            accent="#1677ff"
            onClick={() => {
              setPendingJobFilter({});
              navigate('/jobs');
            }}
          />
        </Col>
        <Col xs={12} lg={6}>
          <KpiCard
            label={isEn ? 'Triggers in Range' : '调度次数'}
            value={totalRuns}
            hint={isEn ? `Success ${chart?.triggerCountSucTotal || 0} · Fail ${chart?.triggerCountFailTotal || 0}` : `成功 ${chart?.triggerCountSucTotal || 0} · 失败 ${chart?.triggerCountFailTotal || 0}`}
            icon={<ThunderboltOutlined />}
            accent="#0ea5e9"
            onClick={() => {
              setPendingLogFilter({ logStatus: 0 });
              navigate('/logs');
            }}
          />
        </Col>
        <Col xs={12} lg={6}>
          <KpiCard
            label={isEn ? 'Executors' : '执行器数量'}
            value={overview?.executorTotal || 0}
            hint={isEn ? `Online nodes: ${overview?.totalOnlineNodes || 0}` : `在线注册节点：${overview?.totalOnlineNodes || 0} 台`}
            icon={<ClusterOutlined />}
            accent="#8b5cf6"
            onClick={() => navigate('/executors')}
          />
        </Col>
        <Col xs={12} lg={6}>
          <KpiCard
            label={isEn ? 'Success Rate' : '调度成功率'}
            value={successRate}
            decimals={Number.isInteger(successRate) ? 0 : 1}
            suffix="%"
            hint={isEn ? `Finished: ${finishedRuns} executions` : `已完成统计：${finishedRuns} 次`}
            icon={<CheckCircleOutlined />}
            accent={successRate >= 98 || finishedRuns === 0 ? '#10b981' : '#f59e0b'}
          />
        </Col>
      </Row>

      {/* 3 Charts */}
      <DashboardCharts
        overview={overview}
        chart={chart}
        rangeKey={rangeKey}
        onRangeChange={(k) => void handleRangeChange(k)}
      />

      {/* Executor Compact Multi-Column Grid (Kuboard-style) */}
      <Card
        bordered
        size="small"
        title={
          <Space size={8}>
            <span>{isEn ? 'Executor Groups' : '执行器状态总览'}</span>
            {overview && (
              <Typography.Text type="secondary" className="tabular-nums" style={{ fontSize: 12, fontWeight: 400 }}>
                {isEn
                  ? `${overview.onlineExecutorCount}/${overview.executorTotal} online`
                  : `在线 ${overview.onlineExecutorCount} / 共 ${overview.executorTotal}`}
              </Typography.Text>
            )}
          </Space>
        }
        extra={
          <Space size={8} wrap>
            <Input
              allowClear
              size="small"
              style={{ width: 156 }}
              placeholder={isEn ? 'Filter name / AppName' : '过滤名称 / AppName'}
              value={execKeyword}
              onChange={(e) => setExecKeyword(e.target.value)}
            />
            <Segmented<'all' | 'online' | 'offline'>
              size="small"
              value={execFilterStatus}
              onChange={setExecFilterStatus}
              options={[
                { value: 'all', label: isEn ? 'All' : '全部' },
                { value: 'online', label: isEn ? 'Online' : '在线' },
                { value: 'offline', label: isEn ? 'Offline' : '离线' },
              ]}
            />
            <Button type="link" size="small" style={{ paddingInline: 4 }} onClick={() => navigate('/executors')}>
              {isEn ? 'Manage' : '管理全部'}
            </Button>
          </Space>
        }
      >
        {(() => {
          const allExecs = overview?.executors || [];
          const q = execKeyword.trim().toLowerCase();
          const filtered = allExecs
            .filter((g) => {
              if (execFilterStatus === 'online' && g.onlineCount <= 0) return false;
              if (execFilterStatus === 'offline' && g.onlineCount > 0) return false;
              if (!q) return true;
              return g.title.toLowerCase().includes(q) || g.appname.toLowerCase().includes(q);
            })
            .slice()
            .sort((a, b) => {
              const aOn = a.onlineCount > 0 ? 1 : 0;
              const bOn = b.onlineCount > 0 ? 1 : 0;
              if (aOn !== bOn) return bOn - aOn;
              return a.title.localeCompare(b.title, 'zh-CN');
            });

          if (filtered.length === 0) {
            return (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {allExecs.length === 0
                  ? (isEn ? 'No executors registered yet.' : '暂无执行器数据')
                  : (isEn ? 'No matching executors.' : '没有符合筛选条件的执行器')}
              </Typography.Text>
            );
          }

          return (
            <div className="xj-executor-grid">
              {filtered.map((g) => {
                const online = g.onlineCount > 0;
                const execPinned = isPinned('executor', String(g.id));
                const nodes = g.registryList || [];
                const previewNodes = nodes.slice(0, 8);
                const extraCount = nodes.length - previewNodes.length;
                const openExecutorJobs = () => {
                  setPendingJobFilter({ jobGroup: g.id });
                  navigate('/jobs');
                };
                const tooltipContent = (
                  <div style={{ fontSize: 12, lineHeight: 1.5, maxWidth: 320 }}>
                    <div style={{ fontWeight: 600 }}>{`${g.title} (#${g.id})`}</div>
                    <div className="mono-text" style={{ opacity: 0.85, marginBottom: 4 }}>{g.appname}</div>
                    <div>{`${isEn ? 'Mode' : '注册方式'}：${formatAddressType(g.addressType, locale)}`}</div>
                    <div>
                      {online ? (
                        <div className="mono-text" style={{ marginTop: 4 }}>
                          {previewNodes.map((addr) => (
                            <div key={addr}>{`• ${addr}`}</div>
                          ))}
                          {extraCount > 0 && <div>{`+${extraCount} more`}</div>}
                        </div>
                      ) : (
                        <span style={{ opacity: 0.8 }}>{isEn ? 'No online nodes registered' : '当前无在线注册节点'}</span>
                      )}
                    </div>
                  </div>
                );

                return (
                  <Tooltip key={g.id} title={tooltipContent} mouseEnterDelay={0.25}>
                    <div
                      role="button"
                      tabIndex={0}
                      className={`xj-exec-tile ${online ? 'xj-exec-tile--online' : 'xj-exec-tile--offline'}${execPinned ? ' xj-exec-tile--pinned' : ''}`}
                      onClick={openExecutorJobs}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openExecutorJobs();
                        }
                      }}
                    >
                      <ClusterOutlined className="xj-exec-tile-icon" />
                      <Tooltip
                        title={
                          execPinned
                            ? (isEn ? 'Unpin from sidebar' : '取消侧栏置顶')
                            : (isEn ? 'Pin to sidebar' : '置顶到侧栏')
                        }
                      >
                        <button
                          type="button"
                          className={`xj-exec-tile-pin${execPinned ? ' xj-exec-tile-pin--active' : ''}`}
                          aria-label={execPinned ? `Unpin ${g.title}` : `Pin ${g.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const nowPinned = togglePin({
                              kind: 'executor',
                              key: String(g.id),
                              label: g.title || g.appname || `#${g.id}`,
                              subtitle: g.appname,
                            });
                            message.success(
                              nowPinned
                                ? (isEn ? `Pinned "${g.title}" to sidebar` : `已置顶执行器「${g.title}」`)
                                : (isEn ? `Unpinned "${g.title}"` : `已取消置顶「${g.title}」`),
                            );
                          }}
                        >
                          {execPinned ? <PushpinFilled /> : <PushpinOutlined />}
                        </button>
                      </Tooltip>
                      <div className="xj-exec-tile-title">{g.title}</div>
                      <div className="xj-exec-tile-metrics tabular-nums">
                        <span>
                          {`${isEn ? 'Nodes' : '在线'}: `}
                          <span className={online ? 'xj-exec-tile-count--online' : 'xj-exec-tile-count--offline'}>
                            {g.onlineCount}
                          </span>
                        </span>
                        <span style={{ color: 'var(--xj-text-tertiary)' }}>
                          {formatAddressType(g.addressType, locale)}
                        </span>
                      </div>
                      <div className="xj-exec-tile-appname mono-text">{g.appname}</div>
                    </div>
                  </Tooltip>
                );
              })}
            </div>
          );
        })()}
      </Card>

      {/* Recent Failed & Running Logs (decoupled async loading with narrow indexed windows) */}
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card
            bordered
            size="small"
            title={
              <Space size={6}>
                <span>{isEn ? 'Recent Failed Logs' : '近期失败日志'}</span>
                <Typography.Text type="secondary" style={{ fontSize: 11, fontWeight: 400 }}>
                  {isEn ? '(last 6h)' : '（近 6h）'}
                </Typography.Text>
              </Space>
            }
            extra={
              <Space size={4}>
                {failedLogsError && (
                  <Tooltip title={failedLogsError}>
                    <ExclamationCircleOutlined style={{ color: '#f59e0b', fontSize: 12 }} />
                  </Tooltip>
                )}
                <Tooltip title={isEn ? 'Retry' : '刷新失败日志'}>
                  <Button
                    type="text"
                    size="small"
                    icon={<ReloadOutlined spin={failedLogsLoading} />}
                    onClick={() => void loadFailedLogs()}
                  />
                </Tooltip>
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    setPendingLogFilter({ logStatus: 2 });
                    navigate('/logs');
                  }}
                >
                  {isEn ? 'View all' : '查看全部'}
                </Button>
              </Space>
            }
          >
            <Table<JobLog>
              rowKey="id"
              size="small"
              loading={failedLogsLoading && (!overview || overview.failedLogs.length === 0)}
              dataSource={overview?.failedLogs || []}
              pagination={false}
              locale={{
                emptyText: failedLogsError
                  ? (isEn ? 'Timed out loading recent failures — click retry above' : '失败日志查询超时，可点击右上角重试或前往日志页')
                  : (isEn ? 'No failed executions in last 6h' : '近 6 小时无失败记录'),
              }}
              columns={[
                { title: 'ID', dataIndex: 'id', width: 82, render: (v) => <CopyableId id={v} /> },
                {
                  title: isEn ? 'Job' : '任务',
                  render: (_, r) => (
                    <Space direction="vertical" size={0}>
                      <span className="mono-text" style={{ fontSize: 12 }}>{`#${r.jobId}`}</span>
                      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                        {executorMap[r.jobGroup]?.title || `#${r.jobGroup}`}
                      </Typography.Text>
                    </Space>
                  ),
                },
                { title: isEn ? 'Time' : '调度时间', dataIndex: 'triggerTime', width: 150, render: (v) => <span className="tabular-nums" style={{ fontSize: 12 }}>{v || '-'}</span> },
                { title: isEn ? 'Result' : '结果', width: 92, render: (_, r) => <ExecCodeTag code={r.handleCode || r.triggerCode} locale={locale} /> },
                {
                  title: isEn ? 'Action' : '操作',
                  width: 68,
                  render: (_, r) => (
                    <TableActionGroup>
                      <TableActionButton
                        icon={<FileTextOutlined />}
                        tone="primary"
                        tooltip={isEn ? 'Live log' : '查看执行日志'}
                        onClick={() => setActiveLog(r)}
                      />
                    </TableActionGroup>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} xl={12}>
          <Card
            bordered
            size="small"
            title={
              <Space size={6}>
                <span>{isEn ? 'Running Executions' : '进行中日志'}</span>
                <Typography.Text type="secondary" style={{ fontSize: 11, fontWeight: 400 }}>
                  {isEn ? '(last 1h)' : '（近 1h）'}
                </Typography.Text>
              </Space>
            }
            extra={
              <Space size={4}>
                {runningLogsError && (
                  <Tooltip title={runningLogsError}>
                    <ExclamationCircleOutlined style={{ color: '#f59e0b', fontSize: 12 }} />
                  </Tooltip>
                )}
                <Tooltip title={isEn ? 'Retry' : '刷新进行中日志'}>
                  <Button
                    type="text"
                    size="small"
                    icon={<ReloadOutlined spin={runningLogsLoading} />}
                    onClick={() => void loadRunningLogs()}
                  />
                </Tooltip>
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    setPendingLogFilter({ logStatus: 3 });
                    navigate('/logs');
                  }}
                >
                  {isEn ? 'View all' : '查看全部'}
                </Button>
              </Space>
            }
          >
            <Table<JobLog>
              rowKey="id"
              size="small"
              loading={runningLogsLoading && (!overview || overview.runningLogs.length === 0)}
              dataSource={overview?.runningLogs || []}
              pagination={false}
              locale={{
                emptyText: runningLogsError
                  ? (isEn ? 'Timed out loading running logs — click retry above' : '进行中日志查询超时，可点击右上角重试或前往日志页')
                  : (isEn ? 'No running executions in last 1h' : '近 1 小时无执行中任务'),
              }}
              columns={[
                { title: 'ID', dataIndex: 'id', width: 82, render: (v) => <CopyableId id={v} /> },
                {
                  title: isEn ? 'Job' : '任务',
                  render: (_, r) => (
                    <Space direction="vertical" size={0}>
                      <span className="mono-text" style={{ fontSize: 12 }}>{`#${r.jobId}`}</span>
                      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                        {r.executorAddress || '-'}
                      </Typography.Text>
                    </Space>
                  ),
                },
                { title: isEn ? 'Time' : '调度时间', dataIndex: 'triggerTime', width: 150, render: (v) => <span className="tabular-nums" style={{ fontSize: 12 }}>{v || '-'}</span> },
                {
                  title: isEn ? 'Action' : '操作',
                  width: 96,
                  render: (_, r) => (
                    <TableActionGroup>
                      <TableActionButton
                        icon={<PlayCircleOutlined />}
                        tone="primary"
                        tooltip={isEn ? 'Live log' : '实时日志'}
                        onClick={() => setActiveLog(r)}
                      />
                      <Popconfirm
                        title={isEn ? 'Terminate this execution?' : '确认终止该运行中任务？'}
                        onConfirm={() => void handleKill(r.id)}
                      >
                        <TableActionButton
                          icon={<StopOutlined />}
                          tone="danger"
                          tooltip={isEn ? 'Kill' : '终止'}
                        />
                      </Popconfirm>
                    </TableActionGroup>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <JobFormDrawer
        open={createJobOpen}
        mode="create"
        initialJob={null}
        onClose={() => setCreateJobOpen(false)}
        onSaved={() => {
          triggerRefresh();
          refreshAll();
        }}
      />

      <LiveLogDrawer
        open={Boolean(activeLog)}
        log={activeLog}
        onClose={() => setActiveLog(null)}
        onKilled={() => void loadRunningLogs()}
      />
    </Space>
  );
};

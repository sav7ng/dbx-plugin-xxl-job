import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Descriptions,
  Drawer,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  ClockCircleOutlined,
  CodeOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  RocketOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { FilterToolbar } from '../components/FilterToolbar';
import { GlueCodeDrawer } from '../components/GlueCodeDrawer';
import { JobFormDrawer } from '../components/JobFormDrawer';
import { LiveLogDrawer } from '../components/LiveLogDrawer';
import { NextTriggerPopover } from '../components/NextTriggerPopover';
import { PageHeader } from '../components/PageHeader';
import { TriggerStatusTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { TriggerJobModal } from '../components/TriggerJobModal';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobInfo, JobLog, PageResult } from '../types/xxljob';
import { copyText } from '../bridge/dbx';
import { describeSchedule } from '../utils/cronUtils';
import { compareNumber, compareText } from '../utils/sort';
import {
  BLOCK_STRATEGIES,
  GLUE_TYPES,
  MISFIRE_STRATEGIES,
  ROUTE_STRATEGIES,
  SCHEDULE_TYPES,
  formatEnumLabel,
} from '../utils/xxljobEnums';

export const JobsPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    executors,
    executorMap,
    refreshTick,
    pendingJobFilter,
    setPendingJobFilter,
    setPendingLogFilter,
  } = useWorkbench();
  const isEn = locale === 'en';
  const navigate = useNavigate();

  const [jobGroup, setJobGroup] = useState<number>(0);
  const [triggerStatus, setTriggerStatus] = useState<number>(-1);
  const [jobDesc, setJobDesc] = useState('');
  const [executorHandler, setExecutorHandler] = useState('');
  const [author, setAuthor] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<JobInfo[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'clone'>('create');
  const [editingJob, setEditingJob] = useState<JobInfo | null>(null);
  const [detailJob, setDetailJob] = useState<JobInfo | null>(null);
  const [triggerJob, setTriggerJob] = useState<JobInfo | null>(null);
  const [glueJob, setGlueJob] = useState<JobInfo | null>(null);
  const [liveLog, setLiveLog] = useState<JobLog | null>(null);

  useEffect(() => {
    if (!pendingJobFilter) return;
    if (typeof pendingJobFilter.jobGroup === 'number') setJobGroup(pendingJobFilter.jobGroup);
    if (typeof pendingJobFilter.triggerStatus === 'number') setTriggerStatus(pendingJobFilter.triggerStatus);
    setPage(1);
    setPendingJobFilter(null);
  }, [pendingJobFilter, setPendingJobFilter]);

  const loadJobs = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    try {
      const res = await invokeRPC<PageResult<JobInfo>>('xxljob/jobs/list', {
        connectionId,
        jobGroup,
        triggerStatus,
        jobDesc,
        executorHandler,
        author,
        start: (page - 1) * pageSize,
        length: pageSize,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId, jobGroup, triggerStatus, jobDesc, executorHandler, author, page, pageSize]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs, refreshTick]);

  const handleToggleStatus = async (job: JobInfo) => {
    try {
      if (job.triggerStatus === 1) {
        await invokeRPC('xxljob/jobs/stop', { connectionId, id: job.id });
        message.success(isEn ? `Stopped #${job.id}` : `已停止任务 #${job.id}`);
      } else {
        await invokeRPC('xxljob/jobs/start', { connectionId, id: job.id });
        message.success(isEn ? `Started #${job.id}` : `已启动任务 #${job.id}`);
      }
      void loadJobs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await invokeRPC('xxljob/jobs/delete', { connectionId, id });
      message.success(isEn ? `Deleted #${id}` : `已删除任务 #${id}`);
      setSelectedRowKeys((prev) => prev.filter((k) => k !== id));
      void loadJobs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleBatch = async (action: 'start' | 'stop') => {
    const jobIds = selectedRowKeys.map((k) => Number(k)).filter((n) => n > 0);
    if (jobIds.length === 0) return;
    try {
      const res = await invokeRPC<{ succeeded: number; failed: number; skipped: number }>('xxljob/jobs/batchAction', {
        connectionId,
        action,
        jobGroup,
        jobIds,
        onlyMatchingStatus: true,
      });
      message.success(
        isEn
          ? `Batch ${action}: ${res.succeeded} ok, ${res.skipped} skipped, ${res.failed} failed`
          : `批量${action === 'start' ? '启动' : '停止'}完成：成功 ${res.succeeded}，跳过 ${res.skipped}，失败 ${res.failed}`,
      );
      setSelectedRowKeys([]);
      void loadJobs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleReset = () => {
    setJobGroup(0);
    setTriggerStatus(-1);
    setJobDesc('');
    setExecutorHandler('');
    setAuthor('');
    setPage(1);
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navJobs}
        subtitle={isEn ? 'Manage scheduled jobs, batch start/stop, trigger runs, and GLUE scripts.' : '管理调度任务配置、批量启停、手动执行一次与 GLUE 脚本。'}
        extra={
          <Space>
            {selectedRowKeys.length > 0 && (
              <>
                <Popconfirm
                  title={isEn ? `Start ${selectedRowKeys.length} selected jobs?` : `确认批量启动选中的 ${selectedRowKeys.length} 个任务？`}
                  onConfirm={() => void handleBatch('start')}
                >
                  <Button icon={<PlayCircleOutlined />}>
                    {isEn ? `Batch Start (${selectedRowKeys.length})` : `批量启动 (${selectedRowKeys.length})`}
                  </Button>
                </Popconfirm>
                <Popconfirm
                  title={isEn ? `Stop ${selectedRowKeys.length} selected jobs?` : `确认批量停止选中的 ${selectedRowKeys.length} 个任务？`}
                  onConfirm={() => void handleBatch('stop')}
                >
                  <Button danger icon={<PauseCircleOutlined />}>
                    {isEn ? `Batch Stop (${selectedRowKeys.length})` : `批量停止 (${selectedRowKeys.length})`}
                  </Button>
                </Popconfirm>
              </>
            )}
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setFormMode('create');
                setEditingJob(null);
                setFormOpen(true);
              }}
            >
              {isEn ? 'New Job' : '新建任务'}
            </Button>
          </Space>
        }
      />

      <FilterToolbar>
        <Select
          style={{ width: 200 }}
          value={jobGroup}
          onChange={(v) => { setJobGroup(v); setPage(1); }}
          options={[
            { value: 0, label: t.allExecutors },
            ...executors.map((g) => ({ value: g.id, label: `${g.title} (${g.appname})` })),
          ]}
        />
        <Select
          style={{ width: 120 }}
          value={triggerStatus}
          onChange={(v) => { setTriggerStatus(v); setPage(1); }}
          options={[
            { value: -1, label: t.all },
            { value: 1, label: isEn ? 'RUNNING' : '运行中' },
            { value: 0, label: isEn ? 'STOPPED' : '已停止' },
          ]}
        />
        <Input
          allowClear
          style={{ width: 180 }}
          placeholder={isEn ? 'Job description' : '任务描述'}
          value={jobDesc}
          onChange={(e) => setJobDesc(e.target.value)}
          onPressEnter={() => setPage(1)}
        />
        <Input
          allowClear
          style={{ width: 170 }}
          placeholder="JobHandler"
          value={executorHandler}
          onChange={(e) => setExecutorHandler(e.target.value)}
          onPressEnter={() => setPage(1)}
        />
        <Input
          allowClear
          style={{ width: 120 }}
          placeholder={isEn ? 'Author' : '负责人'}
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          onPressEnter={() => setPage(1)}
        />
        <Button icon={<SearchOutlined />} onClick={() => { setPage(1); void loadJobs(); }}>
          {t.search}
        </Button>
        <Button onClick={handleReset}>{t.reset}</Button>
      </FilterToolbar>

      <Table<JobInfo>
        rowKey="id"
        loading={loading}
        dataSource={items}
        scroll={{ x: 1380 }}
        rowSelection={{
          selectedRowKeys,
          onChange: setSelectedRowKeys,
        }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (n) => (isEn ? `${n} jobs` : `共 ${n} 条`),
          onChange: (p, ps) => {
            setPage(p);
            setPageSize(ps);
          },
        }}
        columns={[
          {
            title: 'ID',
            dataIndex: 'id',
            width: 78,
            sorter: (a, b) => compareNumber(a.id, b.id),
            render: (v) => <CopyableId id={v} />,
          },
          {
            title: isEn ? 'Executor' : '执行器',
            dataIndex: 'jobGroup',
            width: 120,
            ellipsis: true,
            sorter: (a, b) => compareNumber(a.jobGroup, b.jobGroup),
            render: (gid: number) => {
              const g = executorMap[gid];
              const label = g ? g.title : `#${gid}`;
              return (
                <Tooltip title={g ? `${g.title} (${g.appname})` : label}>
                  <Tag style={{ margin: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'middle' }}>
                    {label}
                  </Tag>
                </Tooltip>
              );
            },
          },
          {
            title: isEn ? 'Description' : '任务描述',
            dataIndex: 'jobDesc',
            width: 240,
            ellipsis: { showTitle: false },
            sorter: (a, b) => compareText(a.jobDesc, b.jobDesc),
            render: (text: string, record) => (
              <Tooltip title={text}>
                <a
                  onClick={() => setDetailJob(record)}
                  style={{
                    fontWeight: 500,
                    display: 'block',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {text}
                </a>
              </Tooltip>
            ),
          },
          {
            title: isEn ? 'Schedule' : '调度配置',
            width: 225,
            render: (_, r) => {
              const desc = describeSchedule(r.scheduleType, r.scheduleConf, locale);
              const compactType =
                r.scheduleType === 'CRON'
                  ? 'CRON'
                  : r.scheduleType === 'FIX_RATE'
                    ? (isEn ? 'RATE' : '固定频率')
                    : (isEn ? 'NONE' : '无');
              return (
                <NextTriggerPopover
                  scheduleType={r.scheduleType}
                  scheduleConf={r.scheduleConf}
                  title={`#${r.id}`}
                  trigger={['hover', 'click']}
                  placement="bottomLeft"
                >
                  <div className="xj-schedule-cell">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <Tag
                        color={r.scheduleType === 'NONE' ? 'default' : 'blue'}
                        style={{ margin: 0, fontSize: 10.5, lineHeight: '16px', padding: '0 5px', flexShrink: 0 }}
                      >
                        {compactType}
                      </Tag>
                      <span
                        className="mono-text tabular-nums"
                        style={{
                          fontSize: 12,
                          color: 'var(--xj-text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.scheduleType === 'NONE' ? '-' : (r.scheduleConf || '-')}
                      </span>
                      {r.scheduleType !== 'NONE' && r.scheduleConf && (
                        <ClockCircleOutlined style={{ fontSize: 11, color: 'var(--xj-text-tertiary)', flexShrink: 0 }} />
                      )}
                    </div>
                    <Typography.Text
                      type="secondary"
                      ellipsis
                      style={{ fontSize: 11, lineHeight: 1.3 }}
                    >
                      {desc}
                    </Typography.Text>
                  </div>
                </NextTriggerPopover>
              );
            },
          },
          {
            title: isEn ? 'Run Mode / Handler' : '运行模式 / Handler',
            width: 230,
            render: (_, r) => {
              const handlerText = r.glueType === 'BEAN' ? (r.executorHandler || '-') : r.glueType;
              return (
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span style={{ fontSize: 11, color: 'var(--xj-text-tertiary)', lineHeight: 1.2 }}>
                    {formatEnumLabel(GLUE_TYPES, r.glueType, locale)}
                  </span>
                  <Typography.Text
                    className="mono-text"
                    ellipsis={{ tooltip: handlerText }}
                    style={{ fontSize: 12, display: 'block', maxWidth: 204 }}
                  >
                    {handlerText}
                  </Typography.Text>
                </div>
              );
            },
          },
          {
            title: isEn ? 'Author' : '负责人',
            dataIndex: 'author',
            width: 88,
            ellipsis: true,
            sorter: (a, b) => compareText(a.author, b.author),
          },
          {
            title: t.status,
            dataIndex: 'triggerStatus',
            width: 96,
            sorter: (a, b) => compareNumber(a.triggerStatus, b.triggerStatus),
            render: (v: number) => <TriggerStatusTag status={v} locale={locale} />,
          },
          {
            title: t.actions,
            key: 'actions',
            width: 256,
            fixed: 'right',
            render: (_, record) => (
              <TableActionGroup>
                <TableActionButton
                  icon={<RocketOutlined />}
                  tone="primary"
                  tooltip={isEn ? 'Trigger once' : '执行一次'}
                  onClick={() => setTriggerJob(record)}
                />
                <Popconfirm
                  title={
                    record.triggerStatus === 1
                      ? (isEn ? `Stop job #${record.id}?` : `确认停止任务 #${record.id}？`)
                      : (isEn ? `Start job #${record.id}?` : `确认启动任务 #${record.id}？`)
                  }
                  onConfirm={() => void handleToggleStatus(record)}
                >
                  <TableActionButton
                    icon={record.triggerStatus === 1 ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                    tone={record.triggerStatus === 1 ? 'warning' : 'success'}
                    tooltip={record.triggerStatus === 1 ? (isEn ? 'Stop' : '停止') : (isEn ? 'Start' : '启动')}
                  />
                </Popconfirm>
                <TableActionButton
                  icon={<FileTextOutlined />}
                  tooltip={isEn ? 'Logs' : '查询日志'}
                  onClick={() => {
                    setPendingLogFilter({ jobGroup: record.jobGroup, jobId: record.id });
                    navigate('/logs');
                  }}
                />
                <NextTriggerPopover
                  scheduleType={record.scheduleType}
                  scheduleConf={record.scheduleConf}
                  title={`#${record.id}`}
                  trigger={['click']}
                  placement="left"
                >
                  <TableActionButton
                    icon={<ClockCircleOutlined />}
                    tooltip={isEn ? 'Next 5 trigger times' : '查看未来 5 次运行'}
                  />
                </NextTriggerPopover>
                {record.glueType !== 'BEAN' && (
                  <TableActionButton
                    icon={<CodeOutlined />}
                    tone="primary"
                    tooltip={isEn ? 'GLUE Code' : 'GLUE 代码'}
                    onClick={() => setGlueJob(record)}
                  />
                )}
                <TableActionButton
                  icon={<EditOutlined />}
                  tooltip={t.edit}
                  onClick={() => {
                    setFormMode('edit');
                    setEditingJob(record);
                    setFormOpen(true);
                  }}
                />
                <TableActionButton
                  icon={<CopyOutlined />}
                  tooltip={isEn ? 'Clone' : '复制'}
                  onClick={() => {
                    setFormMode('clone');
                    setEditingJob(record);
                    setFormOpen(true);
                  }}
                />
                <Popconfirm
                  title={isEn ? `Delete job #${record.id}?` : `确认永久删除任务 #${record.id}？`}
                  onConfirm={() => void handleDelete(record.id)}
                >
                  <TableActionButton icon={<DeleteOutlined />} tone="danger" tooltip={t.delete} />
                </Popconfirm>
              </TableActionGroup>
            ),
          },
        ]}
      />

      <JobFormDrawer
        open={formOpen}
        mode={formMode}
        initialJob={editingJob}
        defaultJobGroup={jobGroup}
        onClose={() => setFormOpen(false)}
        onSaved={() => void loadJobs()}
      />

      <TriggerJobModal
        open={Boolean(triggerJob)}
        job={triggerJob}
        onClose={() => setTriggerJob(null)}
        onTriggered={(openedLog) => {
          if (openedLog) setLiveLog(openedLog);
        }}
      />

      <GlueCodeDrawer
        open={Boolean(glueJob)}
        job={glueJob}
        onClose={() => setGlueJob(null)}
        onSaved={() => void loadJobs()}
      />

      <LiveLogDrawer
        open={Boolean(liveLog)}
        log={liveLog}
        onClose={() => setLiveLog(null)}
      />

      <Drawer
        open={Boolean(detailJob)}
        onClose={() => setDetailJob(null)}
        width={680}
        title={detailJob ? `#${detailJob.id} ${detailJob.jobDesc}` : ''}
        extra={
          detailJob && (
            <Space>
              <Button icon={<RocketOutlined />} onClick={() => { setTriggerJob(detailJob); }}>
                {isEn ? 'Trigger' : '执行一次'}
              </Button>
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => {
                  setFormMode('edit');
                  setEditingJob(detailJob);
                  setDetailJob(null);
                  setFormOpen(true);
                }}
              >
                {t.edit}
              </Button>
            </Space>
          )
        }
      >
        {detailJob && (
          <Descriptions
            bordered
            size="small"
            column={2}
            className={`xj-detail-descriptions${isEn ? ' xj-detail-descriptions--en' : ''}`}
          >
            <Descriptions.Item label="ID">
              <CopyableId id={detailJob.id} />
            </Descriptions.Item>
            <Descriptions.Item label={t.status}>
              <TriggerStatusTag status={detailJob.triggerStatus} locale={locale} />
            </Descriptions.Item>
            <Descriptions.Item label={t.executor}>
              {(() => {
                const exec = executorMap[detailJob.jobGroup];
                if (!exec) return `#${detailJob.jobGroup}`;
                return (
                  <Space direction="vertical" size={0}>
                    <span>{exec.title}</span>
                    {exec.appname && (
                      <Typography.Text type="secondary" className="mono-text" style={{ fontSize: 11.5 }}>
                        {exec.appname}
                      </Typography.Text>
                    )}
                  </Space>
                );
              })()}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Author' : '负责人'}>
              {detailJob.author || '-'}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Schedule Type' : '调度类型'}>
              {formatEnumLabel(SCHEDULE_TYPES, detailJob.scheduleType, locale)}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Run Mode' : '运行模式'}>
              {formatEnumLabel(GLUE_TYPES, detailJob.glueType, locale)}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Schedule Conf' : '调度配置'} span={2}>
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                <Space wrap size={8}>
                  <span className="mono-text" style={{ fontWeight: 600 }}>{detailJob.scheduleConf || '-'}</span>
                  {detailJob.scheduleConf && (
                    <Button
                      type="text"
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() =>
                        void copyText(detailJob.scheduleConf).then(
                          (ok) => ok && message.success(isEn ? 'Copied expression' : '已复制调度配置'),
                        )
                      }
                    />
                  )}
                  {detailJob.scheduleType !== 'NONE' && detailJob.scheduleConf && (
                    <NextTriggerPopover
                      scheduleType={detailJob.scheduleType}
                      scheduleConf={detailJob.scheduleConf}
                      title={`#${detailJob.id}`}
                      trigger={['click']}
                      placement="bottomLeft"
                    >
                      <Button size="small" icon={<ClockCircleOutlined />}>
                        {isEn ? 'Next 5 runs' : '预览未来 5 次'}
                      </Button>
                    </NextTriggerPopover>
                  )}
                </Space>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {describeSchedule(detailJob.scheduleType, detailJob.scheduleConf, locale)}
                </Typography.Text>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="JobHandler" span={2}>
              {detailJob.executorHandler ? (
                <Space size={6} style={{ alignItems: 'flex-start' }}>
                  <span className="mono-text" style={{ overflowWrap: 'anywhere' }}>
                    {detailJob.executorHandler}
                  </span>
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    aria-label={isEn ? 'Copy JobHandler' : '复制 JobHandler'}
                    onClick={() =>
                      void copyText(detailJob.executorHandler).then(
                        (ok) => ok && message.success(isEn ? 'Copied JobHandler' : '已复制 JobHandler'),
                      )
                    }
                  />
                </Space>
              ) : (
                '-'
              )}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Route Strategy' : '路由策略'}>
              {formatEnumLabel(ROUTE_STRATEGIES, detailJob.executorRouteStrategy, locale)}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Block Strategy' : '阻塞策略'}>
              {formatEnumLabel(BLOCK_STRATEGIES, detailJob.executorBlockStrategy, locale)}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Misfire Strategy' : '过期策略'}>
              {formatEnumLabel(MISFIRE_STRATEGIES, detailJob.misfireStrategy, locale)}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Timeout / Retry' : '超时 / 重试'}>
              <span className="tabular-nums">{`${detailJob.executorTimeout}s / ${detailJob.executorFailRetryCount}`}</span>
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Child Job IDs' : '子任务 ID'} span={2}>
              <span className="mono-text">{detailJob.childJobId || '-'}</span>
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Alarm Email' : '报警邮件'} span={2}>
              {detailJob.alarmEmail || '-'}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Task Parameter' : '任务参数'} span={2}>
              {detailJob.executorParam ? (
                <pre className="mono-text xj-detail-param-box">{detailJob.executorParam}</pre>
              ) : (
                '-'
              )}
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Added At' : '创建时间'}>
              <span className="tabular-nums">{detailJob.addTime || '-'}</span>
            </Descriptions.Item>
            <Descriptions.Item label={isEn ? 'Updated At' : '更新时间'}>
              <span className="tabular-nums">{detailJob.updateTime || '-'}</span>
            </Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>
    </Space>
  );
};

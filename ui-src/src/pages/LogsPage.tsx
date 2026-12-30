import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  DatePicker,
  Form,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ClearOutlined,
  FileTextOutlined,
  SearchOutlined,
  StopOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { FilterToolbar } from '../components/FilterToolbar';
import { LiveLogDrawer } from '../components/LiveLogDrawer';
import { PageHeader } from '../components/PageHeader';
import { SafeHtml } from '../components/SafeHtml';
import { ExecCodeTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobInfo, JobLog, PageResult } from '../types/xxljob';
import { compareDate, compareNumber } from '../utils/sort';
import { CLEAR_LOG_OPTIONS } from '../utils/xxljobEnums';

export const LogsPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    executors,
    executorMap,
    refreshTick,
    pendingLogFilter,
    setPendingLogFilter,
  } = useWorkbench();
  const isEn = locale === 'en';

  const [jobGroup, setJobGroup] = useState<number>(0);
  const [jobId, setJobId] = useState<number>(0);
  const [jobOptions, setJobOptions] = useState<JobInfo[]>([]);
  const [logStatus, setLogStatus] = useState<number>(0);
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(() => [
    dayjs().startOf('day'),
    dayjs().endOf('day'),
  ]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<JobLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [activeLog, setActiveLog] = useState<JobLog | null>(null);
  const [msgModal, setMsgModal] = useState<{ title: string; html: string } | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearLoading, setClearLoading] = useState(false);
  const [clearForm] = Form.useForm();

  useEffect(() => {
    if (!pendingLogFilter) return;
    if (typeof pendingLogFilter.jobGroup === 'number') setJobGroup(pendingLogFilter.jobGroup);
    if (typeof pendingLogFilter.jobId === 'number') setJobId(pendingLogFilter.jobId);
    if (typeof pendingLogFilter.logStatus === 'number') setLogStatus(pendingLogFilter.logStatus);
    setPage(1);
    setPendingLogFilter(null);
  }, [pendingLogFilter, setPendingLogFilter]);

  useEffect(() => {
    if (!connectionId) return;
    invokeRPC<{ items: JobInfo[] }>('xxljob/logs/jobsByGroup', { connectionId, jobGroup })
      .then((res) => setJobOptions(res.items || []))
      .catch(() => setJobOptions([]));
  }, [connectionId, jobGroup]);

  const loadLogs = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    try {
      const filterTime =
        dateRange && dateRange[0] && dateRange[1]
          ? `${dateRange[0].format('YYYY-MM-DD HH:mm:ss')} - ${dateRange[1].format('YYYY-MM-DD HH:mm:ss')}`
          : '';
      const res = await invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
        connectionId,
        jobGroup,
        jobId,
        logStatus,
        filterTime,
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
  }, [connectionId, jobGroup, jobId, logStatus, dateRange, page, pageSize]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshTick]);

  const handleKill = async (id: number) => {
    try {
      await invokeRPC('xxljob/logs/kill', { connectionId, id });
      message.success(isEn ? 'Kill signal sent' : '已发送终止任务指令');
      void loadLogs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearSubmit = async () => {
    try {
      const values = await clearForm.validateFields();
      setClearLoading(true);
      await invokeRPC('xxljob/logs/clear', {
        connectionId,
        jobGroup: values.jobGroup ?? jobGroup,
        jobId: values.jobId ?? jobId,
        type: values.type,
      });
      message.success(isEn ? 'Logs cleared' : '历史日志已清理');
      setClearOpen(false);
      setPage(1);
      void loadLogs();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setClearLoading(false);
    }
  };

  const handleReset = () => {
    setJobGroup(0);
    setJobId(0);
    setLogStatus(0);
    setDateRange([dayjs().startOf('day'), dayjs().endOf('day')]);
    setPage(1);
  };

  const rangePresets: Array<{ label: string; value: [Dayjs, Dayjs] }> = [
    { label: isEn ? 'Today' : '今日', value: [dayjs().startOf('day'), dayjs().endOf('day')] },
    { label: isEn ? 'Yesterday' : '昨日', value: [dayjs().subtract(1, 'day').startOf('day'), dayjs().subtract(1, 'day').endOf('day')] },
    { label: isEn ? 'Last 7d' : '近 7 天', value: [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')] },
    { label: isEn ? 'Last 30d' : '近 30 天', value: [dayjs().subtract(29, 'day').startOf('day'), dayjs().endOf('day')] },
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navLogs}
        subtitle={isEn ? 'Inspect trigger/handle remarks, tail live executor logs, kill tasks, and purge history.' : '查询调度与执行结果、查看远程实时执行日志、终止运行中任务及清理历史日志。'}
        extra={
          <Button
            danger
            icon={<ClearOutlined />}
            onClick={() => {
              clearForm.setFieldsValue({ jobGroup, jobId, type: 1 });
              setClearOpen(true);
            }}
          >
            {isEn ? 'Clear Logs' : '清理日志'}
          </Button>
        }
      />

      <FilterToolbar>
        <Select
          style={{ width: 190 }}
          value={jobGroup}
          onChange={(v) => { setJobGroup(v); setJobId(0); setPage(1); }}
          options={[
            { value: 0, label: t.allExecutors },
            ...executors.map((g) => ({ value: g.id, label: g.title })),
          ]}
        />
        <Select
          showSearch
          optionFilterProp="label"
          style={{ width: 200 }}
          value={jobId}
          onChange={(v) => { setJobId(v); setPage(1); }}
          options={[
            { value: 0, label: isEn ? 'All Jobs' : '全部任务' },
            ...jobOptions.map((j) => ({ value: j.id, label: `#${j.id} ${j.jobDesc}` })),
          ]}
        />
        <Select
          style={{ width: 116 }}
          value={logStatus}
          onChange={(v) => { setLogStatus(v); setPage(1); }}
          options={[
            { value: 0, label: t.all },
            { value: 1, label: isEn ? 'Success' : '成功' },
            { value: 2, label: isEn ? 'Failed' : '失败' },
            { value: 3, label: isEn ? 'Running' : '进行中' },
          ]}
        />
        <DatePicker.RangePicker
          showTime
          presets={rangePresets}
          value={dateRange}
          onChange={(vals) => {
            setDateRange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null);
            setPage(1);
          }}
        />
        <Button icon={<SearchOutlined />} onClick={() => { setPage(1); void loadLogs(); }}>
          {t.search}
        </Button>
        <Button onClick={handleReset}>{t.reset}</Button>
      </FilterToolbar>

      <Table<JobLog>
        rowKey="id"
        loading={loading}
        dataSource={items}
        scroll={{ x: 1160 }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (n) => (isEn ? `${n} logs` : `共 ${n} 条`),
          onChange: (p, ps) => {
            setPage(p);
            setPageSize(ps);
          },
        }}
        columns={[
          { title: isEn ? 'Log ID' : '日志 ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
          {
            title: isEn ? 'Job / Executor' : '任务 / 执行器',
            width: 190,
            render: (_, r) => (
              <Space direction="vertical" size={1}>
                <span className="mono-text" style={{ fontSize: 12 }}>{`Job #${r.jobId}`}</span>
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  {executorMap[r.jobGroup]?.title || `#${r.jobGroup}`}
                </Typography.Text>
              </Space>
            ),
          },
          { title: isEn ? 'Trigger Time' : '调度时间', dataIndex: 'triggerTime', width: 158, sorter: (a, b) => compareDate(a.triggerTime, b.triggerTime), render: (v) => <span className="tabular-nums" style={{ fontSize: 12 }}>{v || '-'}</span> },
          {
            title: isEn ? 'Trigger Result' : '调度结果',
            width: 112,
            render: (_, r) => (
              <Button
                type="text"
                size="small"
                style={{ padding: 0, height: 'auto' }}
                onClick={() => setMsgModal({ title: isEn ? `Trigger Remark #${r.id}` : `调度备注 #${r.id}`, html: r.triggerMsg || '' })}
              >
                <ExecCodeTag code={r.triggerCode} locale={locale} />
              </Button>
            ),
          },
          { title: isEn ? 'Handle Time' : '执行时间', dataIndex: 'handleTime', width: 158, sorter: (a, b) => compareDate(a.handleTime, b.handleTime), render: (v) => <span className="tabular-nums" style={{ fontSize: 12 }}>{v || '-'}</span> },
          {
            title: isEn ? 'Handle Result' : '执行结果',
            width: 112,
            render: (_, r) => (
              <Button
                type="text"
                size="small"
                style={{ padding: 0, height: 'auto' }}
                onClick={() => setMsgModal({ title: isEn ? `Handle Remark #${r.id}` : `执行备注 #${r.id}`, html: r.handleMsg || '' })}
              >
                <ExecCodeTag code={r.handleCode} locale={locale} />
              </Button>
            ),
          },
          {
            title: isEn ? 'Executor Address' : '执行器地址',
            dataIndex: 'executorAddress',
            width: 195,
            render: (v) => (
              <Typography.Text
                className="mono-text"
                ellipsis={{ tooltip: v || undefined }}
                style={{ fontSize: 12, display: 'block', maxWidth: 170 }}
              >
                {v || '-'}
              </Typography.Text>
            ),
          },
          {
            title: t.actions,
            width: 112,
            fixed: 'right',
            render: (_, r) => {
              const running = r.triggerCode === 200 && r.handleCode === 0;
              return (
                <TableActionGroup>
                  <TableActionButton
                    icon={<FileTextOutlined />}
                    tone="primary"
                    tooltip={isEn ? 'Live execution log' : '查看执行日志'}
                    onClick={() => setActiveLog(r)}
                  />
                  {running && (
                    <Popconfirm
                      title={isEn ? `Terminate running log #${r.id}?` : `确认终止正在运行的任务日志 #${r.id}？`}
                      onConfirm={() => void handleKill(r.id)}
                    >
                      <TableActionButton
                        icon={<StopOutlined />}
                        tone="danger"
                        tooltip={isEn ? 'Kill' : '终止任务'}
                      />
                    </Popconfirm>
                  )}
                </TableActionGroup>
              );
            },
          },
        ]}
      />

      <LiveLogDrawer
        open={Boolean(activeLog)}
        log={activeLog}
        onClose={() => setActiveLog(null)}
        onKilled={() => void loadLogs()}
      />

      <Modal
        open={Boolean(msgModal)}
        title={msgModal?.title}
        width={640}
        footer={<Button onClick={() => setMsgModal(null)}>{isEn ? 'Close' : '关闭'}</Button>}
        onCancel={() => setMsgModal(null)}
      >
        <SafeHtml html={msgModal?.html} emptyText={isEn ? 'No remark' : '无备注内容'} />
      </Modal>

      <Modal
        open={clearOpen}
        title={isEn ? 'Clear Historical Logs' : '清理历史日志'}
        confirmLoading={clearLoading}
        okButtonProps={{ danger: true }}
        okText={isEn ? 'Clear Now' : '确认清理'}
        cancelText={t.cancel}
        onOk={() => void handleClearSubmit()}
        onCancel={() => setClearOpen(false)}
        destroyOnClose
      >
        <Form form={clearForm} layout="vertical">
          <Form.Item name="jobGroup" label={t.executor}>
            <Select
              options={[
                { value: 0, label: t.allExecutors },
                ...executors.map((g) => ({ value: g.id, label: g.title })),
              ]}
            />
          </Form.Item>
          <Form.Item name="jobId" label={isEn ? 'Job ID (0 = All)' : '任务 ID（0 为全部）'}>
            <Select
              options={[
                { value: 0, label: isEn ? 'All Jobs' : '全部任务' },
                ...jobOptions.map((j) => ({ value: j.id, label: `#${j.id} ${j.jobDesc}` })),
              ]}
            />
          </Form.Item>
          <Form.Item name="type" label={isEn ? 'Retention Policy' : '清理方式'} rules={[{ required: true }]}>
            <Select
              options={CLEAR_LOG_OPTIONS.map((o) => ({
                value: o.value,
                label: isEn ? o.en : o.zh,
              }))}
            />
          </Form.Item>
          <Tag color="warning">{isEn ? 'This operation permanently deletes log records in XXL-JOB.' : '此操作将永久删除 XXL-JOB 中的对应调度日志记录。'}</Tag>
        </Form>
      </Modal>
    </Space>
  );
};

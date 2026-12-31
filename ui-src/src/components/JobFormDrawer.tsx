import React, { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Divider,
  Drawer,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import { ClockCircleOutlined } from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobInfo } from '../types/xxljob';
import { FIX_RATE_PRESETS } from '../utils/cronPresets';
import { describeSchedule, formatRelativeCountdown, formatWeekdayShort, parseQuartzCron } from '../utils/cronUtils';
import { CronEditor } from './CronEditor';
import {
  BLOCK_STRATEGIES,
  GLUE_TYPES,
  MISFIRE_STRATEGIES,
  ROUTE_STRATEGIES,
  SCHEDULE_TYPES,
} from '../utils/xxljobEnums';

interface JobFormDrawerProps {
  open: boolean;
  mode: 'create' | 'edit' | 'clone';
  initialJob: JobInfo | null;
  defaultJobGroup?: number;
  onClose: () => void;
  onSaved: () => void;
}

export const JobFormDrawer: React.FC<JobFormDrawerProps> = ({
  open,
  mode,
  initialJob,
  defaultJobGroup,
  onClose,
  onSaved,
}) => {
  const { connectionId, executors, locale, t } = useWorkbench();
  const isEn = locale === 'en';
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [nextTimes, setNextTimes] = useState<string[]>([]);

  const scheduleType = Form.useWatch('scheduleType', form);
  const scheduleConf = Form.useWatch('scheduleConf', form);
  const glueType = Form.useWatch('glueType', form);

  useEffect(() => {
    if (!open) return;
    setNextTimes([]);
    if (initialJob) {
      form.setFieldsValue({
        jobGroup: initialJob.jobGroup,
        jobDesc: mode === 'clone' ? `${initialJob.jobDesc} (copy)` : initialJob.jobDesc,
        author: initialJob.author,
        alarmEmail: initialJob.alarmEmail || '',
        scheduleType: initialJob.scheduleType || 'CRON',
        scheduleConf: initialJob.scheduleConf || '',
        misfireStrategy: initialJob.misfireStrategy || 'DO_NOTHING',
        executorRouteStrategy: initialJob.executorRouteStrategy || 'FIRST',
        executorHandler: initialJob.executorHandler || '',
        executorParam: initialJob.executorParam || '',
        executorBlockStrategy: initialJob.executorBlockStrategy || 'SERIAL_EXECUTION',
        executorTimeout: initialJob.executorTimeout ?? 0,
        executorFailRetryCount: initialJob.executorFailRetryCount ?? 0,
        glueType: initialJob.glueType || 'BEAN',
        childJobId: initialJob.childJobId || '',
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        jobGroup: defaultJobGroup && defaultJobGroup > 0 ? defaultJobGroup : executors[0]?.id,
        scheduleType: 'CRON',
        misfireStrategy: 'DO_NOTHING',
        executorRouteStrategy: 'FIRST',
        executorBlockStrategy: 'SERIAL_EXECUTION',
        executorTimeout: 0,
        executorFailRetryCount: 0,
        glueType: 'BEAN',
      });
    }
  }, [open, initialJob, mode, defaultJobGroup, executors, form]);

  // Auto-debounced preview for FIX_RATE intervals.
  useEffect(() => {
    if (!open || scheduleType !== 'FIX_RATE' || !connectionId) {
      setNextTimes([]);
      return;
    }
    const secs = Number(scheduleConf);
    if (!Number.isFinite(secs) || secs <= 0) {
      setNextTimes([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const res = await invokeRPC<{ items: string[] }>('xxljob/jobs/nextTriggerTime', {
          connectionId,
          scheduleType: 'FIX_RATE',
          scheduleConf: String(Math.floor(secs)),
        });
        setNextTimes(res.items || []);
      } catch {
        setNextTimes([]);
      } finally {
        setPreviewLoading(false);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [open, scheduleType, scheduleConf, connectionId]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const payload: Record<string, unknown> = {
        connectionId,
        ...values,
      };
      if (mode === 'edit' && initialJob) {
        payload.id = initialJob.id;
        await invokeRPC('xxljob/jobs/update', payload);
        message.success(isEn ? 'Job updated' : '任务已更新');
      } else {
        await invokeRPC('xxljob/jobs/create', payload);
        message.success(isEn ? 'Job created' : '任务已创建');
      }
      onSaved();
      onClose();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === 'edit'
      ? (isEn ? `Edit Job #${initialJob?.id}` : `编辑任务 #${initialJob?.id}`)
      : mode === 'clone'
        ? (isEn ? 'Clone Job' : '复制任务')
        : (isEn ? 'Create Job' : '新建任务');

  return (
    <Drawer
      open={open}
      title={title}
      width="min(800px, 92vw)"
      onClose={onClose}
      destroyOnClose
      extra={
        <Space>
          <Button onClick={onClose}>{t.cancel}</Button>
          <Button type="primary" loading={saving} onClick={() => void handleSubmit()}>
            {t.save}
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical">
        <Divider orientation="left" orientationMargin={0} style={{ marginTop: 0, fontSize: 12 }}>
          {isEn ? 'Basic Info' : '基础配置'}
        </Divider>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="jobGroup" label={t.executor} rules={[{ required: true, message: isEn ? 'Required' : '请选择执行器' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                options={executors.map((g) => ({ value: g.id, label: `${g.title} (${g.appname})` }))}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="jobDesc" label={isEn ? 'Job Description' : '任务描述'} rules={[{ required: true, message: isEn ? 'Required' : '请填写任务描述' }]}>
              <Input maxLength={255} placeholder={isEn ? 'e.g. Sync order status' : '例如：定时同步订单状态'} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="author" label={isEn ? 'Author' : '负责人'} rules={[{ required: true, message: isEn ? 'Required' : '请填写负责人' }]}>
              <Input maxLength={64} placeholder={isEn ? 'Owner name' : '请输入负责人'} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="alarmEmail" label={isEn ? 'Alarm Email' : '报警邮件'}>
              <Input placeholder={isEn ? 'Comma-separated emails' : '多个邮箱用逗号分隔'} />
            </Form.Item>
          </Col>
        </Row>

        <Divider orientation="left" orientationMargin={0} style={{ fontSize: 12 }}>
          {isEn ? 'Schedule Configuration' : '调度配置'}
        </Divider>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="scheduleType" label={isEn ? 'Schedule Type' : '调度类型'}>
              <Select options={SCHEDULE_TYPES.map((o) => ({ value: o.value, label: isEn ? o.en : o.zh }))} />
            </Form.Item>
          </Col>
          <Col span={16}>
            {scheduleType === 'NONE' ? (
              <Form.Item label={isEn ? 'Schedule Expression' : '调度配置'}>
                <Input disabled value={isEn ? 'Manual trigger only' : '无自动调度（仅支持手动/API触发）'} />
              </Form.Item>
            ) : scheduleType === 'FIX_RATE' ? (
              <Form.Item
                name="scheduleConf"
                label={isEn ? 'Interval (seconds)' : '固定频率（秒）'}
                rules={[{ required: true, message: isEn ? 'Required' : '请填写固定频率秒数' }]}
              >
                <Input className="mono-text" placeholder="60" suffix={previewLoading ? <ClockCircleOutlined spin /> : null} />
              </Form.Item>
            ) : null}
          </Col>
        </Row>

        {scheduleType === 'CRON' && (
          <Form.Item
            name="scheduleConf"
            label={isEn ? 'Cron Expression (Quartz 6/7-field)' : 'Cron 表达式（Quartz 6/7 位）'}
            rules={[
              { required: true, message: isEn ? 'Required' : '请填写 Cron 表达式' },
              {
                validator: (_, val) => {
                  if (!val) return Promise.resolve();
                  const parsed = parseQuartzCron(String(val));
                  if (!parsed.valid) {
                    return Promise.reject(new Error(isEn ? parsed.errorEn : parsed.errorZh));
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <CronEditor connectionId={connectionId} />
          </Form.Item>
        )}

        {scheduleType === 'FIX_RATE' && (
          <>
            <Space size={[6, 6]} wrap style={{ marginBottom: 12 }}>
              <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
                {isEn ? 'Presets:' : '常用间隔：'}
              </Typography.Text>
              {FIX_RATE_PRESETS.map((p) => (
                <Tag
                  key={p.seconds}
                  color={String(scheduleConf || '').trim() === p.seconds ? 'processing' : undefined}
                  style={{ cursor: 'pointer', margin: 0 }}
                  onClick={() => form.setFieldValue('scheduleConf', p.seconds)}
                >
                  {isEn ? p.labelEn : p.labelZh}
                </Tag>
              ))}
              {scheduleConf && (
                <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
                  {describeSchedule('FIX_RATE', String(scheduleConf), locale)}
                </Typography.Text>
              )}
            </Space>
            {nextTimes.length > 0 && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 14 }}
                message={isEn ? 'Next 5 Trigger Times' : '未来 5 次调度时间'}
                description={
                  <div className="xj-next-run-list">
                    {nextTimes.map((ts, idx) => (
                      <div key={`${ts}-${idx}`} className={`xj-next-run-item${idx === 0 ? ' xj-next-run-item--first' : ''}`}>
                        <span className="xj-next-run-idx tabular-nums">{idx + 1}</span>
                        <span className="mono-text tabular-nums" style={{ flex: 1, fontSize: 12 }}>{ts}</span>
                        <span style={{ fontSize: 11, color: 'var(--xj-text-tertiary)' }}>{formatWeekdayShort(ts, locale)}</span>
                        {idx === 0 && (
                          <Tag color="processing" style={{ margin: 0, fontSize: 10.5, lineHeight: '16px', padding: '0 5px' }}>
                            {formatRelativeCountdown(ts, locale)}
                          </Tag>
                        )}
                      </div>
                    ))}
                  </div>
                }
              />
            )}
          </>
        )}

        <Divider orientation="left" orientationMargin={0} style={{ fontSize: 12 }}>
          {isEn ? 'Task Execution' : '任务配置'}
        </Divider>
        <Row gutter={16}>
          <Col span={10}>
            <Form.Item name="glueType" label={isEn ? 'Run Mode' : '运行模式'}>
              <Select
                disabled={mode === 'edit'}
                options={GLUE_TYPES.map((o) => ({ value: o.value, label: isEn ? o.en : o.zh }))}
              />
            </Form.Item>
          </Col>
          <Col span={14}>
            <Form.Item
              name="executorHandler"
              label="JobHandler"
              rules={[{ required: glueType === 'BEAN', message: isEn ? 'Required for BEAN mode' : 'BEAN 模式必填' }]}
            >
              <Input
                className="mono-text"
                disabled={glueType !== 'BEAN'}
                placeholder={glueType === 'BEAN' ? 'demoJobHandler' : (isEn ? 'Managed in GLUE IDE' : '非 BEAN 模式请保存后在 GLUE 编辑器维护')}
              />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="executorParam" label={isEn ? 'Task Parameter' : '任务参数'}>
              <Input.TextArea rows={2} className="mono-text" placeholder={isEn ? 'Default parameter passed to executor' : '请输入任务默认执行参数'} />
            </Form.Item>
          </Col>
        </Row>

        <Divider orientation="left" orientationMargin={0} style={{ fontSize: 12 }}>
          {isEn ? 'Advanced Settings' : '高级配置'}
        </Divider>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="executorRouteStrategy" label={isEn ? 'Route Strategy' : '路由策略'}>
              <Select options={ROUTE_STRATEGIES.map((o) => ({ value: o.value, label: isEn ? o.en : o.zh }))} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="childJobId" label={isEn ? 'Child Job IDs' : '子任务 ID'}>
              <Input className="mono-text" placeholder={isEn ? 'Comma-separated job IDs' : '多个子任务 ID 用逗号分隔'} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="misfireStrategy" label={isEn ? 'Misfire Strategy' : '调度过期策略'}>
              <Select options={MISFIRE_STRATEGIES.map((o) => ({ value: o.value, label: isEn ? o.en : o.zh }))} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="executorBlockStrategy" label={isEn ? 'Block Strategy' : '阻塞处理策略'}>
              <Select options={BLOCK_STRATEGIES.map((o) => ({ value: o.value, label: isEn ? o.en : o.zh }))} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="executorTimeout" label={isEn ? 'Timeout (seconds)' : '任务超时时间（秒）'}>
              <InputNumber min={0} max={86400} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="executorFailRetryCount" label={isEn ? 'Fail Retry Count' : '失败重试次数'}>
              <InputNumber min={0} max={20} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Drawer>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Checkbox, Form, Input, Modal, Select, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobInfo, JobLog, PageResult } from '../types/xxljob';

interface TriggerJobModalProps {
  open: boolean;
  job: JobInfo | null;
  onClose: () => void;
  onTriggered: (openedLog?: JobLog) => void;
}

type TriggerPhase = 'idle' | 'triggering' | 'waiting_log';

// Tight indexed window around now so MySQL hits xxl_job_log.I_trigger_time
// instead of performing a full-table scan while still tolerating clock skew.
function buildRecentLogWindow(): string {
  const start = dayjs().subtract(30, 'minute').format('YYYY-MM-DD HH:mm:ss');
  const end = dayjs().add(12, 'hour').format('YYYY-MM-DD HH:mm:ss');
  return `${start} - ${end}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export const TriggerJobModal: React.FC<TriggerJobModalProps> = ({ open, job, onClose, onTriggered }) => {
  const { connectionId, executorMap, locale } = useWorkbench();
  const isEn = locale === 'en';
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState<TriggerPhase>('idle');
  const cancelledRef = useRef(false);

  const executor = job ? executorMap[job.jobGroup] : undefined;
  const onlineNodes = executor?.registryList || [];

  useEffect(() => {
    if (open && job) {
      cancelledRef.current = false;
      setSubmitting(false);
      setPhase('idle');
      form.setFieldsValue({
        executorParam: job.executorParam || '',
        addressList: undefined,
        openLiveLog: true,
      });
    } else {
      cancelledRef.current = true;
    }
  }, [open, job, form]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  const handleCancel = () => {
    cancelledRef.current = true;
    setSubmitting(false);
    setPhase('idle');
    onClose();
  };

  const handleOk = async () => {
    if (!job) return;
    try {
      const values = await form.validateFields();
      cancelledRef.current = false;
      setSubmitting(true);
      setPhase('triggering');

      let baselineLogId = 0;
      const windowRange = buildRecentLogWindow();
      if (values.openLiveLog) {
        try {
          const prev = await withTimeout(
            invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
              connectionId,
              jobGroup: job.jobGroup,
              jobId: job.id,
              filterTime: windowRange,
              start: 0,
              length: 3,
            }),
            3000,
          );
          for (const item of prev.items || []) {
            if (item.id > baselineLogId) baselineLogId = item.id;
          }
        } catch {
          // Soft cap / best-effort baseline capture must never block triggering.
        }
      }

      if (cancelledRef.current) return;

      const addressList = Array.isArray(values.addressList)
        ? values.addressList.join(',')
        : String(values.addressList || '').trim();

      await invokeRPC('xxljob/jobs/trigger', {
        connectionId,
        id: job.id,
        executorParam: values.executorParam || '',
        addressList,
      });

      message.success(isEn ? `Triggered job #${job.id}` : `已触发任务 #${job.id}`);

      if (cancelledRef.current) return;

      let foundLog: JobLog | undefined;
      if (values.openLiveLog) {
        setPhase('waiting_log');
        const delays = [350, 600, 900, 1200];
        for (const delay of delays) {
          await sleep(delay);
          if (cancelledRef.current) return;
          try {
            const logs = await withTimeout(
              invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
                connectionId,
                jobGroup: job.jobGroup,
                jobId: job.id,
                filterTime: buildRecentLogWindow(),
                start: 0,
                length: 5,
              }),
              4000,
            );
            if (cancelledRef.current) return;
            const candidate = (logs.items || []).find((item) => item.id > baselineLogId);
            if (candidate) {
              foundLog = candidate;
              break;
            }
          } catch {
            // Keep retrying briefly within bounded attempts.
          }
        }
        if (!foundLog && !cancelledRef.current) {
          message.info(
            isEn
              ? `Job #${job.id} triggered. Log is not ready yet; check Execution Logs shortly.`
              : `已触发任务 #${job.id}，日志尚未生成，可稍后在调度日志页查看`,
          );
        }
      }
      if (!cancelledRef.current) {
        onTriggered(foundLog);
        onClose();
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      if (!cancelledRef.current) {
        message.error(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (!cancelledRef.current) {
        setSubmitting(false);
        setPhase('idle');
      }
    }
  };

  const okText =
    phase === 'triggering'
      ? (isEn ? 'Triggering…' : '触发中…')
      : phase === 'waiting_log'
        ? (isEn ? 'Opening log…' : '获取日志…')
        : (isEn ? 'Trigger Now' : '立即执行');

  return (
    <Modal
      open={open}
      title={isEn ? `Trigger Job #${job?.id ?? ''}` : `执行一次 #${job?.id ?? ''}`}
      confirmLoading={submitting}
      okText={okText}
      cancelText={isEn ? 'Cancel' : '取消'}
      onOk={() => void handleOk()}
      onCancel={handleCancel}
      destroyOnClose
    >
      {job && (
        <Typography.Paragraph type="secondary" style={{ marginBottom: 14, fontSize: 12 }}>
          {`${job.jobDesc} · `}
          <span className="mono-text">{job.executorHandler || job.glueType}</span>
        </Typography.Paragraph>
      )}
      <Form form={form} layout="vertical">
        <Form.Item name="executorParam" label={isEn ? 'Task Parameter (override)' : '任务参数（可选覆盖）'}>
          <Input.TextArea rows={3} className="mono-text" placeholder={isEn ? 'Leave empty to use default param' : '请输入执行参数'} />
        </Form.Item>
        <Form.Item
          name="addressList"
          label={isEn ? 'Target Executor Address (optional)' : '机器地址（可选指定节点）'}
        >
          <Select
            mode="tags"
            allowClear
            placeholder={
              onlineNodes.length > 0
                ? (isEn ? 'Auto-route, or select/type node address' : '留空按路由策略执行，或选择/输入节点地址')
                : (isEn ? 'No online nodes registered' : '当前无在线注册节点，可手动输入')
            }
            options={onlineNodes.map((addr) => ({ value: addr, label: addr }))}
          />
        </Form.Item>
        <Form.Item name="openLiveLog" valuePropName="checked" style={{ marginBottom: 0 }}>
          <Checkbox>{isEn ? 'Open live execution log after triggering' : '触发后立即打开实时执行日志'}</Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
};

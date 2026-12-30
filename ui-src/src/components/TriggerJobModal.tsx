import React, { useEffect, useState } from 'react';
import { Checkbox, Form, Input, Modal, Select, Typography, message } from 'antd';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobInfo, JobLog, PageResult } from '../types/xxljob';

interface TriggerJobModalProps {
  open: boolean;
  job: JobInfo | null;
  onClose: () => void;
  onTriggered: (openedLog?: JobLog) => void;
}

export const TriggerJobModal: React.FC<TriggerJobModalProps> = ({ open, job, onClose, onTriggered }) => {
  const { connectionId, executorMap, locale } = useWorkbench();
  const isEn = locale === 'en';
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const executor = job ? executorMap[job.jobGroup] : undefined;
  const onlineNodes = executor?.registryList || [];

  useEffect(() => {
    if (open && job) {
      form.setFieldsValue({
        executorParam: job.executorParam || '',
        addressList: undefined,
        openLiveLog: true,
      });
    }
  }, [open, job, form]);

  const handleOk = async () => {
    if (!job) return;
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      let baselineLogId = 0;
      if (values.openLiveLog) {
        try {
          const prev = await invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
            connectionId,
            jobGroup: job.jobGroup,
            jobId: job.id,
            start: 0,
            length: 3,
          });
          for (const item of prev.items || []) {
            if (item.id > baselineLogId) baselineLogId = item.id;
          }
        } catch {
          // Best-effort baseline capture.
        }
      }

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

      let foundLog: JobLog | undefined;
      if (values.openLiveLog) {
        for (let attempt = 0; attempt < 6; attempt += 1) {
          await new Promise((r) => window.setTimeout(r, 700));
          try {
            const logs = await invokeRPC<PageResult<JobLog>>('xxljob/logs/list', {
              connectionId,
              jobGroup: job.jobGroup,
              jobId: job.id,
              start: 0,
              length: 5,
            });
            const candidate = (logs.items || []).find((item) => item.id > baselineLogId);
            if (candidate) {
              foundLog = candidate;
              break;
            }
          } catch {
            // Keep retrying briefly.
          }
        }
      }
      onTriggered(foundLog);
      onClose();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={isEn ? `Trigger Job #${job?.id ?? ''}` : `执行一次 #${job?.id ?? ''}`}
      confirmLoading={submitting}
      okText={isEn ? 'Trigger Now' : '立即执行'}
      cancelText={isEn ? 'Cancel' : '取消'}
      onOk={() => void handleOk()}
      onCancel={onClose}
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

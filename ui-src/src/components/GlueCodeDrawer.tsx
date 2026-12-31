import React, { useEffect, useState } from 'react';
import { Button, Drawer, Form, Input, Space, Tag, Typography, message } from 'antd';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { GlueCodeInfo, JobInfo } from '../types/xxljob';

interface GlueCodeDrawerProps {
  open: boolean;
  job: JobInfo | null;
  onClose: () => void;
  onSaved: () => void;
}

export const GlueCodeDrawer: React.FC<GlueCodeDrawerProps> = ({ open, job, onClose, onSaved }) => {
  const { connectionId, locale } = useWorkbench();
  const isEn = locale === 'en';
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState<GlueCodeInfo | null>(null);

  useEffect(() => {
    if (!open || !job || !connectionId) return;
    setLoading(true);
    invokeRPC<GlueCodeInfo>('xxljob/glue/get', {
      connectionId,
      jobId: job.id,
      jobGroup: job.jobGroup,
    })
      .then((res) => {
        setMeta(res);
        form.setFieldsValue({
          glueSource: res.glueSource || '',
          glueRemark: '',
        });
      })
      .catch((err) => {
        message.error(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoading(false));
  }, [open, job, connectionId, form]);

  const handleSave = async () => {
    if (!job) return;
    try {
      const values = await form.validateFields();
      setSaving(true);
      await invokeRPC('xxljob/glue/save', {
        connectionId,
        jobId: job.id,
        glueSource: values.glueSource || '',
        glueRemark: values.glueRemark || '',
      });
      message.success(isEn ? 'GLUE code saved' : 'GLUE 代码已保存');
      onSaved();
      onClose();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(900px, 94vw)"
      destroyOnClose
      title={
        <Space>
          <span>{isEn ? `GLUE Code #${job?.id ?? ''}` : `GLUE 代码 #${job?.id ?? ''}`}</span>
          {job && <Tag color="blue">{job.glueType}</Tag>}
        </Space>
      }
      extra={
        <Space>
          <Button onClick={onClose}>{isEn ? 'Cancel' : '取消'}</Button>
          <Button type="primary" loading={saving} disabled={loading} onClick={() => void handleSave()}>
            {isEn ? 'Save Revision' : '保存版本'}
          </Button>
        </Space>
      }
    >
      {meta && (
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 12 }}>
          {`${meta.jobDesc}${meta.glueUpdatetime ? ` · ${isEn ? 'Updated' : '上次更新'}: ${meta.glueUpdatetime}` : ''}`}
        </Typography.Paragraph>
      )}
      <Form form={form} layout="vertical">
        <Form.Item name="glueSource" label={isEn ? 'Source Code' : '源码'}>
          <Input.TextArea rows={20} className="xj-code-editor" spellCheck={false} />
        </Form.Item>
        <Form.Item
          name="glueRemark"
          label={isEn ? 'Revision Remark' : '源码备注'}
          rules={[{ required: true, message: isEn ? 'Please enter a remark' : '请填写源码变更备注' }]}
        >
          <Input placeholder={isEn ? 'Describe this change' : '例如：调整超时与重试逻辑'} />
        </Form.Item>
      </Form>
    </Drawer>
  );
};

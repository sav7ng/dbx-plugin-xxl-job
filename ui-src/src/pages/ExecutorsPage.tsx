import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  ScheduleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { NodeCountTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobGroup, PageResult } from '../types/xxljob';
import { compareNumber, compareText } from '../utils/sort';
import { formatAddressType } from '../utils/xxljobEnums';

export const ExecutorsPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    refreshTick,
    reloadMeta,
    setPendingJobFilter,
    isPinned,
    togglePin,
    unpinItem,
  } = useWorkbench();
  const isEn = locale === 'en';
  const navigate = useNavigate();

  const [appname, setAppname] = useState('');
  const [title, setTitle] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<JobGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JobGroup | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const addressType = Form.useWatch('addressType', form);

  const loadExecutors = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    try {
      const res = await invokeRPC<PageResult<JobGroup>>('xxljob/executors/list', {
        connectionId,
        appname,
        title,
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
  }, [connectionId, appname, title, page, pageSize]);

  useEffect(() => {
    void loadExecutors();
  }, [loadExecutors, refreshTick]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ addressType: 0 });
    setModalOpen(true);
  };

  const openEdit = (g: JobGroup) => {
    setEditing(g);
    form.setFieldsValue({
      appname: g.appname,
      title: g.title,
      addressType: g.addressType,
      addressList: g.addressList || '',
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      if (editing) {
        await invokeRPC('xxljob/executors/update', { connectionId, id: editing.id, ...values });
        message.success(isEn ? 'Executor updated' : '执行器已更新');
      } else {
        await invokeRPC('xxljob/executors/create', { connectionId, ...values });
        message.success(isEn ? 'Executor created' : '执行器已创建');
      }
      setModalOpen(false);
      void loadExecutors();
      void reloadMeta();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await invokeRPC('xxljob/executors/delete', { connectionId, id });
      unpinItem('executor', String(id));
      message.success(isEn ? 'Executor deleted' : '执行器已删除');
      void loadExecutors();
      void reloadMeta();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navExecutors}
        subtitle={isEn ? 'Manage executor AppNames, registration modes, and online nodes.' : '管理执行器 AppName、自动/手动注册方式及在线机器地址。'}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            {isEn ? 'New Executor' : '新建执行器'}
          </Button>
        }
      />

      <FilterToolbar>
        <Input
          allowClear
          style={{ width: 200 }}
          placeholder="AppName"
          value={appname}
          onChange={(e) => setAppname(e.target.value)}
          onPressEnter={() => setPage(1)}
        />
        <Input
          allowClear
          style={{ width: 200 }}
          placeholder={isEn ? 'Title' : '执行器名称'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onPressEnter={() => setPage(1)}
        />
        <Button icon={<SearchOutlined />} onClick={() => { setPage(1); void loadExecutors(); }}>
          {t.search}
        </Button>
        <Button onClick={() => { setAppname(''); setTitle(''); setPage(1); }}>{t.reset}</Button>
      </FilterToolbar>

      <Table<JobGroup>
        rowKey="id"
        loading={loading}
        dataSource={items}
        scroll={{ x: 1160 }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (n) => (isEn ? `${n} executors` : `共 ${n} 条`),
          onChange: (p, ps) => {
            setPage(p);
            setPageSize(ps);
          },
        }}
        columns={[
          { title: 'ID', dataIndex: 'id', width: 82, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
          {
            title: 'AppName',
            dataIndex: 'appname',
            width: 260,
            ellipsis: { showTitle: false },
            sorter: (a, b) => compareText(a.appname, b.appname),
            render: (v: string) => (
              <Tooltip title={v}>
                <span className="xj-code-pill mono-text">{v}</span>
              </Tooltip>
            ),
          },
          {
            title: isEn ? 'Title' : '名称',
            dataIndex: 'title',
            width: 170,
            ellipsis: true,
            sorter: (a, b) => compareText(a.title, b.title),
          },
          {
            title: isEn ? 'Mode' : '注册方式',
            dataIndex: 'addressType',
            width: 108,
            render: (v: number) => <Tag color={v === 0 ? 'blue' : 'default'} style={{ margin: 0 }}>{formatAddressType(v, locale)}</Tag>,
          },
          {
            title: isEn ? 'Online Nodes' : '在线机器地址',
            width: 368,
            render: (_, r) => (
              <Space size={[6, 4]} wrap>
                <NodeCountTag count={r.onlineCount} locale={locale} />
                {(r.registryList || []).map((addr) => (
                  <Tag key={addr} className="mono-text" style={{ margin: 0, fontSize: 11.5 }}>
                    {addr}
                  </Tag>
                ))}
              </Space>
            ),
          },
          {
            title: t.actions,
            width: 164,
            fixed: 'right',
            render: (_, r) => {
              const execPinned = isPinned('executor', String(r.id));
              return (
                <TableActionGroup>
                  <TableActionButton
                    icon={<ScheduleOutlined />}
                    tone="primary"
                    tooltip={isEn ? 'View jobs' : '查看下属任务'}
                    onClick={() => {
                      setPendingJobFilter({ jobGroup: r.id });
                      navigate('/jobs');
                    }}
                  />
                  <TableActionButton
                    icon={execPinned ? <PushpinFilled /> : <PushpinOutlined />}
                    tone={execPinned ? 'warning' : 'default'}
                    tooltip={execPinned ? (isEn ? 'Unpin from sidebar' : '取消侧栏置顶') : (isEn ? 'Pin to sidebar' : '置顶到侧栏')}
                    onClick={() => {
                      const nowPinned = togglePin({
                        kind: 'executor',
                        key: String(r.id),
                        label: r.title || r.appname || `#${r.id}`,
                        subtitle: r.appname,
                      });
                      message.success(
                        nowPinned
                          ? (isEn ? `Pinned "${r.title}" to sidebar` : `已置顶执行器「${r.title}」`)
                          : (isEn ? `Unpinned "${r.title}"` : `已取消置顶「${r.title}」`),
                      );
                    }}
                  />
                  <TableActionButton icon={<EditOutlined />} tooltip={t.edit} onClick={() => openEdit(r)} />
                  <Popconfirm
                    title={isEn ? `Delete executor ${r.title}?` : `确认删除执行器「${r.title}」？`}
                    onConfirm={() => void handleDelete(r.id)}
                  >
                    <TableActionButton icon={<DeleteOutlined />} tone="danger" tooltip={t.delete} />
                  </Popconfirm>
                </TableActionGroup>
              );
            },
          },
        ]}
      />

      <Modal
        open={modalOpen}
        title={editing ? (isEn ? `Edit Executor #${editing.id}` : `编辑执行器 #${editing.id}`) : (isEn ? 'Create Executor' : '新建执行器')}
        confirmLoading={saving}
        okText={t.save}
        cancelText={t.cancel}
        onOk={() => void handleSave()}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="appname" label="AppName" rules={[{ required: true, message: isEn ? 'Required' : '请输入 AppName' }]}>
            <Input className="mono-text" placeholder="xxl-job-executor-sample" />
          </Form.Item>
          <Form.Item name="title" label={isEn ? 'Title' : '名称'} rules={[{ required: true, message: isEn ? 'Required' : '请输入执行器名称' }]}>
            <Input placeholder={isEn ? 'Sample Executor' : '示例执行器'} />
          </Form.Item>
          <Form.Item name="addressType" label={isEn ? 'Registration Type' : '注册方式'}>
            <Radio.Group>
              <Radio value={0}>{isEn ? 'Auto Register' : '自动注册'}</Radio>
              <Radio value={1}>{isEn ? 'Manual Entry' : '手动录入'}</Radio>
            </Radio.Group>
          </Form.Item>
          {addressType === 1 && (
            <Form.Item
              name="addressList"
              label={isEn ? 'Executor Addresses' : '机器地址列表'}
              rules={[{ required: true, message: isEn ? 'Required in manual mode' : '手动录入模式必填' }]}
            >
              <Input.TextArea rows={3} className="mono-text" placeholder="http://10.0.0.1:9999,http://10.0.0.2:9999" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </Space>
  );
};

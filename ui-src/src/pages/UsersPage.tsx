import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobUser, PageResult } from '../types/xxljob';
import { compareNumber, compareText } from '../utils/sort';

export const UsersPage: React.FC = () => {
  const { connectionId, locale, t, executors, executorMap, refreshTick } = useWorkbench();
  const isEn = locale === 'en';

  const [username, setUsername] = useState('');
  const [role, setRole] = useState<number>(-1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<JobUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [permError, setPermError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JobUser | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const formRole = Form.useWatch('role', form);

  const loadUsers = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    setPermError('');
    try {
      const res = await invokeRPC<PageResult<JobUser>>('xxljob/users/list', {
        connectionId,
        username,
        role,
        start: (page - 1) * pageSize,
        length: pageSize,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('权限') || msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('admin')) {
        setPermError(msg);
      } else {
        message.error(msg);
      }
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [connectionId, username, role, page, pageSize]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers, refreshTick]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ role: 0, permissionIds: [] });
    setModalOpen(true);
  };

  const openEdit = (u: JobUser) => {
    setEditing(u);
    const permIds = (u.permission || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => n > 0);
    form.setFieldsValue({
      username: u.username,
      password: '',
      role: u.role,
      permissionIds: permIds,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const permission = Array.isArray(values.permissionIds) ? values.permissionIds.join(',') : '';
      if (editing) {
        await invokeRPC('xxljob/users/update', {
          connectionId,
          id: editing.id,
          username: values.username,
          password: values.password || '',
          role: values.role,
          permission,
        });
        message.success(isEn ? 'User updated' : '用户已更新');
      } else {
        await invokeRPC('xxljob/users/create', {
          connectionId,
          username: values.username,
          password: values.password,
          role: values.role,
          permission,
        });
        message.success(isEn ? 'User created' : '用户已创建');
      }
      setModalOpen(false);
      void loadUsers();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await invokeRPC('xxljob/users/delete', { connectionId, id });
      message.success(isEn ? 'User deleted' : '用户已删除');
      void loadUsers();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navUsers}
        subtitle={isEn ? 'Manage XXL-JOB Admin users and executor group permissions (admin role required).' : '管理调度中心账号与执行器权限（仅管理员账号可操作）。'}
        extra={
          !permError && (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              {isEn ? 'New User' : '新建用户'}
            </Button>
          )
        }
      />

      {permError ? (
        <Alert
          type="warning"
          showIcon
          message={isEn ? 'Administrator permission required' : '需要管理员权限'}
          description={permError}
        />
      ) : (
        <>
          <FilterToolbar>
            <Input
              allowClear
              style={{ width: 200 }}
              placeholder={isEn ? 'Username' : '用户名'}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onPressEnter={() => setPage(1)}
            />
            <Select
              style={{ width: 130 }}
              value={role}
              onChange={(v) => { setRole(v); setPage(1); }}
              options={[
                { value: -1, label: t.all },
                { value: 1, label: isEn ? 'Admin' : '管理员' },
                { value: 0, label: isEn ? 'User' : '普通用户' },
              ]}
            />
            <Button icon={<SearchOutlined />} onClick={() => { setPage(1); void loadUsers(); }}>
              {t.search}
            </Button>
            <Button onClick={() => { setUsername(''); setRole(-1); setPage(1); }}>{t.reset}</Button>
          </FilterToolbar>

          <Table<JobUser>
            rowKey="id"
            loading={loading}
            dataSource={items}
            scroll={{ x: 780 }}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              onChange: (p, ps) => {
                setPage(p);
                setPageSize(ps);
              },
            }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 82, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: isEn ? 'Username' : '账号', dataIndex: 'username', width: 180, ellipsis: true, sorter: (a, b) => compareText(a.username, b.username) },
              {
                title: isEn ? 'Role' : '角色',
                dataIndex: 'role',
                width: 112,
                render: (v: number) => (
                  <Tag color={v === 1 ? 'blue' : 'default'} style={{ margin: 0 }}>
                    {v === 1 ? (isEn ? 'Admin' : '管理员') : (isEn ? 'User' : '普通用户')}
                  </Tag>
                ),
              },
              {
                title: isEn ? 'Executor Permissions' : '执行器权限',
                render: (_, r) => {
                  if (r.role === 1) return <Tag color="success" style={{ margin: 0 }}>{isEn ? 'All Executors' : '全部执行器'}</Tag>;
                  const ids = (r.permission || '').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
                  if (ids.length === 0) return '-';
                  return (
                    <Space size={[6, 4]} wrap>
                      {ids.map((gid) => (
                        <Tag key={gid} style={{ margin: 0 }}>{executorMap[gid]?.title || `#${gid}`}</Tag>
                      ))}
                    </Space>
                  );
                },
              },
              {
                title: t.actions,
                width: 100,
                fixed: 'right',
                render: (_, r) => (
                  <TableActionGroup>
                    <TableActionButton icon={<EditOutlined />} tooltip={t.edit} onClick={() => openEdit(r)} />
                    <Popconfirm
                      title={isEn ? `Delete user ${r.username}?` : `确认删除用户「${r.username}」？`}
                      onConfirm={() => void handleDelete(r.id)}
                    >
                      <TableActionButton icon={<DeleteOutlined />} tone="danger" tooltip={t.delete} />
                    </Popconfirm>
                  </TableActionGroup>
                ),
              },
            ]}
          />
        </>
      )}

      <Modal
        open={modalOpen}
        title={editing ? (isEn ? `Edit User #${editing.id}` : `编辑用户 #${editing.id}`) : (isEn ? 'Create User' : '新建用户')}
        confirmLoading={saving}
        okText={t.save}
        cancelText={t.cancel}
        onOk={() => void handleSave()}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="username" label={isEn ? 'Username' : '账号'} rules={[{ required: true }]}>
            <Input disabled={Boolean(editing)} />
          </Form.Item>
          <Form.Item
            name="password"
            label={isEn ? 'Password' : '密码'}
            rules={editing ? [] : [{ required: true, message: isEn ? 'Required for new user' : '新建用户必填密码' }]}
          >
            <Input.Password placeholder={editing ? (isEn ? 'Leave blank to keep unchanged' : '留空表示不修改密码') : ''} />
          </Form.Item>
          <Form.Item name="role" label={isEn ? 'Role' : '角色'}>
            <Radio.Group>
              <Radio value={0}>{isEn ? 'Normal User' : '普通用户'}</Radio>
              <Radio value={1}>{isEn ? 'Administrator' : '管理员'}</Radio>
            </Radio.Group>
          </Form.Item>
          {formRole === 0 && (
            <Form.Item name="permissionIds" label={isEn ? 'Permitted Executors' : '授权执行器'}>
              <Select
                mode="multiple"
                options={executors.map((g) => ({ value: g.id, label: `${g.title} (${g.appname})` }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </Space>
  );
};

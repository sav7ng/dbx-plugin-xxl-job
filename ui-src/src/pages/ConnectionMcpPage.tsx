import React, { useState } from 'react';
import { Alert, Badge, Button, Card, Descriptions, Input, Space, Table, Tag, Tooltip, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { PageHeader } from '../components/PageHeader';
import { useWorkbench } from '../context/WorkbenchContext';
import { compareRank, compareText } from '../utils/sort';
import { formatMcpAccess, formatMcpToolset } from '../utils/xxljobEnums';

const ACCESS_RANK: Record<string, number> = { read: 1, write: 2, full: 3 };

interface McpToolRow {
  toolset: string;
  name: string;
  access: 'read' | 'write' | 'full';
  descZh: string;
  descEn: string;
}

const MCP_TOOLS: McpToolRow[] = [
  { toolset: 'dashboard', name: 'get_dashboard_overview', access: 'read', descZh: '集群概览 KPI、执行器在线状态与近期异常/运行中日志', descEn: 'Cluster overview KPIs, executor health, and recent logs' },
  { toolset: 'dashboard', name: 'get_chart_info', access: 'read', descZh: '指定时间范围的调度趋势统计 (/chartInfo)', descEn: 'Time-series trigger metrics (/chartInfo)' },
  { toolset: 'executors', name: 'list_executors', access: 'read', descZh: '查询执行器列表及在线节点地址', descEn: 'List executor groups and online nodes' },
  { toolset: 'executors', name: 'get_executor', access: 'read', descZh: '按 ID 查询单个执行器详情', descEn: 'Get single executor group by ID' },
  { toolset: 'executors', name: 'check_executor_health', access: 'read', descZh: '【编排原语】按 appname/ID 校验在线节点数 >= 阈值（发版门禁）', descEn: '[Orchestration] Verify executor online node count >= threshold' },
  { toolset: 'executors', name: 'create_executor', access: 'write', descZh: '新建执行器组', descEn: 'Create executor group' },
  { toolset: 'executors', name: 'update_executor', access: 'write', descZh: '更新执行器配置', descEn: 'Update executor group' },
  { toolset: 'executors', name: 'delete_executor', access: 'full', descZh: '删除执行器组（高危）', descEn: 'Delete executor group (destructive)' },
  { toolset: 'jobs', name: 'list_jobs', access: 'read', descZh: '分页/条件查询任务列表', descEn: 'List scheduled jobs with filters' },
  { toolset: 'jobs', name: 'get_next_trigger_time', access: 'read', descZh: '校验调度表达式并预览未来 5 次执行时间', descEn: 'Validate schedule and preview next 5 runs' },
  { toolset: 'jobs', name: 'create_job', access: 'write', descZh: '创建新任务', descEn: 'Create a scheduled job' },
  { toolset: 'jobs', name: 'update_job', access: 'write', descZh: '更新任务配置（自动与现有定义合并）', descEn: 'Update job (merges omitted fields)' },
  { toolset: 'jobs', name: 'upsert_job', access: 'write', descZh: '【编排原语】按 jobGroup + Handler/描述幂等创建或更新任务', descEn: '[Orchestration] Idempotent create/update job by group + handler/desc' },
  { toolset: 'jobs', name: 'start_job', access: 'write', descZh: '启动任务调度', descEn: 'Start job scheduling' },
  { toolset: 'jobs', name: 'stop_job', access: 'write', descZh: '停止任务调度', descEn: 'Stop job scheduling' },
  { toolset: 'jobs', name: 'trigger_job', access: 'write', descZh: '立即触发任务一次（支持覆盖参数与指定地址）', descEn: 'Trigger job once with optional overrides' },
  { toolset: 'jobs', name: 'batch_job_action', access: 'write', descZh: '【编排原语】批量启停任务并返回 previousStates 回滚快照', descEn: '[Orchestration] Batch start/stop jobs returning rollback snapshots' },
  { toolset: 'jobs', name: 'delete_job', access: 'full', descZh: '永久删除任务（高危）', descEn: 'Delete job permanently (destructive)' },
  { toolset: 'logs', name: 'list_logs', access: 'read', descZh: '分页查询调度日志', descEn: 'Query execution logs' },
  { toolset: 'logs', name: 'get_log_detail', access: 'read', descZh: '增量拉取远程执行器详细日志 (/joblog/logDetailCat)', descEn: 'Incremental remote log tailing' },
  { toolset: 'logs', name: 'list_jobs_by_group', access: 'read', descZh: '按执行器获取任务选项列表', descEn: 'List job options by executor group' },
  { toolset: 'logs', name: 'trigger_and_wait', access: 'write', descZh: '【编排原语】触发任务并轮询等待终态，返回耗时与日志尾部', descEn: '[Orchestration] Trigger job and poll until completion/timeout' },
  { toolset: 'logs', name: 'kill_log', access: 'write', descZh: '终止正在运行的任务实例', descEn: 'Kill running task execution' },
  { toolset: 'logs', name: 'clear_log', access: 'full', descZh: '按 9 档策略清理历史调度日志（高危）', descEn: 'Clear historical logs (destructive)' },
  { toolset: 'glue', name: 'save_glue_code', access: 'write', descZh: '保存 GLUE 模式任务源码与版本备注', descEn: 'Save GLUE source code and remark' },
  { toolset: 'users', name: 'list_users', access: 'read', descZh: '查询用户列表与执行器权限（管理员）', descEn: 'List admin users and permissions' },
  { toolset: 'users', name: 'save_user', access: 'write', descZh: '新建或更新用户角色与权限（管理员）', descEn: 'Create or update user and permissions' },
];

export const ConnectionMcpPage: React.FC = () => {
  const { locale, t, status, statusError, relogin } = useWorkbench();
  const isEn = locale === 'en';
  const [keyword, setKeyword] = useState('');
  const [reloading, setReloading] = useState(false);

  const handleRelogin = async () => {
    setReloading(true);
    try {
      await relogin();
      message.success(isEn ? 'Session refreshed' : 'XXL-JOB 会话已刷新');
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setReloading(false);
    }
  };

  const filtered = MCP_TOOLS.filter((item) => {
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.toolset.toLowerCase().includes(q) ||
      formatMcpToolset(item.toolset, locale).toLowerCase().includes(q) ||
      item.descZh.toLowerCase().includes(q) ||
      item.descEn.toLowerCase().includes(q)
    );
  });

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navMcp}
        extra={
          <Button icon={<ReloadOutlined spin={reloading} />} onClick={() => void handleRelogin()}>
            {t.relogin}
          </Button>
        }
      />

      {statusError && <Alert type="error" showIcon message={statusError} />}

      <Card bordered title={isEn ? 'Connection Diagnostics' : '连接健康诊断'}>
        <Descriptions
          bordered
          size="small"
          column={2}
          className={`xj-detail-descriptions xj-detail-descriptions--wide${isEn ? ' xj-detail-descriptions--en' : ''}`}
        >
          <Descriptions.Item label={isEn ? 'XXL-JOB Base URL' : '调度中心地址'}>
            <span className="mono-text">{status?.baseUrl || '-'}</span>
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Authenticated User' : '当前账号'}>
            {status?.username || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Auth Mode / Login Route' : '认证方式 / 登录路由'}>
            <span className="mono-text">{`${status?.authMode || '-'} · ${status?.loginPath || '-'}`}</span>
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Session State' : '会话状态'}>
            <Badge
              status={status?.connected ? 'success' : 'error'}
              text={status?.connected ? (isEn ? `Connected (${status.connectedAt})` : `已连接（${status.connectedAt}）`) : (status?.lastError || (isEn ? 'Disconnected' : '未连接'))}
            />
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card
        bordered
        title={isEn ? 'Exposed DBX MCP Tools (27)' : 'DBX MCP 暴露工具清单（共 27 个）'}
        extra={<Input.Search allowClear style={{ width: 240 }} placeholder={t.search} onChange={(e) => setKeyword(e.target.value)} />}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          message={
            isEn
              ? 'External AI clients and the future Release Manager plugin invoke these tools as dbx_xxljob__<tool_name>. Release orchestration primitives: check_executor_health (pre/post-release gate), upsert_job (idempotent sync), batch_job_action (pause/resume with rollback snapshots), and trigger_and_wait (sync execution).'
              : '外部 AI 及后续发版编排 Manager 插件通过 dbx_xxljob__<工具名> 调用。面向自动化发版的 4 个核心编排原语：check_executor_health（执行器上线门禁）、upsert_job（任务幂等同步）、batch_job_action（批量启停并返回 previousStates 快照）、trigger_and_wait（触发并等待终态返回日志尾部）。'
          }
        />
        <Table<McpToolRow>
          rowKey="name"
          size="middle"
          dataSource={filtered}
          scroll={{ x: 960 }}
          pagination={{ pageSize: 30 }}
          columns={[
            {
              title: isEn ? 'Toolset' : '工具集',
              dataIndex: 'toolset',
              width: 120,
              sorter: (a, b) => compareText(formatMcpToolset(a.toolset, locale), formatMcpToolset(b.toolset, locale)),
              render: (v) => <Tag style={{ margin: 0 }}>{formatMcpToolset(v, locale)}</Tag>,
            },
            {
              title: isEn ? 'External MCP Tool Name' : '外部 MCP 工具名',
              dataIndex: 'name',
              width: 300,
              ellipsis: { showTitle: false },
              sorter: (a, b) => compareText(a.name, b.name),
              render: (v: string) => {
                const fullName = `dbx_xxljob__${v}`;
                return (
                  <Tooltip title={fullName}>
                    <span className="xj-code-pill mono-text">{fullName}</span>
                  </Tooltip>
                );
              },
            },
            {
              title: isEn ? 'Access' : '权限级别',
              dataIndex: 'access',
              width: 100,
              sorter: (a, b) => compareRank(ACCESS_RANK)(a.access, b.access),
              render: (v: McpToolRow['access']) => (
                <Tag color={v === 'read' ? 'green' : v === 'write' ? 'blue' : 'red'} style={{ margin: 0 }}>{formatMcpAccess(v, locale)}</Tag>
              ),
            },
            {
              title: isEn ? 'Description' : '说明',
              render: (_, r) => (isEn ? r.descEn : r.descZh),
            },
          ]}
        />
      </Card>
    </Space>
  );
};

import React from 'react';
import { Tag } from 'antd';

export const TriggerStatusTag: React.FC<{ status?: number; locale?: string }> = ({ status, locale }) => {
  const running = status === 1;
  return (
    <Tag
      color={running ? 'success' : 'default'}
      style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}
    >
      <span className="xj-status-dot" style={{ background: running ? '#10b981' : '#94a3b8' }} />
      <span>{running ? (locale === 'en' ? 'RUNNING' : '运行中') : (locale === 'en' ? 'STOPPED' : '已停止')}</span>
    </Tag>
  );
};

export const ExecCodeTag: React.FC<{ code?: number; locale?: string }> = ({ code, locale }) => {
  const c = code ?? 0;
  let color: string = 'default';
  let dot = '#94a3b8';
  let label = locale === 'en' ? 'Pending' : '进行中';

  if (c === 200) {
    color = 'success';
    dot = '#10b981';
    label = locale === 'en' ? 'Success' : '成功';
  } else if (c === 500 || c === 502 || (c !== 0 && c !== 200)) {
    color = 'error';
    dot = '#ef4444';
    label = c === 502 ? (locale === 'en' ? 'Timeout' : '超时') : (locale === 'en' ? `Fail (${c})` : `失败 (${c})`);
  }

  return (
    <Tag
      color={color}
      style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}
    >
      <span className="xj-status-dot" style={{ background: dot }} />
      <span>{label}</span>
    </Tag>
  );
};

export const NodeCountTag: React.FC<{ count: number; locale?: string }> = ({ count, locale }) => {
  const online = count > 0;
  return (
    <Tag
      color={online ? 'success' : 'warning'}
      style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}
    >
      <span className="xj-status-dot" style={{ background: online ? '#10b981' : '#f59e0b' }} />
      <span className="tabular-nums">
        {online
          ? (locale === 'en' ? `${count} online` : `在线 ${count}`)
          : (locale === 'en' ? 'Offline' : '无在线节点')}
      </span>
    </Tag>
  );
};

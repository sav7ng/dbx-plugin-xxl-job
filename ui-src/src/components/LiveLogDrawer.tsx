import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Drawer, Flex, Popconfirm, Space, Switch, Tag, Typography, message } from 'antd';
import {
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { copyText, invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { JobLog, LogResult } from '../types/xxljob';
import { ExecCodeTag } from './StatusTag';

interface LiveLogDrawerProps {
  open: boolean;
  log: JobLog | null;
  onClose: () => void;
  onKilled?: () => void;
}

export const LiveLogDrawer: React.FC<LiveLogDrawerProps> = ({ open, log, onClose, onKilled }) => {
  const { connectionId, locale } = useWorkbench();
  const isEn = locale === 'en';
  const [content, setContent] = useState('');
  const [nextLine, setNextLine] = useState(1);
  const [isEnd, setIsEnd] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const terminalRef = useRef<HTMLPreElement | null>(null);
  const lineRef = useRef(1);
  const endRef = useRef(false);

  const fetchChunk = useCallback(async (reset = false) => {
    if (!log || !connectionId) return;
    if (!reset && endRef.current) return;
    const fromLine = reset ? 1 : lineRef.current;
    setLoading(true);
    try {
      const triggerMs = log.triggerTime && dayjs(log.triggerTime).isValid()
        ? dayjs(log.triggerTime).valueOf()
        : 0;
      const res = await invokeRPC<LogResult>('xxljob/logs/detailCat', {
        connectionId,
        logId: log.id,
        fromLineNum: fromLine,
        executorAddress: log.executorAddress || '',
        triggerTime: triggerMs,
      });
      setError('');
      if (reset) {
        setContent(res.logContent || '');
      } else if (res.logContent) {
        setContent((prev) => prev + res.logContent);
      }
      const next = res.toLineNum >= fromLine ? res.toLineNum + 1 : fromLine;
      lineRef.current = next;
      setNextLine(next);
      endRef.current = Boolean(res.isEnd);
      setIsEnd(Boolean(res.isEnd));
      window.requestAnimationFrame(() => {
        if (terminalRef.current) {
          terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      endRef.current = true;
      setIsEnd(true);
    } finally {
      setLoading(false);
    }
  }, [log, connectionId]);

  useEffect(() => {
    if (!open || !log) return;
    setContent('');
    setError('');
    lineRef.current = 1;
    endRef.current = false;
    setNextLine(1);
    setIsEnd(false);
    setAutoFollow(true);
    void fetchChunk(true);
  }, [open, log, fetchChunk]);

  useEffect(() => {
    if (!open || !log || !autoFollow || isEnd) return;
    const timer = window.setInterval(() => {
      void fetchChunk(false);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [open, log, autoFollow, isEnd, fetchChunk]);

  const handleCopy = async () => {
    const ok = await copyText(content);
    if (ok) message.success(isEn ? 'Log copied' : '日志已复制');
    else message.warning(isEn ? 'Copy failed' : '复制失败');
  };

  const handleDownload = () => {
    if (!log) return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xxl-job-log-${log.id}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleKill = async () => {
    if (!log) return;
    try {
      await invokeRPC('xxljob/logs/kill', { connectionId, id: log.id });
      message.success(isEn ? 'Kill signal sent' : '已发送终止任务指令');
      onKilled?.();
      void fetchChunk(false);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const isRunning = log && log.triggerCode === 200 && log.handleCode === 0 && !isEnd;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(920px, 94vw)"
      destroyOnClose
      title={
        <Space wrap size={8}>
          <span>{isEn ? `Live Execution Log #${log?.id ?? ''}` : `实时执行日志 #${log?.id ?? ''}`}</span>
          {isEnd ? (
            <Tag color="default">{isEn ? 'Completed' : '已结束'}</Tag>
          ) : (
            <Tag color="processing">{isEn ? 'Streaming' : '读取中'}</Tag>
          )}
          {log && <ExecCodeTag code={log.handleCode || (log.triggerCode !== 200 ? log.triggerCode : 0)} locale={locale} />}
        </Space>
      }
      extra={
        <Space size={8}>
          <Space size={4}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {isEn ? 'Follow' : '自动追尾'}
            </Typography.Text>
            <Switch size="small" checked={autoFollow} onChange={setAutoFollow} disabled={isEnd} />
          </Space>
          <Button icon={<ReloadOutlined spin={loading} />} onClick={() => void fetchChunk(false)}>
            {isEn ? 'Pull' : '拉取'}
          </Button>
          <Button icon={<CopyOutlined />} onClick={() => void handleCopy()} disabled={!content} />
          <Button icon={<DownloadOutlined />} onClick={handleDownload} disabled={!content} />
          {isRunning && (
            <Popconfirm
              title={isEn ? 'Terminate this running execution?' : '确认终止该正在运行的任务实例？'}
              onConfirm={() => void handleKill()}
            >
              <Button danger icon={<StopOutlined />}>
                {isEn ? 'Kill' : '终止'}
              </Button>
            </Popconfirm>
          )}
        </Space>
      }
    >
      <Flex vertical gap={10}>
        {log && (
          <Flex wrap gap={12} style={{ fontSize: 12, color: 'var(--xj-text-secondary)' }}>
            <span className="mono-text">{`Job #${log.jobId}`}</span>
            <span className="mono-text">{log.executorAddress || '-'}</span>
            <span className="tabular-nums">{log.triggerTime || '-'}</span>
            <span className="tabular-nums">{isEn ? `Next line: ${nextLine}` : `下次行号: ${nextLine}`}</span>
          </Flex>
        )}
        {error && (
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            {error}
          </Typography.Text>
        )}
        <pre ref={terminalRef} className="xj-log-terminal">
          {content || (loading ? (isEn ? 'Loading log from executor...' : '正在从执行器拉取日志...') : (isEn ? '(No log output yet)' : '（暂无日志输出）'))}
        </pre>
      </Flex>
    </Drawer>
  );
};

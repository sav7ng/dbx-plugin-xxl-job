import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Space,
  Spin,
  Typography,
  message,
} from 'antd';
import {
  ClockCircleOutlined,
  CopyOutlined,
  EditOutlined,
  FileTextOutlined,
  PushpinFilled,
  PushpinOutlined,
  ReloadOutlined,
  RocketOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { copyText } from '../bridge/dbx';
import { useWorkbench, type JobTarget } from '../context/WorkbenchContext';
import type { JobInfo } from '../types/xxljob';
import { describeSchedule } from '../utils/cronUtils';
import { fetchJobById } from '../utils/jobLookup';
import {
  BLOCK_STRATEGIES,
  GLUE_TYPES,
  MISFIRE_STRATEGIES,
  ROUTE_STRATEGIES,
  SCHEDULE_TYPES,
  formatEnumLabel,
} from '../utils/xxljobEnums';
import { CopyableId } from './CopyableId';
import { NextTriggerPopover } from './NextTriggerPopover';
import { TriggerStatusTag } from './StatusTag';

interface JobDetailDrawerProps {
  open: boolean;
  target: JobTarget | null;
  onClose: () => void;
  onTrigger: (job: JobInfo) => void;
  onEdit: (job: JobInfo) => void;
}

export const JobDetailDrawer: React.FC<JobDetailDrawerProps> = ({
  open,
  target,
  onClose,
  onTrigger,
  onEdit,
}) => {
  const {
    connectionId,
    locale,
    t,
    executorMap,
    isPinned,
    togglePin,
    unpinItem,
    setPendingLogFilter,
  } = useWorkbench();
  const isEn = locale === 'en';
  const navigate = useNavigate();

  const [job, setJob] = useState<JobInfo | null>(null);
  const [loading, setLoading] = useState(false);

  const loadJob = useCallback(async (tgt: JobTarget) => {
    setLoading(true);
    try {
      const found = await fetchJobById(connectionId, tgt.jobId, tgt.jobGroup, tgt.label);
      setJob(found);
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    if (!open || !target) {
      setJob(null);
      setLoading(false);
      return;
    }

    if (target.initialJob) {
      setJob(target.initialJob);
      setLoading(false);
      return;
    }

    let active = true;
    setJob(null);
    setLoading(true);
    void fetchJobById(connectionId, target.jobId, target.jobGroup, target.label).then((found) => {
      if (!active) return;
      setJob(found);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [open, target, connectionId]);

  const activeJobId = job?.id ?? target?.jobId;
  const jobPinned = activeJobId ? isPinned('job', String(activeJobId)) : false;

  const title = job
    ? `#${job.id} ${job.jobDesc}`
    : target
      ? `#${target.jobId}${target.label ? ` ${target.label}` : ''}`
      : '';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(880px, 92vw)"
      title={title}
      extra={
        target && (
          <Space>
            <Button
              icon={<ReloadOutlined spin={loading} />}
              onClick={() => void loadJob(target)}
              aria-label={t.refresh}
            />
            {job && (
              <>
                <Button
                  icon={jobPinned ? <PushpinFilled style={{ color: '#d97706' }} /> : <PushpinOutlined />}
                  onClick={() => {
                    const nowPinned = togglePin({
                      kind: 'job',
                      key: String(job.id),
                      label: job.jobDesc || `#${job.id}`,
                      jobGroup: job.jobGroup,
                      subtitle: job.executorHandler || job.glueType,
                    });
                    message.success(
                      nowPinned
                        ? (isEn ? 'Pinned job to sidebar' : '已将任务置顶到侧栏')
                        : (isEn ? 'Unpinned job' : '已取消置顶'),
                    );
                  }}
                >
                  {jobPinned ? (isEn ? 'Pinned' : '已置顶') : (isEn ? 'Pin' : '置顶')}
                </Button>
                <Button
                  icon={<FileTextOutlined />}
                  onClick={() => {
                    setPendingLogFilter({ jobGroup: job.jobGroup, jobId: job.id, logStatus: 0 });
                    onClose();
                    navigate('/logs');
                  }}
                >
                  {isEn ? 'Logs' : '日志'}
                </Button>
                <Button icon={<RocketOutlined />} onClick={() => onTrigger(job)}>
                  {isEn ? 'Trigger' : '执行一次'}
                </Button>
                <Button
                  type="primary"
                  icon={<EditOutlined />}
                  onClick={() => {
                    onClose();
                    onEdit(job);
                  }}
                >
                  {t.edit}
                </Button>
              </>
            )}
          </Space>
        )
      }
    >
      {loading && !job ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin />
        </div>
      ) : !job ? (
        <Alert
          type="warning"
          showIcon
          message={isEn ? 'Job not found' : '未找到该任务'}
          description={
            isEn
              ? `Job #${target?.jobId ?? ''} may have been deleted or moved on the server.`
              : `任务 #${target?.jobId ?? ''} 可能已在服务端被删除或无权限查看。`
          }
          action={
            jobPinned && target ? (
              <Button
                size="small"
                danger
                onClick={() => {
                  unpinItem('job', String(target.jobId));
                  message.success(isEn ? 'Unpinned job' : '已取消置顶');
                  onClose();
                }}
              >
                {isEn ? 'Unpin' : '取消置顶'}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Descriptions
          bordered
          size="small"
          column={2}
          className={`xj-detail-descriptions${isEn ? ' xj-detail-descriptions--en' : ''}`}
        >
          <Descriptions.Item label="ID">
            <CopyableId id={job.id} />
          </Descriptions.Item>
          <Descriptions.Item label={t.status}>
            <TriggerStatusTag status={job.triggerStatus} locale={locale} />
          </Descriptions.Item>
          <Descriptions.Item label={t.executor}>
            {(() => {
              const exec = executorMap[job.jobGroup];
              if (!exec) return `#${job.jobGroup}`;
              return (
                <Space direction="vertical" size={0}>
                  <span>{exec.title}</span>
                  {exec.appname && (
                    <Typography.Text type="secondary" className="mono-text" style={{ fontSize: 11.5 }}>
                      {exec.appname}
                    </Typography.Text>
                  )}
                </Space>
              );
            })()}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Author' : '负责人'}>
            {job.author || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Schedule Type' : '调度类型'}>
            {formatEnumLabel(SCHEDULE_TYPES, job.scheduleType, locale)}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Run Mode' : '运行模式'}>
            {formatEnumLabel(GLUE_TYPES, job.glueType, locale)}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Schedule Conf' : '调度配置'} span={2}>
            <Space direction="vertical" size={4} style={{ width: '100%' }}>
              <Space wrap size={8}>
                <span className="mono-text" style={{ fontWeight: 600 }}>{job.scheduleConf || '-'}</span>
                {job.scheduleConf && (
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() =>
                      void copyText(job.scheduleConf).then(
                        (ok) => ok && message.success(isEn ? 'Copied expression' : '已复制调度配置'),
                      )
                    }
                  />
                )}
                {job.scheduleType !== 'NONE' && job.scheduleConf && (
                  <NextTriggerPopover
                    scheduleType={job.scheduleType}
                    scheduleConf={job.scheduleConf}
                    title={`#${job.id}`}
                    trigger={['click']}
                    placement="bottomLeft"
                  >
                    <Button size="small" icon={<ClockCircleOutlined />}>
                      {isEn ? 'Next 5 runs' : '预览未来 5 次'}
                    </Button>
                  </NextTriggerPopover>
                )}
              </Space>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {describeSchedule(job.scheduleType, job.scheduleConf, locale)}
              </Typography.Text>
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="JobHandler" span={2}>
            {job.executorHandler ? (
              <Space size={6} style={{ alignItems: 'flex-start' }}>
                <span className="mono-text" style={{ overflowWrap: 'anywhere' }}>
                  {job.executorHandler}
                </span>
                <Button
                  type="text"
                  size="small"
                  icon={<CopyOutlined />}
                  aria-label={isEn ? 'Copy JobHandler' : '复制 JobHandler'}
                  onClick={() =>
                    void copyText(job.executorHandler).then(
                      (ok) => ok && message.success(isEn ? 'Copied JobHandler' : '已复制 JobHandler'),
                    )
                  }
                />
              </Space>
            ) : (
              '-'
            )}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Route Strategy' : '路由策略'}>
            {formatEnumLabel(ROUTE_STRATEGIES, job.executorRouteStrategy, locale)}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Block Strategy' : '阻塞策略'}>
            {formatEnumLabel(BLOCK_STRATEGIES, job.executorBlockStrategy, locale)}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Misfire Strategy' : '过期策略'}>
            {formatEnumLabel(MISFIRE_STRATEGIES, job.misfireStrategy, locale)}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Timeout / Retry' : '超时 / 重试'}>
            <span className="tabular-nums">{`${job.executorTimeout}s / ${job.executorFailRetryCount}`}</span>
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Child Job IDs' : '子任务 ID'} span={2}>
            <span className="mono-text">{job.childJobId || '-'}</span>
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Alarm Email' : '报警邮件'} span={2}>
            {job.alarmEmail || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Task Parameter' : '任务参数'} span={2}>
            {job.executorParam ? (
              <pre className="mono-text xj-detail-param-box">{job.executorParam}</pre>
            ) : (
              '-'
            )}
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Added At' : '创建时间'}>
            <span className="tabular-nums">{job.addTime || '-'}</span>
          </Descriptions.Item>
          <Descriptions.Item label={isEn ? 'Updated At' : '更新时间'}>
            <span className="tabular-nums">{job.updateTime || '-'}</span>
          </Descriptions.Item>
        </Descriptions>
      )}
    </Drawer>
  );
};

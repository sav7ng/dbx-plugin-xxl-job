import React, { useMemo, useState } from 'react';
import { Badge, Tooltip } from 'antd';
import {
  CloseOutlined,
  ClusterOutlined,
  DownOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  PushpinFilled,
  RightOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useWorkbench } from '../context/WorkbenchContext';

interface PinnedSidebarSectionProps {
  collapsed: boolean;
  onExpandSidebar?: () => void;
}

const PINNED_PANEL_KEY = 'xj:pinnedPanelOpen';

export const PinnedSidebarSection: React.FC<PinnedSidebarSectionProps> = ({
  collapsed,
  onExpandSidebar,
}) => {
  const {
    locale,
    pinnedItems,
    executorMap,
    unpinItem,
    setPendingJobFilter,
    setPendingLogFilter,
    openJobDetail,
    openTriggerJob,
  } = useWorkbench();
  const isEn = locale === 'en';
  const navigate = useNavigate();

  const [open, setOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(PINNED_PANEL_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const persistOpen = (next: boolean) => {
    try {
      window.localStorage.setItem(PINNED_PANEL_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      persistOpen(next);
      return next;
    });
  };

  const { pinnedExecutors, pinnedJobs } = useMemo(() => {
    return {
      pinnedExecutors: pinnedItems.filter((it) => it.kind === 'executor'),
      pinnedJobs: pinnedItems.filter((it) => it.kind === 'job'),
    };
  }, [pinnedItems]);

  if (pinnedItems.length === 0) return null;

  if (collapsed) {
    return (
      <div style={{ padding: '6px 0', display: 'flex', justifyContent: 'center' }}>
        <Tooltip
          placement="right"
          title={isEn ? `Pinned (${pinnedItems.length})` : `已置顶（${pinnedItems.length}）`}
        >
          <button
            type="button"
            className="xj-pin-collapsed-btn"
            onClick={() => {
              setOpen(true);
              persistOpen(true);
              onExpandSidebar?.();
            }}
            aria-label={isEn ? 'Expand Pinned items' : '展开已置顶项'}
          >
            <Badge count={pinnedItems.length} size="small" color="#f59e0b" offset={[2, -2]}>
              <PushpinFilled style={{ fontSize: 14, color: 'var(--xj-text-secondary)' }} />
            </Badge>
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <section className="xj-pin-section" aria-label={isEn ? 'Pinned items' : '已置顶'}>
      <button
        type="button"
        className="xj-pin-panel-header"
        onClick={toggleOpen}
        aria-expanded={open}
      >
        <span className="xj-pin-panel-title">
          <span>{isEn ? 'PINNED' : '已置顶'}</span>
          <span className="xj-pin-count-pill tabular-nums">{pinnedItems.length}</span>
        </span>
        {open ? (
          <DownOutlined style={{ fontSize: 9, color: 'var(--xj-text-tertiary)' }} />
        ) : (
          <RightOutlined style={{ fontSize: 9, color: 'var(--xj-text-tertiary)' }} />
        )}
      </button>

      {open && (
        <div className="xj-pin-body">
          {pinnedExecutors.map((item) => {
            const execId = Number(item.key);
            const liveExec = executorMap[execId];
            const displayLabel = liveExec?.title || item.label;
            const titleText = liveExec
              ? `${displayLabel} (${liveExec.appname} · ${isEn ? `${liveExec.onlineCount} online` : `在线 ${liveExec.onlineCount}`})`
              : item.subtitle
                ? `${displayLabel} (${item.subtitle})`
                : displayLabel;

            return (
              <div key={`executor:${item.key}`} className="xj-pin-row">
                <button
                  type="button"
                  className="xj-pin-link"
                  title={titleText}
                  onClick={() => {
                    setPendingJobFilter({
                      jobGroup: execId,
                      triggerStatus: -1,
                      jobDesc: '',
                      executorHandler: '',
                      author: '',
                    });
                    navigate('/jobs');
                  }}
                >
                  <ClusterOutlined className="xj-pin-icon xj-pin-icon--executor" />
                  <span className="xj-pin-label">{displayLabel}</span>
                </button>
                <span className="xj-pin-actions">
                  <Tooltip title={isEn ? 'Execution Logs' : '查看日志'}>
                    <button
                      type="button"
                      className="xj-pin-micro-btn xj-pin-micro-btn--log"
                      aria-label={isEn ? `Logs for ${displayLabel}` : `查看 ${displayLabel} 日志`}
                      onClick={() => {
                        setPendingLogFilter({ jobGroup: execId, jobId: 0, logStatus: 0 });
                        navigate('/logs');
                      }}
                    >
                      <FileTextOutlined />
                    </button>
                  </Tooltip>
                  <Tooltip title={isEn ? 'Unpin' : '取消置顶'}>
                    <button
                      type="button"
                      className="xj-pin-micro-btn xj-pin-micro-btn--danger"
                      aria-label={isEn ? `Unpin ${displayLabel}` : `取消置顶 ${displayLabel}`}
                      onClick={() => unpinItem('executor', item.key)}
                    >
                      <CloseOutlined />
                    </button>
                  </Tooltip>
                </span>
              </div>
            );
          })}

          {pinnedJobs.map((item) => {
            const jobId = Number(item.key);
            const execTitle = item.jobGroup ? executorMap[item.jobGroup]?.title : undefined;
            const titleText = `#${item.key} ${item.label}${item.subtitle ? ` · ${item.subtitle}` : ''}${execTitle ? ` (${execTitle})` : ''}`;

            return (
              <div key={`job:${item.key}`} className="xj-pin-row">
                <button
                  type="button"
                  className="xj-pin-link"
                  title={titleText}
                  onClick={() =>
                    openJobDetail({
                      jobId,
                      jobGroup: item.jobGroup,
                      label: item.label,
                    })
                  }
                >
                  <PushpinFilled className="xj-pin-icon xj-pin-icon--job" />
                  <span className="xj-pin-label">{item.label}</span>
                </button>
                <span className="xj-pin-actions">
                  <Tooltip title={isEn ? 'Trigger once' : '执行一次'}>
                    <button
                      type="button"
                      className="xj-pin-micro-btn xj-pin-micro-btn--run"
                      aria-label={isEn ? `Trigger ${item.label}` : `执行 ${item.label}`}
                      onClick={() =>
                        openTriggerJob({
                          jobId,
                          jobGroup: item.jobGroup,
                          label: item.label,
                        })
                      }
                    >
                      <PlayCircleOutlined />
                    </button>
                  </Tooltip>
                  <Tooltip title={isEn ? 'Execution Logs' : '查看日志'}>
                    <button
                      type="button"
                      className="xj-pin-micro-btn xj-pin-micro-btn--log"
                      aria-label={isEn ? `Logs for ${item.label}` : `查看 ${item.label} 日志`}
                      onClick={() => {
                        setPendingLogFilter({
                          jobGroup: item.jobGroup ?? 0,
                          jobId,
                          logStatus: 0,
                        });
                        navigate('/logs');
                      }}
                    >
                      <FileTextOutlined />
                    </button>
                  </Tooltip>
                  <Tooltip title={isEn ? 'Unpin' : '取消置顶'}>
                    <button
                      type="button"
                      className="xj-pin-micro-btn xj-pin-micro-btn--danger"
                      aria-label={isEn ? `Unpin ${item.label}` : `取消置顶 ${item.label}`}
                      onClick={() => unpinItem('job', item.key)}
                    >
                      <CloseOutlined />
                    </button>
                  </Tooltip>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

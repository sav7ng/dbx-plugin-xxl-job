import React, { useMemo } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/AdminLayout';
import { JobDetailDrawer } from './components/JobDetailDrawer';
import { JobFormDrawer } from './components/JobFormDrawer';
import { LiveLogDrawer } from './components/LiveLogDrawer';
import { TriggerJobModal } from './components/TriggerJobModal';
import { WorkbenchProvider, useWorkbench } from './context/WorkbenchContext';
import { ConnectionMcpPage } from './pages/ConnectionMcpPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExecutorsPage } from './pages/ExecutorsPage';
import { JobsPage } from './pages/JobsPage';
import { LogsPage } from './pages/LogsPage';
import { UsersPage } from './pages/UsersPage';
import { buildAdminTheme } from './theme/theme';

const ThemedShell: React.FC = () => {
  const {
    locale,
    isDark,
    themeMode,
    themeTokens,
    detailTarget,
    closeJobDetail,
    triggerTarget,
    openTriggerJob,
    closeTriggerJob,
    liveLogTarget,
    openLiveLog,
    closeLiveLog,
    editJobTarget,
    openEditJob,
    closeEditJob,
    triggerRefresh,
  } = useWorkbench();
  const antdTheme = useMemo(
    () => buildAdminTheme(isDark, themeMode === 'auto' ? themeTokens : undefined),
    [isDark, themeMode, themeTokens],
  );
  useMemo(() => {
    dayjs.locale(locale === 'en' ? 'en' : 'zh-cn');
  }, [locale]);

  return (
    <ConfigProvider locale={locale === 'en' ? enUS : zhCN} theme={antdTheme}>
      <AntdApp>
        <MemoryRouter>
          <Routes>
            <Route element={<AdminLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/jobs" element={<JobsPage />} />
              <Route path="/logs" element={<LogsPage />} />
              <Route path="/executors" element={<ExecutorsPage />} />
              <Route path="/users" element={<UsersPage />} />
              <Route path="/mcp" element={<ConnectionMcpPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          <JobDetailDrawer
            open={Boolean(detailTarget)}
            target={detailTarget}
            onClose={closeJobDetail}
            onTrigger={(job) =>
              openTriggerJob({
                jobId: job.id,
                jobGroup: job.jobGroup,
                label: job.jobDesc,
                initialJob: job,
              })
            }
            onEdit={(job) => openEditJob(job)}
          />
          <TriggerJobModal
            open={Boolean(triggerTarget)}
            target={triggerTarget}
            onClose={closeTriggerJob}
            onTriggered={(openedLog) => {
              if (openedLog) openLiveLog(openedLog);
            }}
          />
          <LiveLogDrawer
            open={Boolean(liveLogTarget)}
            log={liveLogTarget}
            onClose={closeLiveLog}
            onKilled={triggerRefresh}
          />
          <JobFormDrawer
            open={Boolean(editJobTarget)}
            mode="edit"
            initialJob={editJobTarget}
            onClose={closeEditJob}
            onSaved={triggerRefresh}
          />
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>
  );
};

export const App: React.FC = () => (
  <WorkbenchProvider>
    <ThemedShell />
  </WorkbenchProvider>
);

export default App;

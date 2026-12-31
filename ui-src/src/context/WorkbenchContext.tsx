import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { hasExplicitHostTheme, invokeRPC, readHostAppearance, storageGet, storageSet, waitForHost } from '../bridge/dbx';
import { getMessages, normalizeLocale } from '../i18n/messages';
import type { LocaleKey, Messages } from '../i18n/messages';
import type { ConnectionStatus, JobGroup, JobInfo, JobLog, PageResult } from '../types/xxljob';
import {
  isItemPinned,
  normalizePinnedItems,
  PINNED_STORAGE_KEY,
  removePinnedItem,
  togglePinnedItem,
  type PinnedItem,
  type PinnedItemInput,
  type PinnedItemKind,
} from '../utils/pinnedItems';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface PendingJobFilter {
  jobGroup?: number;
  triggerStatus?: number;
  jobDesc?: string;
  executorHandler?: string;
  author?: string;
}

export interface PendingLogFilter {
  jobGroup?: number;
  jobId?: number;
  logStatus?: number;
  autoOpenLogId?: number;
}

export interface JobTarget {
  jobId: number;
  jobGroup?: number;
  label?: string;
  initialJob?: JobInfo;
}

interface WorkbenchContextValue {
  ready: boolean;
  connectionId: string;
  connectionName: string;
  locale: LocaleKey;
  t: Messages;
  isDark: boolean;
  hostAppearance: 'light' | 'dark';
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  themeTokens: Record<string, string>;
  refreshTick: number;
  triggerRefresh: () => void;
  status: ConnectionStatus | null;
  statusError: string;
  executors: JobGroup[];
  executorMap: Record<number, JobGroup>;
  reloadMeta: () => Promise<void>;
  relogin: () => Promise<void>;
  pendingJobFilter: PendingJobFilter | null;
  setPendingJobFilter: (f: PendingJobFilter | null) => void;
  pendingLogFilter: PendingLogFilter | null;
  setPendingLogFilter: (f: PendingLogFilter | null) => void;
  detailTarget: JobTarget | null;
  openJobDetail: (target: JobTarget) => void;
  closeJobDetail: () => void;
  triggerTarget: JobTarget | null;
  openTriggerJob: (target: JobTarget) => void;
  closeTriggerJob: () => void;
  liveLogTarget: JobLog | null;
  openLiveLog: (log: JobLog) => void;
  closeLiveLog: () => void;
  editJobTarget: JobInfo | null;
  openEditJob: (job: JobInfo) => void;
  closeEditJob: () => void;
  pinnedItems: PinnedItem[];
  isPinned: (kind: PinnedItemKind, key: string) => boolean;
  togglePin: (item: PinnedItemInput) => boolean;
  unpinItem: (kind: PinnedItemKind, key: string) => void;
  remember: (key: string, value: unknown) => Promise<void>;
  recall: <T = unknown>(key: string) => Promise<T | null>;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [connectionId, setConnectionId] = useState('');
  const [connectionName, setConnectionName] = useState('XXL-JOB');
  const [locale, setLocale] = useState<LocaleKey>('zh-CN');
  const [hostAppearance, setHostAppearance] = useState<'light' | 'dark'>(() => readHostAppearance().appearance);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('auto');
  const [themeTokens, setThemeTokens] = useState<Record<string, string>>({});
  const isDark = themeMode === 'auto' ? hostAppearance === 'dark' : themeMode === 'dark';
  const [refreshTick, setRefreshTick] = useState(0);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [executors, setExecutors] = useState<JobGroup[]>([]);
  const [pendingJobFilter, setPendingJobFilter] = useState<PendingJobFilter | null>(null);
  const [pendingLogFilter, setPendingLogFilter] = useState<PendingLogFilter | null>(null);
  const [detailTarget, setDetailTarget] = useState<JobTarget | null>(null);
  const [triggerTarget, setTriggerTarget] = useState<JobTarget | null>(null);
  const [liveLogTarget, setLiveLogTarget] = useState<JobLog | null>(null);
  const [editJobTarget, setEditJobTarget] = useState<JobInfo | null>(null);
  const [pinnedItems, setPinnedItems] = useState<PinnedItem[]>([]);
  const pinnedItemsRef = useRef<PinnedItem[]>([]);

  const applyHostTheme = useCallback((explicit?: string | { appearance?: string; tokens?: Record<string, string> }) => {
    const resolved = readHostAppearance(explicit);
    setHostAppearance(resolved.appearance);
    if (resolved.tokens) setThemeTokens(resolved.tokens);
  }, []);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    void storageSet('global:themeMode', mode);
  }, []);

  useEffect(() => {
    const attr = isDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-xj-theme', attr);
    document.documentElement.style.colorScheme = attr;
  }, [isDark]);

  useEffect(() => {
    let mounted = true;
    void storageGet<ThemeMode>('global:themeMode').then((saved) => {
      if (!mounted) return;
      if (saved === 'auto' || saved === 'light' || saved === 'dark') {
        setThemeModeState(saved);
      }
    });

    waitForHost().then((init) => {
      if (!mounted) return;
      setLocale(normalizeLocale(init.locale));
      applyHostTheme(init.theme);
      const ctx = init.context || {};
      setConnectionId(String(ctx.connectionId || ''));
      setConnectionName(String(ctx.connectionName || 'XXL-JOB'));
      setReady(true);
    });

    const onEnv = (event: Event) => {
      const detail = (event as CustomEvent<{
        locale?: string;
        appearance?: string;
        theme?: string | { appearance?: string; tokens?: Record<string, string> };
      }>).detail;
      if (detail?.locale) setLocale(normalizeLocale(detail.locale));
      if (detail?.theme || detail?.appearance) {
        applyHostTheme(detail.theme ?? detail.appearance);
      } else {
        applyHostTheme();
      }
    };
    window.addEventListener('dbx-plugin-env', onEnv);

    const observer = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (!mounted) return;
          applyHostTheme();
        })
      : null;
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-dbx-theme', 'class'],
    });

    const offEvent = window.dbxPlugin?.onEvent?.((evt) => {
      if (!mounted || !evt || typeof evt !== 'object') return;
      const rec = evt as {
        locale?: string;
        appearance?: string;
        theme?: string | { appearance?: string; tokens?: Record<string, string> };
        detail?: {
          locale?: string;
          appearance?: string;
          theme?: string | { appearance?: string; tokens?: Record<string, string> };
        };
      };
      const payload = rec.detail || rec;
      if (payload.locale) setLocale(normalizeLocale(payload.locale));
      if (payload.theme || payload.appearance) {
        applyHostTheme(payload.theme ?? payload.appearance);
      }
    });

    const media = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (!mounted || hasExplicitHostTheme()) return;
      setHostAppearance(e.matches ? 'dark' : 'light');
    };
    media?.addEventListener?.('change', onMediaChange);

    const offCtx = window.dbxPlugin?.onContext?.((nextCtx) => {
      if (!mounted || !nextCtx) return;
      if (nextCtx.connectionId) setConnectionId(String(nextCtx.connectionId));
      if (nextCtx.connectionName) setConnectionName(String(nextCtx.connectionName));
    });

    return () => {
      mounted = false;
      window.removeEventListener('dbx-plugin-env', onEnv);
      observer?.disconnect();
      media?.removeEventListener?.('change', onMediaChange);
      offEvent?.();
      offCtx?.();
    };
  }, [applyHostTheme]);

  const reloadMeta = useCallback(async () => {
    if (!connectionId) return;
    setStatusError('');
    try {
      const [st, execRes] = await Promise.all([
        invokeRPC<ConnectionStatus>('xxljob/status', { connectionId }),
        invokeRPC<PageResult<JobGroup>>('xxljob/executors/list', { connectionId, start: 0, length: 200 }),
      ]);
      setStatus(st);
      setExecutors(execRes.items || []);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    }
  }, [connectionId]);

  useEffect(() => {
    if (ready && connectionId) {
      void reloadMeta();
    }
  }, [ready, connectionId, refreshTick, reloadMeta]);

  const triggerRefresh = useCallback(() => setRefreshTick((n) => n + 1), []);

  const relogin = useCallback(async () => {
    if (!connectionId) return;
    const st = await invokeRPC<ConnectionStatus>('xxljob/relogin', { connectionId });
    setStatus(st);
    triggerRefresh();
  }, [connectionId, triggerRefresh]);

  const remember = useCallback(async (key: string, value: unknown) => {
    await storageSet(`${connectionId || 'global'}:${key}`, value);
  }, [connectionId]);

  const recall = useCallback(async <T = unknown>(key: string): Promise<T | null> => {
    return storageGet<T>(`${connectionId || 'global'}:${key}`);
  }, [connectionId]);

  const openJobDetail = useCallback((target: JobTarget) => {
    if (!target || !Number.isFinite(target.jobId) || target.jobId <= 0) return;
    setDetailTarget(target);
  }, []);

  const closeJobDetail = useCallback(() => setDetailTarget(null), []);

  const openTriggerJob = useCallback((target: JobTarget) => {
    if (!target || !Number.isFinite(target.jobId) || target.jobId <= 0) return;
    setTriggerTarget(target);
  }, []);

  const closeTriggerJob = useCallback(() => setTriggerTarget(null), []);

  const openLiveLog = useCallback((log: JobLog) => {
    if (!log) return;
    setLiveLogTarget(log);
  }, []);

  const closeLiveLog = useCallback(() => setLiveLogTarget(null), []);

  const openEditJob = useCallback((job: JobInfo) => {
    if (!job) return;
    setEditJobTarget(job);
  }, []);

  const closeEditJob = useCallback(() => setEditJobTarget(null), []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    pinnedItemsRef.current = [];
    setPinnedItems([]);
    void recall(PINNED_STORAGE_KEY).then((raw) => {
      if (!active) return;
      const normalized = normalizePinnedItems(raw);
      pinnedItemsRef.current = normalized;
      setPinnedItems(normalized);
    });
    return () => {
      active = false;
    };
  }, [ready, connectionId, recall]);

  const isPinned = useCallback(
    (kind: PinnedItemKind, key: string) => isItemPinned(pinnedItems, kind, key),
    [pinnedItems],
  );

  const togglePin = useCallback(
    (item: PinnedItemInput) => {
      const res = togglePinnedItem(pinnedItemsRef.current, item);
      pinnedItemsRef.current = res.next;
      setPinnedItems(res.next);
      void remember(PINNED_STORAGE_KEY, res.next);
      return res.pinned;
    },
    [remember],
  );

  const unpinItem = useCallback(
    (kind: PinnedItemKind, key: string) => {
      const next = removePinnedItem(pinnedItemsRef.current, kind, key);
      pinnedItemsRef.current = next;
      setPinnedItems(next);
      void remember(PINNED_STORAGE_KEY, next);
    },
    [remember],
  );

  const executorMap = useMemo(() => {
    const map: Record<number, JobGroup> = {};
    for (const g of executors) {
      map[g.id] = g;
    }
    return map;
  }, [executors]);

  const t = useMemo(() => getMessages(locale), [locale]);

  const value = useMemo<WorkbenchContextValue>(
    () => ({
      ready,
      connectionId,
      connectionName,
      locale,
      t,
      isDark,
      hostAppearance,
      themeMode,
      setThemeMode,
      themeTokens,
      refreshTick,
      triggerRefresh,
      status,
      statusError,
      executors,
      executorMap,
      reloadMeta,
      relogin,
      pendingJobFilter,
      setPendingJobFilter,
      pendingLogFilter,
      setPendingLogFilter,
      detailTarget,
      openJobDetail,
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
      pinnedItems,
      isPinned,
      togglePin,
      unpinItem,
      remember,
      recall,
    }),
    [
      ready,
      connectionId,
      connectionName,
      locale,
      t,
      isDark,
      hostAppearance,
      themeMode,
      setThemeMode,
      themeTokens,
      refreshTick,
      triggerRefresh,
      status,
      statusError,
      executors,
      executorMap,
      reloadMeta,
      relogin,
      pendingJobFilter,
      pendingLogFilter,
      detailTarget,
      openJobDetail,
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
      pinnedItems,
      isPinned,
      togglePin,
      unpinItem,
      remember,
      recall,
    ],
  );

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
};

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return ctx;
}

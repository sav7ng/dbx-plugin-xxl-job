import type { ChartRangeKey } from '../components/DashboardCharts';
import type { ChartInfo, DashboardOverview } from '../types/xxljob';

export const DASHBOARD_CACHE_KEY = 'dashboard:overview:v1';

export interface DashboardCacheEntry {
  overview: DashboardOverview;
  chartsByRange: Partial<Record<ChartRangeKey, ChartInfo>>;
  rangeKey: ChartRangeKey;
  updatedAt: number;
}

const memCache = new Map<string, DashboardCacheEntry>();

export function readDashboardMemCache(connectionId: string): DashboardCacheEntry | null {
  if (!connectionId) return null;
  return memCache.get(connectionId) ?? null;
}

export function writeDashboardMemCache(connectionId: string, entry: DashboardCacheEntry): void {
  if (!connectionId) return;
  memCache.set(connectionId, entry);
}

export function isValidCacheEntry(raw: unknown): raw is DashboardCacheEntry {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<DashboardCacheEntry>;
  return Boolean(
    candidate.overview &&
      typeof candidate.overview === 'object' &&
      typeof candidate.updatedAt === 'number' &&
      candidate.updatedAt > 0,
  );
}

/**
 * Merges a freshly fetched DashboardOverview into the cached snapshot.
 * If the backend reported partialErrors for specific sections (e.g., failed_logs
 * or running_logs timed out), keep the cached values for those failed sections
 * instead of overwriting them with empty arrays.
 */
export function mergeOverviewWithCache(
  prev: DashboardOverview | null,
  next: DashboardOverview,
): DashboardOverview {
  if (!prev) return next;
  const errs = next.partialErrors || [];
  if (errs.length === 0) return next;

  const hasErr = (prefix: string) => errs.some((e) => e.startsWith(`${prefix}:`));
  const merged: DashboardOverview = { ...next };

  if (hasErr('executors')) {
    merged.executors = prev.executors;
    merged.executorTotal = prev.executorTotal;
    merged.onlineExecutorCount = prev.onlineExecutorCount;
    merged.offlineExecutorCount = prev.offlineExecutorCount;
    merged.totalOnlineNodes = prev.totalOnlineNodes;
  }
  if (hasErr('jobs_total')) {
    merged.jobTotal = prev.jobTotal;
  }
  if (hasErr('jobs_running')) {
    merged.jobRunningCount = prev.jobRunningCount;
  }
  if (hasErr('jobs_total') || hasErr('jobs_running')) {
    merged.jobStoppedCount = Math.max(0, merged.jobTotal - merged.jobRunningCount);
  }
  if (hasErr('chartInfo')) {
    merged.chart = prev.chart;
    merged.successRatePct = prev.successRatePct;
  }
  if (hasErr('running_logs')) {
    merged.runningLogs = prev.runningLogs;
  }
  if (hasErr('failed_logs')) {
    merged.failedLogs = prev.failedLogs;
  }

  return merged;
}

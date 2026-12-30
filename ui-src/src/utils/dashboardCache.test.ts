import { describe, expect, it } from 'vitest';
import type { DashboardOverview } from '../types/xxljob';
import { isValidCacheEntry, mergeOverviewWithCache } from './dashboardCache';

function makeOverview(overrides: Partial<DashboardOverview> = {}): DashboardOverview {
  return {
    jobTotal: 12,
    jobRunningCount: 8,
    jobStoppedCount: 4,
    executorTotal: 3,
    onlineExecutorCount: 2,
    offlineExecutorCount: 1,
    totalOnlineNodes: 5,
    successRatePct: 99.5,
    chart: {
      triggerDayList: ['2026-12-30'],
      triggerDayCountRunningList: [1],
      triggerDayCountSucList: [199],
      triggerDayCountFailList: [1],
      triggerCountRunningTotal: 1,
      triggerCountSucTotal: 199,
      triggerCountFailTotal: 1,
    },
    executors: [
      { id: 1, appname: 'demo', title: 'Demo', addressType: 0, addressList: 'http://10.0.0.1:9999', registryList: ['http://10.0.0.1:9999'], onlineCount: 1 },
    ],
    runningLogs: [{ id: 10, jobGroup: 1, jobId: 2, triggerCode: 200, handleCode: 0 }],
    failedLogs: [{ id: 11, jobGroup: 1, jobId: 3, triggerCode: 200, handleCode: 500 }],
    ...overrides,
  };
}

describe('dashboardCache', () => {
  it('preserves cached sections when refresh returns partialErrors', () => {
    const prev = makeOverview();
    const next = makeOverview({
      jobTotal: 15,
      jobRunningCount: 10,
      jobStoppedCount: 5,
      runningLogs: [],
      failedLogs: [],
      executors: [],
      executorTotal: 0,
      partialErrors: [
        'failed_logs: timeout',
        'running_logs: timeout',
        'executors: timeout',
      ],
    });

    const merged = mergeOverviewWithCache(prev, next);
    // Updated sections take fresh data.
    expect(merged.jobTotal).toBe(15);
    expect(merged.jobRunningCount).toBe(10);
    // Failed sections keep cached data.
    expect(merged.failedLogs).toEqual(prev.failedLogs);
    expect(merged.runningLogs).toEqual(prev.runningLogs);
    expect(merged.executors).toEqual(prev.executors);
    expect(merged.executorTotal).toBe(prev.executorTotal);
    expect(merged.partialErrors).toHaveLength(3);
  });

  it('replaces all sections cleanly when refresh has no partialErrors', () => {
    const prev = makeOverview();
    const next = makeOverview({ failedLogs: [], runningLogs: [], jobTotal: 20 });
    const merged = mergeOverviewWithCache(prev, next);
    expect(merged.jobTotal).toBe(20);
    expect(merged.failedLogs).toEqual([]);
    expect(merged.runningLogs).toEqual([]);
  });

  it('validates persisted cache entries', () => {
    expect(isValidCacheEntry(null)).toBe(false);
    expect(isValidCacheEntry({})).toBe(false);
    expect(isValidCacheEntry({ overview: makeOverview(), chartsByRange: {}, rangeKey: '7d', updatedAt: Date.now() })).toBe(true);
  });
});

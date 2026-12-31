import { describe, expect, it } from 'vitest';
import {
  isItemPinned,
  normalizePinnedItems,
  removePinnedItem,
  togglePinnedItem,
} from './pinnedItems';

describe('pinnedItems helpers', () => {
  it('toggles executor and job pinning on/off and prepends newest item', () => {
    const step1 = togglePinnedItem(
      [],
      {
        kind: 'executor',
        key: '10',
        label: 'Order Executor',
        jobGroup: 99,
        subtitle: '  order-exec  ',
      },
      100,
    );
    expect(step1.pinned).toBe(true);
    expect(step1.next).toEqual([
      {
        kind: 'executor',
        key: '10',
        label: 'Order Executor',
        subtitle: 'order-exec',
        pinnedAt: 100,
      },
    ]);
    expect(isItemPinned(step1.next, 'executor', '10')).toBe(true);

    const step2 = togglePinnedItem(
      step1.next,
      {
        kind: 'job',
        key: '42',
        label: 'Sync Orders',
        jobGroup: 10,
        subtitle: 'syncOrdersHandler',
      },
      200,
    );
    expect(step2.pinned).toBe(true);
    expect(step2.next[0]).toEqual({
      kind: 'job',
      key: '42',
      label: 'Sync Orders',
      jobGroup: 10,
      subtitle: 'syncOrdersHandler',
      pinnedAt: 200,
    });
    expect(isItemPinned(step2.next, 'job', '42')).toBe(true);

    const step3 = togglePinnedItem(
      step2.next,
      { kind: 'executor', key: ' 10 ', label: 'Order Executor' },
      300,
    );
    expect(step3.pinned).toBe(false);
    expect(step3.next).toHaveLength(1);
    expect(step3.next[0].kind).toBe('job');
    expect(isItemPinned(step3.next, 'executor', '10')).toBe(false);
  });

  it('ignores blank keys when toggling', () => {
    const initial = [{ kind: 'job' as const, key: '7', label: 'Daily Report', pinnedAt: 1 }];
    const res = togglePinnedItem(initial, { kind: 'job', key: '   ', label: 'Empty' }, 2);
    expect(res.pinned).toBe(false);
    expect(res.next).toBe(initial);
  });

  it('removes items strictly by kind + key', () => {
    const initial = [
      { kind: 'executor' as const, key: '1', label: 'exec-1', pinnedAt: 1 },
      { kind: 'job' as const, key: '1', label: 'job-1', jobGroup: 1, pinnedAt: 2 },
    ];
    const next = removePinnedItem(initial, 'executor', '1');
    expect(next).toEqual([{ kind: 'job', key: '1', label: 'job-1', jobGroup: 1, pinnedAt: 2 }]);
  });

  it('sanitizes malformed persisted payloads, validates jobGroup, and deduplicates', () => {
    const normalized = normalizePinnedItems([
      null,
      'invalid',
      { kind: 'view', key: 'x' },
      { kind: 'job', key: '   ' },
      { kind: 'job', key: '15', label: '', jobGroup: 3, subtitle: '  handlerA ' },
      { kind: 'job', key: '15', label: 'Duplicate', jobGroup: 9 },
      { kind: 'job', key: '16', label: 'Bad Group Float', jobGroup: 2.5, subtitle: '   ' },
      { kind: 'job', key: '17', label: 'Bad Group Neg', jobGroup: -1 },
      { kind: 'executor', key: '2', label: ' Billing ', jobGroup: 5, subtitle: 'billing-app', pinnedAt: 42 },
      { kind: 'executor', key: '3', label: 'Bad Time', pinnedAt: Number.NaN },
    ]);
    expect(normalized).toEqual([
      { kind: 'job', key: '15', label: '15', jobGroup: 3, subtitle: 'handlerA', pinnedAt: 0 },
      { kind: 'job', key: '16', label: 'Bad Group Float', pinnedAt: 0 },
      { kind: 'job', key: '17', label: 'Bad Group Neg', pinnedAt: 0 },
      { kind: 'executor', key: '2', label: 'Billing', subtitle: 'billing-app', pinnedAt: 42 },
      { kind: 'executor', key: '3', label: 'Bad Time', pinnedAt: 0 },
    ]);
    expect(normalizePinnedItems(undefined)).toEqual([]);
  });
});

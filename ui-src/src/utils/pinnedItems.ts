export type PinnedItemKind = 'executor' | 'job';

export interface PinnedItem {
  kind: PinnedItemKind;
  key: string;
  label: string;
  jobGroup?: number;
  subtitle?: string;
  pinnedAt: number;
}

export interface PinnedItemInput {
  kind: PinnedItemKind;
  key: string;
  label: string;
  jobGroup?: number;
  subtitle?: string;
}

export const PINNED_STORAGE_KEY = 'pinned:items:v1';

function sanitizeJobGroup(kind: PinnedItemKind, raw: unknown): number | undefined {
  if (kind !== 'job') return undefined;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) {
    return raw;
  }
  return undefined;
}

function sanitizeSubtitle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed : undefined;
}

export function normalizePinnedItems(raw: unknown): PinnedItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PinnedItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<PinnedItem>;
    if (rec.kind !== 'executor' && rec.kind !== 'job') continue;
    const key = typeof rec.key === 'string' ? rec.key.trim() : '';
    if (!key) continue;
    const id = `${rec.kind}:${key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : key;
    const pinnedAt = typeof rec.pinnedAt === 'number' && Number.isFinite(rec.pinnedAt) ? rec.pinnedAt : 0;
    const entry: PinnedItem = { kind: rec.kind, key, label, pinnedAt };
    const jobGroup = sanitizeJobGroup(rec.kind, rec.jobGroup);
    if (jobGroup !== undefined) entry.jobGroup = jobGroup;
    const subtitle = sanitizeSubtitle(rec.subtitle);
    if (subtitle !== undefined) entry.subtitle = subtitle;
    out.push(entry);
  }
  return out;
}

export function isItemPinned(list: PinnedItem[], kind: PinnedItemKind, key: string): boolean {
  const k = key.trim();
  return list.some((item) => item.kind === kind && item.key === k);
}

export function togglePinnedItem(
  list: PinnedItem[],
  target: PinnedItemInput,
  now = Date.now(),
): { next: PinnedItem[]; pinned: boolean } {
  const key = target.key.trim();
  if (!key) return { next: list, pinned: false };
  const exists = isItemPinned(list, target.kind, key);
  if (exists) {
    return {
      next: list.filter((it) => !(it.kind === target.kind && it.key === key)),
      pinned: false,
    };
  }
  const label = target.label.trim() || key;
  const entry: PinnedItem = { kind: target.kind, key, label, pinnedAt: now };
  const jobGroup = sanitizeJobGroup(target.kind, target.jobGroup);
  if (jobGroup !== undefined) entry.jobGroup = jobGroup;
  const subtitle = sanitizeSubtitle(target.subtitle);
  if (subtitle !== undefined) entry.subtitle = subtitle;
  return {
    next: [entry, ...list],
    pinned: true,
  };
}

export function removePinnedItem(list: PinnedItem[], kind: PinnedItemKind, key: string): PinnedItem[] {
  const k = key.trim();
  return list.filter((it) => !(it.kind === kind && it.key === k));
}

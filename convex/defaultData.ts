/**
 * Single source of truth for initial defaults and shared limits between Convex and Frontend
 */
export const MIN_DURATION_MINUTES = 0.01;
export const MAX_WORK_DURATION_MINUTES = 360;
export const MAX_SHORT_BREAK_MINUTES = 120;
export const MAX_LONG_BREAK_MINUTES = 180;
export const MAX_LONG_BREAK_INTERVAL = 20;
export const MAX_DAILY_GOAL_MINUTES = 1440;
export const MAX_COFFEE_CUPS_PER_DAY = 50;
export const MAX_BACKUP_TAGS = 100;
export const MAX_TAG_NAME_LENGTH = 50;
export const MAX_RECORD_ID_LENGTH = 128;
export const TAG_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
export const MAX_BACKUP_SESSIONS = 10000;
export const MAX_BACKUP_COFFEE_CUPS = 10000;
export const MAX_SESSION_DURATION_SECONDS = 86400 * 7;
export const MAX_FUTURE_TIMESTAMP_SKEW_MS = 5 * 60 * 1000;
/** UTC+14 timezone tolerance plus 5 minute clock skew for YYYY-MM-DD local date keys */
export const MAX_FUTURE_DATE_OFFSET_MS = 14 * 60 * 60 * 1000 + MAX_FUTURE_TIMESTAMP_SKEW_MS;
export const SESSION_DEDUP_WINDOW_MS = 45_000;

type SessionType = "WORK" | "SHORT_BREAK" | "LONG_BREAK";
type DedupEntry = {
  sessionType: SessionType;
  completedAt: string;
  completedAtMs: number;
  timerRunId?: string;
};

const CALENDAR_DATE_KEY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/;

/**
 * Validates that a YYYY-MM-DD string represents a real calendar date (1970-9999)
 * without silent JS Date rollover (e.g. rejects 2026-02-29, 2026-04-31, 2026-13-01).
 */
export function isValidCalendarDateKey(raw: string): boolean {
  const match = CALENDAR_DATE_KEY_REGEX.exec(raw);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1970 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function isCalendarDateWithinBounds(dateKey: string, nowMs = Date.now()): boolean {
  if (!isValidCalendarDateKey(dateKey)) return false;
  return dateKey <= new Date(nowMs + MAX_FUTURE_DATE_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Parses a timestamp string and rejects malformed, rollover, pre-epoch, or
 * out-of-bounds future timestamps (> nowMs + MAX_FUTURE_TIMESTAMP_SKEW_MS).
 */
export function parseValidBoundedTimestampMs(raw: unknown, nowMs = Date.now()): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return null;
  const prefixMatch = ISO_DATE_PREFIX_REGEX.exec(trimmed);
  if (prefixMatch && !isValidCalendarDateKey(prefixMatch[1])) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) && ms >= 0 && ms <= nowMs + MAX_FUTURE_TIMESTAMP_SKEW_MS ? ms : null;
}

/**
 * Deterministic, distinct, non-future ISO timestamp for coffee cups missing createdAt.
 */
export function synthesizeFallbackCupCreatedAt(
  dateKey: string,
  index: number,
  totalCount: number,
  nowMs = Date.now()
): string {
  const candidates = [
    Date.parse(`${dateKey}T12:00:00.000Z`),
    Date.parse(`${dateKey}T00:00:00.000Z`),
    Math.floor(nowMs / 86_400_000) * 86_400_000,
  ];
  for (const base of candidates) {
    if (Number.isFinite(base) && base + index <= nowMs) {
      return new Date(base + index).toISOString();
    }
  }
  return new Date(Math.max(0, nowMs - Math.max(0, totalCount - 1 - index))).toISOString();
}

/**
 * O(N) amortized time-bucket deduplicator matching the ±45s session dedup invariant.
 */
export function createSessionDeduplicator() {
  const runIds = new Set<string>();
  const bucketsByType: Record<SessionType, Map<number, Array<{ ms: number; timerRunId?: string }>>> = {
    WORK: new Map(),
    SHORT_BREAK: new Map(),
    LONG_BREAK: new Map(),
  };

  const indexEntry = (entry: DedupEntry) => {
    if (entry.timerRunId) runIds.add(entry.timerRunId);
    const bucketIdx = Math.floor(entry.completedAtMs / SESSION_DEDUP_WINDOW_MS);
    const map = bucketsByType[entry.sessionType];
    const item = { ms: entry.completedAtMs, timerRunId: entry.timerRunId };
    const bucket = map.get(bucketIdx);
    if (bucket) bucket.push(item);
    else map.set(bucketIdx, [item]);
  };

  return {
    addExisting: indexEntry,
    tryAccept(entry: DedupEntry): boolean {
      if (entry.timerRunId && runIds.has(entry.timerRunId)) return false;
      const bucketIdx = Math.floor(entry.completedAtMs / SESSION_DEDUP_WINDOW_MS);
      const map = bucketsByType[entry.sessionType];
      for (let b = bucketIdx - 1; b <= bucketIdx + 1; b++) {
        for (const existing of map.get(b) ?? []) {
          if (Math.abs(existing.ms - entry.completedAtMs) > SESSION_DEDUP_WINDOW_MS) continue;
          if (entry.timerRunId && existing.timerRunId && entry.timerRunId !== existing.timerRunId) continue;
          return false;
        }
      }
      indexEntry(entry);
      return true;
    },
  };
}

export const DEFAULT_SETTINGS = {
  workDurationMinutes: 25,
  shortBreakDurationMinutes: 5,
  longBreakDurationMinutes: 25,
  longBreakInterval: 4,
  autoStartBreaks: false,
  autoStartPomodoros: false,
  soundVolume: 0.8,
  soundEnabled: true,
  notificationsEnabled: false,
  keepAwake: false,
};

export const DEFAULT_TAGS = [
  { id: "tag-deep-work", name: "Deep Work", color: "#7E57C2", isArchived: false, createdAt: "1970-01-01T00:00:00.000Z", updatedAt: "1970-01-01T00:00:00.000Z" },
  { id: "tag-study", name: "Study & Learning", color: "#5C6BC0", isArchived: false, createdAt: "1970-01-01T00:00:00.000Z", updatedAt: "1970-01-01T00:00:00.000Z" },
  { id: "tag-coding", name: "Coding & Dev", color: "#00897B", isArchived: false, createdAt: "1970-01-01T00:00:00.000Z", updatedAt: "1970-01-01T00:00:00.000Z" },
  { id: "tag-writing", name: "Writing", color: "#D81B60", isArchived: false, createdAt: "1970-01-01T00:00:00.000Z", updatedAt: "1970-01-01T00:00:00.000Z" },
  { id: "tag-admin", name: "Admin & Emails", color: "#FB8C00", isArchived: false, createdAt: "1970-01-01T00:00:00.000Z", updatedAt: "1970-01-01T00:00:00.000Z" },
];

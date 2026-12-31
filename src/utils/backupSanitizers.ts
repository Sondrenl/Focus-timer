import type { Tag } from '../types/tag';
import type { CompletedSession } from '../types/session';
import type { SessionType } from '../types/timer';
import type { BackupData, UserProfile } from '../types/user';
import type { CoffeeCup } from '../types/coffee';
import type { UserSettings } from '../types/settings';
import { sanitizeHexColor } from './colors';
import {
  MIN_DURATION_MINUTES,
  MAX_WORK_DURATION_MINUTES,
  MAX_SHORT_BREAK_MINUTES,
  MAX_LONG_BREAK_MINUTES,
  MAX_LONG_BREAK_INTERVAL,
  MAX_COFFEE_CUPS_PER_DAY,
  MAX_BACKUP_TAGS,
  MAX_BACKUP_SESSIONS,
  MAX_BACKUP_COFFEE_CUPS,
  MAX_SESSION_DURATION_SECONDS,
  isCalendarDateWithinBounds,
  parseValidBoundedTimestampMs,
  synthesizeFallbackCupCreatedAt,
  createSessionDeduplicator,
} from '../../convex/defaultData';

const TAG_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
export const BACKUP_CHUNK_SIZE = 400;

const MAX_TAG_NAME_LENGTH = 50;
const MAX_RECORD_ID_LENGTH = 128;
const VALID_SESSION_TYPES = new Set<SessionType>(['WORK', 'SHORT_BREAK', 'LONG_BREAK']);

export interface ImportBackupOptions {
  overwriteSettings?: boolean;
}

export interface ImportBackupResult {
  tagsAdded: number;
  sessionsAdded: number;
  coffeeAdded: number;
  settingsApplied: boolean;
}

export function sanitizeProfileForExport(
  profile: UserProfile | null | undefined
): BackupData['profile'] {
  if (!profile) return undefined;
  return {
    displayName: profile.displayName,
    avatarEmoji: profile.avatarEmoji,
    dailyGoalMinutes: profile.dailyGoalMinutes,
  };
}

export function mintUniqueRecordId(
  prefix: 'session' | 'cup' | 'tag',
  usedIds: Set<string>,
  counter: { value: number }
): string {
  const randomUuid =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? () => globalThis.crypto.randomUUID()
      : null;

  let candidate: string;
  do {
    candidate = randomUuid
      ? `${prefix}-${randomUuid()}`
      : `${prefix}-${Date.now()}-${(++counter.value).toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  } while (usedIds.has(candidate));

  usedIds.add(candidate);
  return candidate;
}

function pickUniqueId(
  raw: unknown,
  prefix: 'session' | 'cup' | 'tag',
  usedIds: Set<string>,
  counter: { value: number },
  isValid: (id: string) => boolean
): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed.length > 0 && isValid(trimmed) && !usedIds.has(trimmed)) {
    usedIds.add(trimmed);
    return trimmed;
  }
  return mintUniqueRecordId(prefix, usedIds, counter);
}

function clampNumber(
  raw: unknown,
  min: number,
  max: number,
  transform: (n: number) => number = (n) => n
): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.max(min, Math.min(max, transform(raw)));
}

export function validateBackupStructure(raw: unknown): BackupData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup file format.');
  }
  const obj = raw as Record<string, unknown>;
  const hasArrayField = (k: string) => obj[k] === undefined || Array.isArray(obj[k]);
  const hasSettings =
    typeof obj.settings === 'object' && obj.settings !== null && !Array.isArray(obj.settings);

  if (
    !hasArrayField('tags') ||
    !hasArrayField('sessions') ||
    !hasArrayField('coffeeCups') ||
    (obj.tags === undefined && obj.sessions === undefined && obj.coffeeCups === undefined && !hasSettings)
  ) {
    throw new Error('Invalid backup file format.');
  }

  const tags = (obj.tags as Tag[] | undefined) ?? [];
  const sessions = (obj.sessions as CompletedSession[] | undefined) ?? [];
  const coffeeCups = (obj.coffeeCups as CoffeeCup[] | undefined) ?? [];

  if (tags.length > MAX_BACKUP_TAGS) {
    throw new Error(`Backup contains too many tags (maximum ${MAX_BACKUP_TAGS} allowed).`);
  }
  if (sessions.length > MAX_BACKUP_SESSIONS) {
    throw new Error('Backup contains too many sessions (maximum 10,000 allowed).');
  }
  if (coffeeCups.length > MAX_BACKUP_COFFEE_CUPS) {
    throw new Error('Backup contains too many coffee cups (maximum 10,000 allowed).');
  }

  return {
    version:
      typeof obj.version === 'string' && obj.version.trim().length > 0
        ? obj.version.trim().slice(0, 32)
        : '3.1.0',
    exportedAt:
      typeof obj.exportedAt === 'string' &&
      obj.exportedAt.length <= 64 &&
      !Number.isNaN(Date.parse(obj.exportedAt))
        ? obj.exportedAt
        : new Date().toISOString(),
    ...(typeof obj.profile === 'object' && obj.profile !== null && !Array.isArray(obj.profile)
      ? { profile: obj.profile as BackupData['profile'] }
      : {}),
    ...(hasSettings ? { settings: obj.settings as Partial<UserSettings> } : {}),
    tags,
    sessions,
    coffeeCups,
  };
}

export function parseAndValidateBackupEntities(data: BackupData, nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const idCounter = { value: 0 };
  let skippedInvalidCount = 0;
  let cappedCoffeeCups = 0;

  const rawImportTagIdMap = new Map<string, string>();
  const usedTagIds = new Set<string>();
  const validTags: Tag[] = [];

  for (const rawTag of Array.isArray(data.tags) ? data.tags : []) {
    const t = rawTag as Partial<Tag> | null | undefined;
    if (!t || typeof t.name !== 'string' || t.name.trim().length === 0) {
      skippedInvalidCount += 1;
      continue;
    }

    const safeId = pickUniqueId(t.id, 'tag', usedTagIds, idCounter, (id) => TAG_ID_REGEX.test(id));
    if (typeof t.id === 'string' && t.id.length > 0) {
      if (!rawImportTagIdMap.has(t.id)) rawImportTagIdMap.set(t.id, safeId);
      const trimmed = t.id.trim();
      if (trimmed.length > 0 && !rawImportTagIdMap.has(trimmed)) rawImportTagIdMap.set(trimmed, safeId);
    }

    const createdAtMs = parseValidBoundedTimestampMs(t.createdAt, nowMs);
    const createdAt = createdAtMs !== null ? new Date(createdAtMs).toISOString() : nowIso;
    const updatedAtMs = parseValidBoundedTimestampMs(t.updatedAt, nowMs);
    const updatedAt = updatedAtMs !== null ? new Date(updatedAtMs).toISOString() : createdAt;

    validTags.push({
      id: safeId,
      name: t.name.trim().slice(0, MAX_TAG_NAME_LENGTH),
      color: sanitizeHexColor(t.color, '#3B82F6'),
      isArchived: Boolean(t.isArchived),
      createdAt,
      updatedAt,
    });
  }

  const normalizeTagRef = (tagRef: unknown): string | null => {
    if (typeof tagRef !== 'string') return null;
    const trimmed = tagRef.trim();
    return trimmed ? rawImportTagIdMap.get(tagRef) ?? rawImportTagIdMap.get(trimmed) ?? trimmed : null;
  };

  const usedSessionIds = new Set<string>();
  const sessionDeduper = createSessionDeduplicator();
  const validSessions: CompletedSession[] = [];

  for (const rawSession of Array.isArray(data.sessions) ? data.sessions : []) {
    const s = rawSession as Partial<CompletedSession> | null | undefined;
    const durationSeconds = Number(s?.durationSeconds);
    const completedAtMs = s ? parseValidBoundedTimestampMs(s.completedAt, nowMs) : null;

    if (
      !s ||
      !VALID_SESSION_TYPES.has(s.sessionType as SessionType) ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0 ||
      durationSeconds > MAX_SESSION_DURATION_SECONDS ||
      completedAtMs === null
    ) {
      skippedInvalidCount += 1;
      continue;
    }

    const completedAt = new Date(completedAtMs).toISOString();
    const timerRunId =
      typeof s.timerRunId === 'string' && s.timerRunId.trim().length > 0
        ? s.timerRunId.trim().slice(0, MAX_RECORD_ID_LENGTH)
        : undefined;

    if (!sessionDeduper.tryAccept({ sessionType: s.sessionType as SessionType, completedAt, completedAtMs, timerRunId })) {
      continue;
    }

    validSessions.push({
      id: pickUniqueId(s.id, 'session', usedSessionIds, idCounter, (id) => id.length <= MAX_RECORD_ID_LENGTH),
      tagId: normalizeTagRef(s.tagId),
      sessionType: s.sessionType as SessionType,
      durationSeconds,
      completedAt,
      ...(timerRunId ? { timerRunId } : {}),
    });
  }
  validSessions.sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt));

  const rawCoffee = Array.isArray(data.coffeeCups) ? data.coffeeCups : [];
  const usedCupIds = new Set<string>();
  const seenCupKeys = new Set<string>();
  const cupCountByDate = new Map<string, number>();
  const validCoffee: CoffeeCup[] = [];

  for (let idx = 0; idx < rawCoffee.length; idx++) {
    const c = rawCoffee[idx] as Partial<CoffeeCup> | null | undefined;
    if (!c || typeof c.date !== 'string' || !isCalendarDateWithinBounds(c.date, nowMs)) {
      skippedInvalidCount += 1;
      continue;
    }

    let createdAt: string;
    if (typeof c.createdAt === 'string' && c.createdAt.trim().length > 0) {
      const ms = parseValidBoundedTimestampMs(c.createdAt, nowMs);
      if (ms === null) {
        skippedInvalidCount += 1;
        continue;
      }
      createdAt = new Date(ms).toISOString();
    } else {
      createdAt = synthesizeFallbackCupCreatedAt(c.date, idx, rawCoffee.length, nowMs);
    }

    const key = `${c.date}-${createdAt}`;
    if (seenCupKeys.has(key)) continue;

    const dayCount = cupCountByDate.get(c.date) ?? 0;
    if (dayCount >= MAX_COFFEE_CUPS_PER_DAY) {
      cappedCoffeeCups += 1;
      continue;
    }

    seenCupKeys.add(key);
    cupCountByDate.set(c.date, dayCount + 1);
    validCoffee.push({
      id: pickUniqueId(c.id, 'cup', usedCupIds, idCounter, (id) => id.length <= MAX_RECORD_ID_LENGTH),
      date: c.date,
      tagId: normalizeTagRef(c.tagId),
      createdAt,
    });
  }
  validCoffee.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  return { validTags, validSessions, validCoffee, skippedInvalidCount, cappedCoffeeCups };
}

/**
 * Sanitizes imported settings while explicitly excluding notificationsEnabled
 * (per-browser permission-reconciled preference).
 */
export function sanitizeBackupSettings(rawSettings: unknown): Partial<UserSettings> | null {
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) {
    return null;
  }
  const raw = rawSettings as Record<string, unknown>;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const safe: Partial<UserSettings> = {};

  const work = clampNumber(raw.workDurationMinutes, MIN_DURATION_MINUTES, MAX_WORK_DURATION_MINUTES, round2);
  const shortBreak = clampNumber(raw.shortBreakDurationMinutes, MIN_DURATION_MINUTES, MAX_SHORT_BREAK_MINUTES, round2);
  const longBreak = clampNumber(raw.longBreakDurationMinutes, MIN_DURATION_MINUTES, MAX_LONG_BREAK_MINUTES, round2);
  const interval = clampNumber(raw.longBreakInterval, 1, MAX_LONG_BREAK_INTERVAL, Math.floor);
  const volume = clampNumber(raw.soundVolume, 0, 1);

  if (work !== undefined) safe.workDurationMinutes = work;
  if (shortBreak !== undefined) safe.shortBreakDurationMinutes = shortBreak;
  if (longBreak !== undefined) safe.longBreakDurationMinutes = longBreak;
  if (interval !== undefined) safe.longBreakInterval = interval;
  if (volume !== undefined) safe.soundVolume = volume;
  if (typeof raw.soundEnabled === 'boolean') safe.soundEnabled = raw.soundEnabled;
  if (typeof raw.autoStartBreaks === 'boolean') safe.autoStartBreaks = raw.autoStartBreaks;
  if (typeof raw.autoStartPomodoros === 'boolean') safe.autoStartPomodoros = raw.autoStartPomodoros;
  if (typeof raw.keepAwake === 'boolean') safe.keepAwake = raw.keepAwake;

  return Object.keys(safe).length > 0 ? safe : null;
}

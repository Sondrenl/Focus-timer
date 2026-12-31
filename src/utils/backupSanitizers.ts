import { Tag } from '../types/tag';
import { CompletedSession } from '../types/session';
import { SessionType } from '../types/timer';
import { BackupData, UserProfile } from '../types/user';
import { CoffeeCup } from '../types/coffee';
import { UserSettings } from '../types/settings';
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

export interface ParsedBackupEntities {
  validTags: Tag[];
  validSessions: CompletedSession[];
  validCoffee: CoffeeCup[];
  skippedInvalidTags: number;
  skippedInvalidSessions: number;
  skippedInvalidCoffee: number;
  cappedCoffeeCups: number;
  normalizeRawTagRef: (tagRef: unknown) => string | null;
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

  let candidate = randomUuid
    ? `${prefix}-${randomUuid()}`
    : `${prefix}-${Date.now()}-${(++counter.value).toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  while (usedIds.has(candidate)) {
    candidate = randomUuid
      ? `${prefix}-${randomUuid()}`
      : `${prefix}-${Date.now()}-${(++counter.value).toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  usedIds.add(candidate);
  return candidate;
}

export function validateBackupStructure(raw: unknown): BackupData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup file format.');
  }
  const obj = raw as Record<string, unknown>;

  const hasTags = obj.tags !== undefined;
  const hasSessions = obj.sessions !== undefined;
  const hasCoffee = obj.coffeeCups !== undefined;
  const hasSettings = obj.settings !== undefined && typeof obj.settings === 'object' && obj.settings !== null && !Array.isArray(obj.settings);

  if (!hasTags && !hasSessions && !hasCoffee && !hasSettings) {
    throw new Error('Invalid backup file format.');
  }
  if (hasTags && !Array.isArray(obj.tags)) {
    throw new Error('Invalid backup file format.');
  }
  if (hasSessions && !Array.isArray(obj.sessions)) {
    throw new Error('Invalid backup file format.');
  }
  if (hasCoffee && !Array.isArray(obj.coffeeCups)) {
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

  const version = typeof obj.version === 'string' && obj.version.trim().length > 0
    ? obj.version.trim().slice(0, 32)
    : '3.1.0';
  const exportedAt =
    typeof obj.exportedAt === 'string' && obj.exportedAt.length <= 64 && !Number.isNaN(Date.parse(obj.exportedAt))
      ? obj.exportedAt
      : new Date().toISOString();

  return {
    version,
    exportedAt,
    ...(obj.profile && typeof obj.profile === 'object' && !Array.isArray(obj.profile)
      ? { profile: obj.profile as BackupData['profile'] }
      : {}),
    ...(hasSettings ? { settings: obj.settings as Partial<UserSettings> } : {}),
    tags,
    sessions,
    coffeeCups,
  };
}

export function parseAndValidateBackupEntities(
  data: BackupData,
  nowMs = Date.now()
): ParsedBackupEntities {
  const nowIso = new Date(nowMs).toISOString();
  const idCounter = { value: 0 };

  const rawImportTagIdMap = new Map<string, string>();
  const usedTagIds = new Set<string>();
  const rawTags = Array.isArray(data.tags) ? data.tags : [];
  let skippedInvalidTags = 0;

  const validTags: Tag[] = [];
  for (const rawTag of rawTags) {
    const t = rawTag as Partial<Tag> | null | undefined;
    if (!t || typeof t.name !== 'string' || t.name.trim().length === 0) {
      skippedInvalidTags += 1;
      continue;
    }

    const rawId = typeof t.id === 'string' ? t.id.trim() : '';
    let safeId: string;
    if (rawId.length > 0 && TAG_ID_REGEX.test(rawId) && !usedTagIds.has(rawId)) {
      safeId = rawId;
      usedTagIds.add(safeId);
    } else {
      safeId = mintUniqueRecordId('tag', usedTagIds, idCounter);
    }

    if (rawId.length > 0 && !rawImportTagIdMap.has(rawId)) {
      rawImportTagIdMap.set(rawId, safeId);
    }
    if (typeof t.id === 'string' && t.id.length > 0 && !rawImportTagIdMap.has(t.id)) {
      rawImportTagIdMap.set(t.id, safeId);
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

  const normalizeRawTagRef = (tagRef: unknown): string | null => {
    if (typeof tagRef !== 'string') return null;
    const trimmed = tagRef.trim();
    if (!trimmed) return null;
    return rawImportTagIdMap.get(tagRef) ?? rawImportTagIdMap.get(trimmed) ?? trimmed;
  };

  const rawSessions = Array.isArray(data.sessions) ? data.sessions : [];
  const usedSessionIds = new Set<string>();
  const sessionDeduper = createSessionDeduplicator();
  let skippedInvalidSessions = 0;

  const validSessions: CompletedSession[] = [];
  for (const rawSession of rawSessions) {
    const s = rawSession as Partial<CompletedSession> | null | undefined;
    if (!s || !VALID_SESSION_TYPES.has(s.sessionType as SessionType)) {
      skippedInvalidSessions += 1;
      continue;
    }

    const durationSeconds = Number(s.durationSeconds);
    if (
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0 ||
      durationSeconds > MAX_SESSION_DURATION_SECONDS
    ) {
      skippedInvalidSessions += 1;
      continue;
    }

    const completedAtMs = parseValidBoundedTimestampMs(s.completedAt, nowMs);
    if (completedAtMs === null) {
      skippedInvalidSessions += 1;
      continue;
    }

    const completedAt = new Date(completedAtMs).toISOString();
    const timerRunId =
      typeof s.timerRunId === 'string' && s.timerRunId.trim().length > 0
        ? s.timerRunId.trim().slice(0, MAX_RECORD_ID_LENGTH)
        : undefined;

    if (
      !sessionDeduper.tryAccept({
        sessionType: s.sessionType as SessionType,
        completedAt,
        completedAtMs,
        timerRunId,
      })
    ) {
      continue;
    }

    const rawId = typeof s.id === 'string' ? s.id.trim() : '';
    let safeId: string;
    if (rawId.length > 0 && rawId.length <= MAX_RECORD_ID_LENGTH && !usedSessionIds.has(rawId)) {
      safeId = rawId;
      usedSessionIds.add(safeId);
    } else {
      safeId = mintUniqueRecordId('session', usedSessionIds, idCounter);
    }

    validSessions.push({
      id: safeId,
      tagId: normalizeRawTagRef(s.tagId),
      sessionType: s.sessionType as SessionType,
      durationSeconds,
      completedAt,
      ...(timerRunId ? { timerRunId } : {}),
    });
  }

  validSessions.sort(
    (a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt)
  );

  const rawCoffee = Array.isArray(data.coffeeCups) ? data.coffeeCups : [];
  const usedCupIds = new Set<string>();
  const seenCupKeys = new Set<string>();
  const cupCountByDate = new Map<string, number>();
  let skippedInvalidCoffee = 0;
  let cappedCoffeeCups = 0;

  const validCoffee: CoffeeCup[] = [];
  for (let idx = 0; idx < rawCoffee.length; idx++) {
    const c = rawCoffee[idx] as Partial<CoffeeCup> | null | undefined;
    if (!c || typeof c.date !== 'string' || !isCalendarDateWithinBounds(c.date, nowMs)) {
      skippedInvalidCoffee += 1;
      continue;
    }

    const hasExplicitCreatedAt =
      typeof c.createdAt === 'string' && c.createdAt.trim().length > 0;
    let createdAt: string;
    if (hasExplicitCreatedAt) {
      const createdAtMs = parseValidBoundedTimestampMs(c.createdAt, nowMs);
      if (createdAtMs === null) {
        skippedInvalidCoffee += 1;
        continue;
      }
      createdAt = new Date(createdAtMs).toISOString();
    } else {
      createdAt = synthesizeFallbackCupCreatedAt(c.date, idx, rawCoffee.length, nowMs);
    }

    const key = `${c.date}-${createdAt}`;
    if (seenCupKeys.has(key)) {
      continue;
    }

    const dayCount = cupCountByDate.get(c.date) ?? 0;
    if (dayCount >= MAX_COFFEE_CUPS_PER_DAY) {
      cappedCoffeeCups += 1;
      continue;
    }

    seenCupKeys.add(key);
    cupCountByDate.set(c.date, dayCount + 1);

    const rawId = typeof c.id === 'string' ? c.id.trim() : '';
    let safeId: string;
    if (rawId.length > 0 && rawId.length <= MAX_RECORD_ID_LENGTH && !usedCupIds.has(rawId)) {
      safeId = rawId;
      usedCupIds.add(safeId);
    } else {
      safeId = mintUniqueRecordId('cup', usedCupIds, idCounter);
    }

    validCoffee.push({
      id: safeId,
      date: c.date,
      tagId: normalizeRawTagRef(c.tagId),
      createdAt,
    });
  }

  validCoffee.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  return {
    validTags,
    validSessions,
    validCoffee,
    skippedInvalidTags,
    skippedInvalidSessions,
    skippedInvalidCoffee,
    cappedCoffeeCups,
    normalizeRawTagRef,
  };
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
  const safeSettings: Partial<UserSettings> = {};

  if (typeof raw.workDurationMinutes === 'number' && Number.isFinite(raw.workDurationMinutes)) {
    safeSettings.workDurationMinutes = Math.max(
      MIN_DURATION_MINUTES,
      Math.min(MAX_WORK_DURATION_MINUTES, Math.round(raw.workDurationMinutes * 100) / 100)
    );
  }
  if (
    typeof raw.shortBreakDurationMinutes === 'number' &&
    Number.isFinite(raw.shortBreakDurationMinutes)
  ) {
    safeSettings.shortBreakDurationMinutes = Math.max(
      MIN_DURATION_MINUTES,
      Math.min(MAX_SHORT_BREAK_MINUTES, Math.round(raw.shortBreakDurationMinutes * 100) / 100)
    );
  }
  if (
    typeof raw.longBreakDurationMinutes === 'number' &&
    Number.isFinite(raw.longBreakDurationMinutes)
  ) {
    safeSettings.longBreakDurationMinutes = Math.max(
      MIN_DURATION_MINUTES,
      Math.min(MAX_LONG_BREAK_MINUTES, Math.round(raw.longBreakDurationMinutes * 100) / 100)
    );
  }
  if (typeof raw.longBreakInterval === 'number' && Number.isFinite(raw.longBreakInterval)) {
    safeSettings.longBreakInterval = Math.max(
      1,
      Math.min(MAX_LONG_BREAK_INTERVAL, Math.floor(raw.longBreakInterval))
    );
  }
  if (typeof raw.soundVolume === 'number' && Number.isFinite(raw.soundVolume)) {
    safeSettings.soundVolume = Math.max(0, Math.min(1, raw.soundVolume));
  }
  if (typeof raw.soundEnabled === 'boolean') safeSettings.soundEnabled = raw.soundEnabled;
  if (typeof raw.autoStartBreaks === 'boolean') safeSettings.autoStartBreaks = raw.autoStartBreaks;
  if (typeof raw.autoStartPomodoros === 'boolean') {
    safeSettings.autoStartPomodoros = raw.autoStartPomodoros;
  }
  if (typeof raw.keepAwake === 'boolean') safeSettings.keepAwake = raw.keepAwake;

  return Object.keys(safeSettings).length > 0 ? safeSettings : null;
}

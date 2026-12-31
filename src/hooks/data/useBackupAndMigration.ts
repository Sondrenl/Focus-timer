import React, { useCallback, useRef } from 'react';
import { Tag } from '../../types/tag';
import { CompletedSession } from '../../types/session';
import { BackupData } from '../../types/user';
import { CoffeeCup } from '../../types/coffee';
import { UserSettings } from '../../types/settings';
import { LAST_DAY_RESET_STORAGE_KEY } from '../../utils/newDayCheck';
import {
  tagRepository,
  sessionRepository,
  coffeeRepository,
  telemetryTracker,
} from '../../context/services';
import { useAuthProfile } from '../../context/AuthProfileContext';
import { clearCloudSnapshot } from '../../services/storage/cloudSnapshotCache';
import { isQuotaExceededError } from '../../services/storage/LocalStorageService';
import { runAtomicGuestImport } from '../../services/storage/guestRepositories';
import { markGuestDataModified } from '../../services/sync/offlineOutbox';
import {
  ImportBackupOptions,
  ImportBackupResult,
  validateBackupStructure,
  parseAndValidateBackupEntities,
  sanitizeBackupSettings,
  mintUniqueRecordId,
} from '../../utils/backupSanitizers';
import { executeChunkedBackupImport } from './useCloudMigration';
import {
  MAX_BACKUP_TAGS,
  MAX_RECORD_ID_LENGTH,
  MAX_COFFEE_CUPS_PER_DAY,
  createSessionDeduplicator,
} from '../../../convex/defaultData';

export function sanitizeProfileForExport(
  profile: ReturnType<typeof useAuthProfile>['profile'] | null | undefined
): BackupData['profile'] {
  if (!profile) return undefined;
  return {
    displayName: profile.displayName,
    avatarEmoji: profile.avatarEmoji,
    dailyGoalMinutes: profile.dailyGoalMinutes,
  };
}

interface UseBackupAndMigrationParams {
  isAuthenticated: boolean;
  isLoggingOut?: boolean;
  isExpectingCloudSession?: boolean;
  isCloudWriteBlocked?: boolean;
  isSyncGateActive?: boolean;
  profile: ReturnType<typeof useAuthProfile>['profile'];
  settings: ReturnType<typeof useAuthProfile>['settings'];
  updateSettings?: (newSettings: Partial<UserSettings>) => Promise<void>;
  resetProfileToDefaults: ReturnType<typeof useAuthProfile>['resetProfileToDefaults'];
  resetSettingsToDefaults: ReturnType<typeof useAuthProfile>['resetSettingsToDefaults'];
  convexSync: ReturnType<typeof useAuthProfile>['convexSync'];
  tags: Tag[];
  setTags: React.Dispatch<React.SetStateAction<Tag[]>>;
  activeTagId?: string | null;
  setActiveTagId: (id: string | null) => void;
  sessions: CompletedSession[];
  setSessions: React.Dispatch<React.SetStateAction<CompletedSession[]>>;
  coffeeCups: CoffeeCup[];
  setCoffeeCups: React.Dispatch<React.SetStateAction<CoffeeCup[]>>;
  onDataReset?: (scope: 'sessions-only' | 'factory-reset') => void;
}

export function useBackupAndMigration({
  isAuthenticated,
  isLoggingOut = false,
  isExpectingCloudSession = false,
  isCloudWriteBlocked = false,
  isSyncGateActive = false,
  profile,
  settings,
  updateSettings,
  resetProfileToDefaults,
  resetSettingsToDefaults,
  convexSync,
  tags,
  setTags,
  activeTagId = null,
  setActiveTagId,
  sessions,
  setSessions,
  coffeeCups,
  setCoffeeCups,
  onDataReset,
}: UseBackupAndMigrationParams) {
  const {
    isConvexConfigured,
    isConvexConnected,
    convexUser,
    mutations: convexMutations,
  } = convexSync;
  const isCloudMode = isConvexConfigured && isAuthenticated;

  const liveStateRef = useRef({
    isAuthenticated,
    isLoggingOut,
    isExpectingCloudSession,
    isCloudWriteBlocked,
    isSyncGateActive,
    isConvexConnected,
    currentUserId: (convexUser?.id ?? null) as string | null,
    activeTagId,
  });
  liveStateRef.current = {
    isAuthenticated,
    isLoggingOut,
    isExpectingCloudSession,
    isCloudWriteBlocked,
    isSyncGateActive,
    isConvexConnected,
    currentUserId: convexUser?.id ?? null,
    activeTagId,
  };
  const isImportingRef = useRef(false);

  const exportBackup = useCallback((): BackupData => {
    const sortedSessions = [...sessions].sort(
      (a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime()
    );
    const sortedCoffee = [...coffeeCups].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    return {
      version: '3.1.0',
      exportedAt: new Date().toISOString(),
      profile: sanitizeProfileForExport(profile),
      tags,
      sessions: sortedSessions,
      coffeeCups: sortedCoffee,
      settings,
    };
  }, [sessions, coffeeCups, profile, tags, settings]);

  const importBackup = useCallback(
    async (
      rawData: BackupData,
      options: ImportBackupOptions = {}
    ): Promise<ImportBackupResult> => {
      if (isImportingRef.current) {
        throw new Error('An import is already in progress.');
      }

      const state = liveStateRef.current;
      if (
        state.isCloudWriteBlocked ||
        state.isSyncGateActive ||
        state.isLoggingOut ||
        (!isCloudMode && state.isExpectingCloudSession)
      ) {
        throw new Error('Cloud session is still syncing. Please try again in a moment.');
      }

      const validatedData = validateBackupStructure(rawData);
      const { validTags, validSessions, validCoffee } =
        parseAndValidateBackupEntities(validatedData);
      const safeSettings = options.overwriteSettings
        ? sanitizeBackupSettings(validatedData.settings)
        : null;

      const applyOptionalSettings = async (
        counts: { tagsAdded: number; sessionsAdded: number; coffeeAdded: number },
        assertValid: () => void
      ): Promise<boolean> => {
        if (!safeSettings || Object.keys(safeSettings).length === 0 || !updateSettings) {
          return false;
        }
        assertValid();
        try {
          await updateSettings(safeSettings);
          return true;
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'unknown error';
          throw new Error(
            `Data merged (${counts.sessionsAdded} sessions, ${counts.tagsAdded} tags, ${counts.coffeeAdded} coffee cups), but settings could not be updated: ${reason}`
          );
        }
      };

      isImportingRef.current = true;
      try {
        if (isCloudMode) {
          const startUserId = liveStateRef.current.currentUserId;
          if (!startUserId) {
            throw new Error('Cloud session is still syncing. Please try again in a moment.');
          }

          const assertCloudValid = () => {
            const cur = liveStateRef.current;
            if (
              !cur.isAuthenticated ||
              cur.isLoggingOut ||
              cur.isSyncGateActive ||
              cur.isCloudWriteBlocked ||
              cur.currentUserId !== startUserId
            ) {
              throw new Error('Import aborted because your account session changed.');
            }
            if (cur.isConvexConnected === false) {
              throw new Error('Cloud backup import requires an active internet connection.');
            }
          };

          assertCloudValid();

          const counts = await executeChunkedBackupImport({
            tags: validTags,
            sessions: validSessions.map((s) => ({
              id: s.id || undefined,
              tagId: s.tagId || undefined,
              sessionType: s.sessionType,
              durationSeconds: s.durationSeconds,
              completedAt: s.completedAt,
              timerRunId: s.timerRunId || undefined,
            })),
            coffeeCups: validCoffee.map((c) => ({
              id: c.id || undefined,
              date: c.date,
              tagId: c.tagId || undefined,
              createdAt: c.createdAt,
            })),
            assertCanContinue: assertCloudValid,
            importBackupChunk: (payload) => convexMutations.importBackup(payload),
          });

          const settingsApplied = await applyOptionalSettings(counts, assertCloudValid);
          return { ...counts, settingsApplied };
        }

        const assertGuestValid = () => {
          const cur = liveStateRef.current;
          if (
            cur.isAuthenticated ||
            cur.isExpectingCloudSession ||
            cur.isSyncGateActive ||
            cur.isCloudWriteBlocked ||
            cur.isLoggingOut
          ) {
            throw new Error('Import aborted because your account session changed.');
          }
        };

        assertGuestValid();
        const idCounter = { value: 0 };
        const pickRecordId = (
          rawId: string,
          prefix: 'session' | 'cup',
          used: Set<string>
        ): string => {
          if (rawId && rawId.length <= MAX_RECORD_ID_LENGTH && !used.has(rawId)) {
            used.add(rawId);
            return rawId;
          }
          return mintUniqueRecordId(prefix, used, idCounter);
        };
        let mergeOutcome: { tagsAdded: number; sessionsAdded: number; coffeeAdded: number };

        try {
          const committed = await runAtomicGuestImport(
            { tagRepository, sessionRepository, coffeeRepository },
            ({ tags: existingTags, sessions: existingSessions, coffeeCups: existingCoffee }) => {
              assertGuestValid();

              const existingTagIds = new Set(existingTags.map((t) => t.id));
              const existingTagByName = new Map(
                existingTags.map((t) => [t.name.toLowerCase().trim(), t.id])
              );
              const tagIdRemap = new Map(existingTags.map((t) => [t.id, t.id]));
              const newTags: Tag[] = [];

              for (const t of validTags) {
                const nameKey = t.name.toLowerCase().trim();
                const matchedId = existingTagByName.get(nameKey);
                if (matchedId) {
                  tagIdRemap.set(t.id, matchedId);
                  continue;
                }
                const canonicalId = existingTagIds.has(t.id)
                  ? mintUniqueRecordId('tag', existingTagIds, idCounter)
                  : t.id;
                existingTagIds.add(canonicalId);
                existingTagByName.set(nameKey, canonicalId);
                tagIdRemap.set(t.id, canonicalId);
                newTags.push({ ...t, id: canonicalId });
              }

              const finalTags = [...existingTags, ...newTags];
              if (finalTags.length > MAX_BACKUP_TAGS) {
                throw new Error(`Cannot exceed maximum limit of ${MAX_BACKUP_TAGS} tags.`);
              }

              const resolveTagId = (rawTagId?: string | null): string | null => {
                if (!rawTagId) return null;
                const mapped = tagIdRemap.get(rawTagId) ?? rawTagId;
                return existingTagIds.has(mapped) ? mapped : null;
              };

              const existingSessionIds = new Set(existingSessions.map((s) => s.id));
              const sessionDeduper = createSessionDeduplicator();
              for (const s of existingSessions) {
                const ms = Date.parse(s.completedAt);
                if (!Number.isNaN(ms)) {
                  sessionDeduper.addExisting({
                    sessionType: s.sessionType,
                    completedAt: s.completedAt,
                    completedAtMs: ms,
                    timerRunId: s.timerRunId || undefined,
                  });
                }
              }

              const newSessions: CompletedSession[] = [];
              for (const s of validSessions) {
                const ms = Date.parse(s.completedAt);
                if (Number.isNaN(ms)) continue;
                if (
                  !sessionDeduper.tryAccept({
                    sessionType: s.sessionType,
                    completedAt: s.completedAt,
                    completedAtMs: ms,
                    timerRunId: s.timerRunId || undefined,
                  })
                ) {
                  continue;
                }
                newSessions.push({
                  ...s,
                  id: pickRecordId(s.id, 'session', existingSessionIds),
                  tagId: resolveTagId(s.tagId),
                });
              }

              const existingCupIds = new Set(existingCoffee.map((c) => c.id));
              const existingCupKeys = new Set<string>();
              const cupCountByDate = new Map<string, number>();
              for (const c of existingCoffee) {
                existingCupKeys.add(`${c.date}-${c.createdAt}`);
                cupCountByDate.set(c.date, (cupCountByDate.get(c.date) ?? 0) + 1);
              }

              const newCoffee: CoffeeCup[] = [];
              for (const c of validCoffee) {
                const key = `${c.date}-${c.createdAt}`;
                const dayCount = cupCountByDate.get(c.date) ?? 0;
                if (existingCupKeys.has(key) || dayCount >= MAX_COFFEE_CUPS_PER_DAY) continue;
                existingCupKeys.add(key);
                cupCountByDate.set(c.date, dayCount + 1);
                newCoffee.push({
                  ...c,
                  id: pickRecordId(c.id, 'cup', existingCupIds),
                  tagId: resolveTagId(c.tagId),
                });
              }

              return {
                tags: finalTags,
                sessions: [...existingSessions, ...newSessions].sort(
                  (a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt)
                ),
                coffeeCups: [...existingCoffee, ...newCoffee],
                result: {
                  tagsAdded: newTags.length,
                  sessionsAdded: newSessions.length,
                  coffeeAdded: newCoffee.length,
                },
              };
            },
            (committedState) => {
              setTags(committedState.tags);
              setSessions(committedState.sessions);
              setCoffeeCups(committedState.coffeeCups);
              const currentActiveId = liveStateRef.current.activeTagId;
              if (
                !currentActiveId ||
                !committedState.tags.some((t) => t.id === currentActiveId && !t.isArchived)
              ) {
                setActiveTagId(committedState.tags.find((t) => !t.isArchived)?.id ?? null);
              }
            }
          );

          mergeOutcome = committed.result;
        } catch (err) {
          if (isQuotaExceededError(err)) {
            const quotaError = new Error(
              'Browser storage is full. Free up space or sign in with Google to import this backup.'
            );
            quotaError.name = 'QuotaExceededError';
            throw quotaError;
          }
          throw err;
        }

        if (mergeOutcome.tagsAdded + mergeOutcome.sessionsAdded + mergeOutcome.coffeeAdded > 0) {
          markGuestDataModified();
        }

        const settingsApplied = await applyOptionalSettings(mergeOutcome, assertGuestValid);
        return { ...mergeOutcome, settingsApplied };
      } finally {
        isImportingRef.current = false;
      }
    },
    [
      isCloudMode,
      convexMutations,
      updateSettings,
      setTags,
      setSessions,
      setCoffeeCups,
      setActiveTagId,
    ]
  );

  const resetAllData = useCallback(
    async (scope: 'sessions-only' | 'factory-reset'): Promise<void> => {
      if (
        liveStateRef.current.isCloudWriteBlocked ||
        (!isCloudMode && liveStateRef.current.isExpectingCloudSession)
      ) {
        throw new Error('Cloud session is still syncing. Please try again in a moment.');
      }

      await sessionRepository.clear();
      await coffeeRepository.clear();
      await telemetryTracker.clearAll();
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(LAST_DAY_RESET_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      setSessions([]);
      setCoffeeCups([]);

      if (scope === 'factory-reset') {
        clearCloudSnapshot();
        const defaultTags = await tagRepository.resetToDefaults();
        await resetSettingsToDefaults();
        await resetProfileToDefaults();

        setTags(defaultTags);
        setActiveTagId(defaultTags[0]?.id || null);
      }

      onDataReset?.(scope);

      if (isCloudMode) {
        await convexMutations.clearSessions({});
        await convexMutations.clearCoffee({});
        if (convexMutations.clearTelemetry) {
          await convexMutations.clearTelemetry({});
        }
        if (scope === 'factory-reset') {
          await convexMutations.resetTags({});
        }
      }
    },
    [
      isCloudMode,
      convexMutations,
      resetSettingsToDefaults,
      resetProfileToDefaults,
      setActiveTagId,
      setSessions,
      setCoffeeCups,
      setTags,
      onDataReset,
    ]
  );

  return {
    exportBackup,
    importBackup,
    resetAllData,
  };
}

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
  sanitizeProfileForExport,
  validateBackupStructure,
  parseAndValidateBackupEntities,
  sanitizeBackupSettings,
  mintUniqueRecordId,
} from '../../utils/backupSanitizers';
import {
  executeChunkedBackupImport,
  type useCloudMigration,
} from './useCloudMigration';
import {
  MAX_BACKUP_TAGS,
  MAX_COFFEE_CUPS_PER_DAY,
  createSessionDeduplicator,
} from '../../../convex/defaultData';

export { sanitizeProfileForExport };

interface UseBackupAndMigrationParams {
  isAuthenticated: boolean;
  isLoggingOut?: boolean;
  isExpectingCloudSession?: boolean;
  isCloudUserHydrating?: boolean;
  isCloudWriteBlocked?: boolean;
  isSyncGateActive?: boolean;
  profile: ReturnType<typeof useAuthProfile>['profile'];
  settings: ReturnType<typeof useAuthProfile>['settings'];
  updateSettings?: (newSettings: Partial<UserSettings>) => Promise<void>;
  resetProfileToDefaults: ReturnType<typeof useAuthProfile>['resetProfileToDefaults'];
  resetSettingsToDefaults: ReturnType<typeof useAuthProfile>['resetSettingsToDefaults'];
  convexSync: ReturnType<typeof useAuthProfile>['convexSync'];
  syncBackupToConvexChunked?: ReturnType<typeof useCloudMigration>['syncBackupToConvexChunked'];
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
  isCloudUserHydrating = false,
  isCloudWriteBlocked = false,
  isSyncGateActive = false,
  profile,
  settings,
  updateSettings,
  resetProfileToDefaults,
  resetSettingsToDefaults,
  convexSync,
  syncBackupToConvexChunked,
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

  const isAuthenticatedRef = useRef<boolean>(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const isLoggingOutRef = useRef<boolean>(isLoggingOut);
  isLoggingOutRef.current = isLoggingOut;
  const isExpectingCloudSessionRef = useRef<boolean>(isExpectingCloudSession);
  isExpectingCloudSessionRef.current = isExpectingCloudSession;
  const isCloudWriteBlockedRef = useRef<boolean>(isCloudWriteBlocked || isCloudUserHydrating);
  isCloudWriteBlockedRef.current = isCloudWriteBlocked || isCloudUserHydrating;
  const isSyncGateActiveRef = useRef<boolean>(isSyncGateActive);
  isSyncGateActiveRef.current = isSyncGateActive;
  const isConvexConnectedRef = useRef<boolean>(isConvexConnected);
  isConvexConnectedRef.current = isConvexConnected;
  const currentUserIdRef = useRef<string | null>(convexUser?.id ?? null);
  currentUserIdRef.current = convexUser?.id ?? null;
  const activeTagIdRef = useRef<string | null>(activeTagId);
  activeTagIdRef.current = activeTagId;
  const isImportingRef = useRef<boolean>(false);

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

      if (
        isCloudWriteBlockedRef.current ||
        isSyncGateActiveRef.current ||
        isLoggingOutRef.current ||
        (!isCloudMode && isExpectingCloudSessionRef.current)
      ) {
        throw new Error('Cloud session is still syncing. Please try again in a moment.');
      }

      const validatedData = validateBackupStructure(rawData);
      const { validTags, validSessions, validCoffee } =
        parseAndValidateBackupEntities(validatedData);
      const safeSettings = options.overwriteSettings
        ? sanitizeBackupSettings(validatedData.settings)
        : null;

      isImportingRef.current = true;
      try {
        if (isCloudMode) {
          const startUserId = currentUserIdRef.current;
          if (!startUserId) {
            throw new Error('Cloud session is still syncing. Please try again in a moment.');
          }
          if (isConvexConnectedRef.current === false) {
            throw new Error('Cloud backup import requires an active internet connection.');
          }

          const assertCloudImportStillValid = () => {
            if (
              !isAuthenticatedRef.current ||
              isLoggingOutRef.current ||
              isSyncGateActiveRef.current ||
              isCloudWriteBlockedRef.current ||
              currentUserIdRef.current !== startUserId
            ) {
              throw new Error('Import aborted because your account session changed.');
            }
            if (isConvexConnectedRef.current === false) {
              throw new Error('Cloud backup import requires an active internet connection.');
            }
          };

          const tagsPayload = validTags.map((t) => ({
            id: t.id,
            name: t.name,
            color: t.color,
            isArchived: t.isArchived,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
          }));
          const sessionsPayload = validSessions.map((s) => ({
            id: s.id,
            tagId: s.tagId || undefined,
            sessionType: s.sessionType,
            durationSeconds: s.durationSeconds,
            completedAt: s.completedAt,
            timerRunId: s.timerRunId || undefined,
          }));
          const coffeePayload = validCoffee.map((c) => ({
            id: c.id,
            date: c.date,
            tagId: c.tagId || undefined,
            createdAt: c.createdAt,
          }));

          const counts = syncBackupToConvexChunked
            ? await syncBackupToConvexChunked(
                tagsPayload,
                sessionsPayload,
                coffeePayload,
                { assertCanContinue: assertCloudImportStillValid }
              )
            : await executeChunkedBackupImport({
                tags: tagsPayload,
                sessions: sessionsPayload,
                coffeeCups: coffeePayload,
                assertCanContinue: assertCloudImportStillValid,
                importBackupChunk: (payload) => convexMutations.importBackup(payload),
              });

          let settingsApplied = false;
          if (safeSettings && Object.keys(safeSettings).length > 0 && updateSettings) {
            assertCloudImportStillValid();
            try {
              await updateSettings(safeSettings);
              settingsApplied = true;
            } catch (settingsErr) {
              const reason =
                settingsErr instanceof Error ? settingsErr.message : 'unknown error';
              throw new Error(
                `Data merged (${counts.sessionsAdded} sessions, ${counts.tagsAdded} tags, ${counts.coffeeAdded} coffee cups), but settings could not be updated: ${reason}`
              );
            }
          }

          return {
            tagsAdded: counts.tagsAdded,
            sessionsAdded: counts.sessionsAdded,
            coffeeAdded: counts.coffeeAdded,
            settingsApplied,
          };
        }

        const assertGuestImportStillValid = () => {
          if (
            isAuthenticatedRef.current ||
            isExpectingCloudSessionRef.current ||
            isSyncGateActiveRef.current ||
            isCloudWriteBlockedRef.current ||
            isLoggingOutRef.current
          ) {
            throw new Error('Import aborted because your account session changed.');
          }
        };

        assertGuestImportStillValid();

        const idCounter = { value: 0 };
        let mergeOutcome: { tagsAdded: number; sessionsAdded: number; coffeeAdded: number };

        try {
          const committed = await runAtomicGuestImport(
            {
              tagRepository,
              sessionRepository,
              coffeeRepository,
            },
            ({ tags: existingTags, sessions: existingSessions, coffeeCups: existingCoffee }) => {
              assertGuestImportStillValid();

              const existingTagIds = new Set(existingTags.map((t) => t.id));
              const existingTagByName = new Map(
                existingTags.map((t) => [t.name.toLowerCase().trim(), t.id])
              );
              const tagIdRemap = new Map<string, string>();
              for (const t of existingTags) {
                tagIdRemap.set(t.id, t.id);
              }

              const newTagsToKeep: Tag[] = [];
              let tagsAdded = 0;

              for (const t of validTags) {
                const nameKey = t.name.toLowerCase().trim();
                const matchedId = existingTagByName.get(nameKey);
                if (matchedId) {
                  tagIdRemap.set(t.id, matchedId);
                } else {
                  const canonicalId = existingTagIds.has(t.id)
                    ? mintUniqueRecordId('tag', existingTagIds, idCounter)
                    : t.id;
                  existingTagIds.add(canonicalId);
                  existingTagByName.set(nameKey, canonicalId);
                  tagIdRemap.set(t.id, canonicalId);
                  newTagsToKeep.push({ ...t, id: canonicalId });
                  tagsAdded += 1;
                }
              }

              const finalTags = [...existingTags, ...newTagsToKeep];
              if (finalTags.length > MAX_BACKUP_TAGS) {
                throw new Error(`Cannot exceed maximum limit of ${MAX_BACKUP_TAGS} tags.`);
              }

              const resolveMergedTagId = (rawTagId?: string | null): string | null => {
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

              const newSessionsToKeep: CompletedSession[] = [];
              let sessionsAdded = 0;

              for (const s of validSessions) {
                const completedAtMs = Date.parse(s.completedAt);
                if (Number.isNaN(completedAtMs)) continue;
                if (
                  !sessionDeduper.tryAccept({
                    sessionType: s.sessionType,
                    completedAt: s.completedAt,
                    completedAtMs,
                    timerRunId: s.timerRunId || undefined,
                  })
                ) {
                  continue;
                }

                const safeSessionId = existingSessionIds.has(s.id)
                  ? mintUniqueRecordId('session', existingSessionIds, idCounter)
                  : s.id;
                existingSessionIds.add(safeSessionId);

                newSessionsToKeep.push({
                  ...s,
                  id: safeSessionId,
                  tagId: resolveMergedTagId(s.tagId),
                });
                sessionsAdded += 1;
              }

              const finalSessions = [...existingSessions, ...newSessionsToKeep].sort(
                (a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt)
              );

              const existingCupIds = new Set(existingCoffee.map((c) => c.id));
              const existingCupKeys = new Set<string>();
              const cupCountByDate = new Map<string, number>();

              for (const c of existingCoffee) {
                existingCupKeys.add(`${c.date}-${c.createdAt}`);
                cupCountByDate.set(c.date, (cupCountByDate.get(c.date) ?? 0) + 1);
              }

              const newCoffeeToKeep: CoffeeCup[] = [];
              let coffeeAdded = 0;

              for (const c of validCoffee) {
                const cupKey = `${c.date}-${c.createdAt}`;
                if (existingCupKeys.has(cupKey)) {
                  continue;
                }
                const currentDayCount = cupCountByDate.get(c.date) ?? 0;
                if (currentDayCount >= MAX_COFFEE_CUPS_PER_DAY) {
                  continue;
                }
                existingCupKeys.add(cupKey);
                cupCountByDate.set(c.date, currentDayCount + 1);

                const safeCupId = existingCupIds.has(c.id)
                  ? mintUniqueRecordId('cup', existingCupIds, idCounter)
                  : c.id;
                existingCupIds.add(safeCupId);

                newCoffeeToKeep.push({
                  ...c,
                  id: safeCupId,
                  tagId: resolveMergedTagId(c.tagId),
                });
                coffeeAdded += 1;
              }

              const finalCoffee = [...existingCoffee, ...newCoffeeToKeep].sort(
                (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
              );

              return {
                tags: finalTags,
                sessions: finalSessions,
                coffeeCups: finalCoffee,
                result: { tagsAdded, sessionsAdded, coffeeAdded },
              };
            },
            (committedState) => {
              setTags(committedState.tags);
              setSessions(committedState.sessions);
              setCoffeeCups(committedState.coffeeCups);
              const currentActiveId = activeTagIdRef.current;
              if (
                !currentActiveId ||
                !committedState.tags.some((t) => t.id === currentActiveId && !t.isArchived)
              ) {
                const nextActive = committedState.tags.find((t) => !t.isArchived);
                setActiveTagId(nextActive?.id ?? null);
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

        if (
          mergeOutcome.tagsAdded > 0 ||
          mergeOutcome.sessionsAdded > 0 ||
          mergeOutcome.coffeeAdded > 0
        ) {
          markGuestDataModified();
        }

        let settingsApplied = false;
        if (safeSettings && Object.keys(safeSettings).length > 0 && updateSettings) {
          assertGuestImportStillValid();
          try {
            await updateSettings(safeSettings);
            settingsApplied = true;
          } catch (settingsErr) {
            const reason =
              settingsErr instanceof Error ? settingsErr.message : 'unknown error';
            throw new Error(
              `Data merged (${mergeOutcome.sessionsAdded} sessions, ${mergeOutcome.tagsAdded} tags, ${mergeOutcome.coffeeAdded} coffee cups), but settings could not be updated: ${reason}`
            );
          }
        }

        return {
          ...mergeOutcome,
          settingsApplied,
        };
      } finally {
        isImportingRef.current = false;
      }
    },
    [
      isCloudMode,
      convexMutations,
      syncBackupToConvexChunked,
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
        isCloudWriteBlockedRef.current ||
        (!isCloudMode && isExpectingCloudSessionRef.current)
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

// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from './helpers/reactHookHarness';
import { LocalStorageService } from '../src/services/storage/LocalStorageService';
import {
  TagRepository,
  SessionRepository,
  CoffeeRepository,
} from '../src/services/storage/guestRepositories';
import type { BackupData } from '../src/types/user';
import type { Tag } from '../src/types/tag';
import type { CompletedSession } from '../src/types/session';
import type { CoffeeCup } from '../src/types/coffee';

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  const h = await vi.importActual<typeof import('./helpers/reactHookHarness')>(
    './helpers/reactHookHarness'
  );
  return {
    ...actual,
    useState: h.harnessUseState,
    useEffect: h.harnessUseEffect,
    useRef: h.harnessUseRef,
    useCallback: h.harnessUseCallback,
    useMemo: h.harnessUseMemo,
  };
});

let mockStorage = new Map<string, string>();
let quotaFailKey: string | null = null;
let fakeLocalStorageService: LocalStorageService;
let mockTagRepo: TagRepository;
let mockSessionRepo: SessionRepository;
let mockCoffeeRepo: CoffeeRepository;

function setupFreshStorage() {
  mockStorage = new Map<string, string>();
  quotaFailKey = null;
  const rawStorage = {
    getItem: (k: string) => mockStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (quotaFailKey && k.includes(quotaFailKey)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      mockStorage.set(k, v);
    },
    removeItem: (k: string) => {
      mockStorage.delete(k);
    },
    clear: () => {
      mockStorage.clear();
    },
    key: (i: number) => Array.from(mockStorage.keys())[i] ?? null,
    get length() {
      return mockStorage.size;
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: rawStorage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: rawStorage,
      location: { hostname: 'localhost' },
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    configurable: true,
    writable: true,
  });

  fakeLocalStorageService = new LocalStorageService('test_import:');
  mockTagRepo = new TagRepository(fakeLocalStorageService);
  mockSessionRepo = new SessionRepository(fakeLocalStorageService);
  mockCoffeeRepo = new CoffeeRepository(fakeLocalStorageService);
}

vi.mock('../src/context/services', () => ({
  get tagRepository() {
    return mockTagRepo;
  },
  get sessionRepository() {
    return mockSessionRepo;
  },
  get coffeeRepository() {
    return mockCoffeeRepo;
  },
  telemetryTracker: {
    clearAll: vi.fn(async () => {}),
  },
}));

import {
  validateBackupStructure,
  parseAndValidateBackupEntities,
  sanitizeBackupSettings,
} from '../src/utils/backupSanitizers';
import { executeChunkedBackupImport } from '../src/hooks/data/useCloudMigration';
import { useBackupAndMigration } from '../src/hooks/data/useBackupAndMigration';
import { DEFAULT_SETTINGS } from '../src/types/settings';
import { DEFAULT_PROFILE } from '../src/types/user';

function createDeferred<T>() {
  let resolve!: (val: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeBaseHookProps(
  overrides: Partial<Parameters<typeof useBackupAndMigration>[0]> = {}
): Parameters<typeof useBackupAndMigration>[0] {
  return {
    isAuthenticated: false,
    isLoggingOut: false,
    isExpectingCloudSession: false,
    isCloudUserHydrating: false,
    isCloudWriteBlocked: false,
    isSyncGateActive: false,
    profile: { ...DEFAULT_PROFILE },
    settings: { ...DEFAULT_SETTINGS },
    updateSettings: vi.fn(async () => {}),
    resetProfileToDefaults: vi.fn(async () => ({ ...DEFAULT_PROFILE })),
    resetSettingsToDefaults: vi.fn(async () => ({ ...DEFAULT_SETTINGS })),
    convexSync: {
      isConvexConfigured: true,
      isConvexConnected: true,
      convexUser: null,
      convexCoffee: [],
      convexSessions: [],
      mutations: {
        importBackup: vi.fn(async () => ({
          success: true,
          tagsAdded: 0,
          sessionsAdded: 0,
          coffeeAdded: 0,
        })),
        clearSessions: vi.fn(async () => true),
        clearCoffee: vi.fn(async () => true),
        clearTelemetry: vi.fn(async () => true),
        resetTags: vi.fn(async () => []),
      },
    } as unknown as Parameters<typeof useBackupAndMigration>[0]['convexSync'],
    tags: [],
    setTags: vi.fn(),
    activeTagId: null,
    setActiveTagId: vi.fn(),
    sessions: [],
    setSessions: vi.fn(),
    coffeeCups: [],
    setCoffeeCups: vi.fn(),
    ...overrides,
  };
}

describe('backupSanitizers', () => {
  const fixedNowMs = Date.parse('2026-06-15T12:00:00.000Z');

  it('rejects malformed backup structures and oversized arrays', () => {
    expect(() => validateBackupStructure(null)).toThrow('Invalid backup file format.');
    expect(() => validateBackupStructure([])).toThrow('Invalid backup file format.');
    expect(() => validateBackupStructure({})).toThrow('Invalid backup file format.');
    expect(() => validateBackupStructure({ tags: 'not-array' })).toThrow(
      'Invalid backup file format.'
    );
    expect(() =>
      validateBackupStructure({
        tags: Array.from({ length: 101 }, (_, i) => ({ name: `T${i}`, color: '#000' })),
      })
    ).toThrow(/maximum 100/);
  });

  it('mints collision-safe IDs, enforces calendar/future bounds, and caps coffee cups at 50/day', () => {
    const backup: BackupData = {
      version: '3.1.0',
      exportedAt: '2026-06-15T10:00:00.000Z',
      tags: [
        {
          id: 'dup-tag',
          name: 'Tag A',
          color: '#7E57C2',
          isArchived: false,
          createdAt: '2026-06-01T10:00:00.000Z',
        },
        {
          id: 'dup-tag',
          name: 'Tag B',
          color: '#5C6BC0',
          isArchived: false,
          createdAt: '2026-06-01T10:00:00.000Z',
        },
      ],
      sessions: [
        {
          id: 'dup-s',
          tagId: 'dup-tag',
          sessionType: 'WORK',
          durationSeconds: 1500,
          completedAt: '2026-06-10T10:00:00.000Z',
        },
        {
          id: 'dup-s',
          tagId: 'dup-tag',
          sessionType: 'WORK',
          durationSeconds: 1500,
          completedAt: '2026-06-10T11:00:00.000Z',
        },
        {
          id: 'bad-rollover',
          tagId: null,
          sessionType: 'WORK',
          durationSeconds: 1500,
          completedAt: '2026-02-30T10:00:00.000Z',
        },
        {
          id: 'future-s',
          tagId: null,
          sessionType: 'WORK',
          durationSeconds: 1500,
          completedAt: '2026-06-17T10:00:00.000Z',
        },
      ],
      coffeeCups: [
        ...Array.from({ length: 55 }, (_, i) => ({
          id: i === 0 || i === 1 ? 'dup-c' : `c-${i}`,
          date: '2026-06-10',
          tagId: 'dup-tag',
          createdAt: `2026-06-10T08:${String(i).padStart(2, '0')}:00.000Z`,
        })),
        {
          id: 'bad-date-cup',
          date: '2026-02-29',
          tagId: null,
          createdAt: '2026-02-28T08:00:00.000Z',
        },
        {
          id: 'future-cup',
          date: '2026-06-20',
          tagId: null,
          createdAt: '2026-06-10T08:00:00.000Z',
        },
      ],
    };

    const parsed = parseAndValidateBackupEntities(backup, fixedNowMs);
    expect(parsed.validTags).toHaveLength(2);
    expect(new Set(parsed.validTags.map((t) => t.id)).size).toBe(2);

    expect(parsed.validSessions).toHaveLength(2);
    expect(new Set(parsed.validSessions.map((s) => s.id)).size).toBe(2);
    expect(parsed.skippedInvalidSessions).toBe(2);

    expect(parsed.validCoffee).toHaveLength(50);
    expect(new Set(parsed.validCoffee.map((c) => c.id)).size).toBe(50);
    expect(parsed.cappedCoffeeCups).toBe(5);
    expect(parsed.skippedInvalidCoffee).toBe(2);
  });

  it('sanitizes settings while omitting notificationsEnabled and clamping bounds', () => {
    const res = sanitizeBackupSettings({
      workDurationMinutes: 999,
      shortBreakDurationMinutes: 0.001,
      longBreakDurationMinutes: 300,
      longBreakInterval: 4.9,
      soundVolume: 2,
      soundEnabled: false,
      notificationsEnabled: true,
      autoStartBreaks: true,
      autoStartPomodoros: false,
      keepAwake: true,
    });

    expect(res).toEqual({
      workDurationMinutes: 360,
      shortBreakDurationMinutes: 0.01,
      longBreakDurationMinutes: 180,
      longBreakInterval: 4,
      soundVolume: 1,
      soundEnabled: false,
      autoStartBreaks: true,
      autoStartPomodoros: false,
      keepAwake: true,
    });
    expect(res && 'notificationsEnabled' in res).toBe(false);
    expect(sanitizeBackupSettings({ notificationsEnabled: true })).toBeNull();
  });
});

describe('useBackupAndMigration importBackup (guest & cloud integration)', () => {
  beforeEach(() => {
    setupFreshStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('merges guest data with collision-safe IDs, combined 50/day cap, and opt-in settings', async () => {
    const existingTag: Tag = {
      id: 'tag-existing',
      name: 'Study & Learning',
      color: '#5C6BC0',
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await mockTagRepo.saveAll([existingTag]);

    const existingSession: CompletedSession = {
      id: 'shared-s-id',
      tagId: 'tag-existing',
      sessionType: 'WORK',
      durationSeconds: 1500,
      completedAt: '2026-03-01T09:00:00.000Z',
    };
    await mockSessionRepo.saveAll([existingSession]);

    const existingCups: CoffeeCup[] = Array.from({ length: 48 }, (_, i) => ({
      id: i === 0 ? 'shared-c-id' : `ec-${i}`,
      date: '2026-03-01',
      tagId: 'tag-existing',
      createdAt: `2026-03-01T07:${String(i).padStart(2, '0')}:00.000Z`,
    }));
    await mockCoffeeRepo.saveAll(existingCups);

    const setTags = vi.fn();
    const setSessions = vi.fn();
    const setCoffeeCups = vi.fn();
    const updateSettings = vi.fn(async () => {});

    const hook = renderHook(
      useBackupAndMigration,
      makeBaseHookProps({
        setTags,
        setSessions,
        setCoffeeCups,
        updateSettings,
      })
    );

    const backup: BackupData = {
      version: '3.1.0',
      exportedAt: '2026-03-02T00:00:00.000Z',
      profile: {
        displayName: 'Should Not Overwrite',
        avatarEmoji: 'icon:flame',
        dailyGoalMinutes: 999,
      },
      settings: {
        workDurationMinutes: 40,
        notificationsEnabled: true,
      },
      tags: [
        {
          id: 'incoming-study',
          name: 'Study & Learning',
          color: '#000000',
          isArchived: false,
          createdAt: '2026-02-01T00:00:00.000Z',
        },
        {
          id: 'tag-existing', // ID collision with different name
          name: 'Brand New Tag',
          color: '#00897B',
          isArchived: false,
          createdAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      sessions: [
        {
          id: 'shared-s-id', // ID collision with different timestamp
          tagId: 'incoming-study',
          sessionType: 'WORK',
          durationSeconds: 1800,
          completedAt: '2026-03-01T12:00:00.000Z',
        },
        {
          id: 's-new-2',
          tagId: 'tag-existing', // maps to Brand New Tag
          sessionType: 'WORK',
          durationSeconds: 1200,
          completedAt: '2026-03-01T14:00:00.000Z',
        },
      ],
      coffeeCups: Array.from({ length: 5 }, (_, i) => ({
        id: i === 0 ? 'shared-c-id' : `inc-c-${i}`,
        date: '2026-03-01',
        tagId: 'incoming-study',
        createdAt: `2026-03-01T11:${String(i).padStart(2, '0')}:00.000Z`,
      })),
    };

    const result = await hook.result.importBackup(backup, { overwriteSettings: false });
    expect(result).toEqual({
      tagsAdded: 1,
      sessionsAdded: 2,
      coffeeAdded: 2,
      settingsApplied: false,
    });
    expect(updateSettings).not.toHaveBeenCalled();

    const storedSessions = await mockSessionRepo.getAll();
    expect(storedSessions).toHaveLength(3);
    expect(new Set(storedSessions.map((s) => s.id)).size).toBe(3);

    const storedCups = await mockCoffeeRepo.getAll();
    expect(storedCups).toHaveLength(50);
    expect(new Set(storedCups.map((c) => c.id)).size).toBe(50);

    // Explicitly opting into settings overwrite updates sanitized settings only (no notificationsEnabled)
    const resultWithSettings = await hook.result.importBackup(backup, {
      overwriteSettings: true,
    });
    expect(resultWithSettings).toEqual({
      tagsAdded: 0,
      sessionsAdded: 0,
      coffeeAdded: 0,
      settingsApplied: true,
    });
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith({ workDurationMinutes: 40 });
  });

  it('rolls back all guest writes cleanly on QuotaExceededError without updating React state', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const initialTag: Tag = {
      id: 'orig-tag',
      name: 'Original Tag',
      color: '#7E57C2',
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const initialSession: CompletedSession = {
      id: 'orig-s',
      tagId: 'orig-tag',
      sessionType: 'WORK',
      durationSeconds: 1500,
      completedAt: '2026-03-01T09:00:00.000Z',
    };
    const initialCup: CoffeeCup = {
      id: 'orig-c',
      date: '2026-03-01',
      tagId: 'orig-tag',
      createdAt: '2026-03-01T09:05:00.000Z',
    };

    await mockTagRepo.saveAll([initialTag]);
    await mockSessionRepo.saveAll([initialSession]);
    await mockCoffeeRepo.saveAll([initialCup]);

    const setTags = vi.fn();
    const setSessions = vi.fn();
    const setCoffeeCups = vi.fn();
    const updateSettings = vi.fn(async () => {});

    const hook = renderHook(
      useBackupAndMigration,
      makeBaseHookProps({ setTags, setSessions, setCoffeeCups, updateSettings })
    );

    // Fail on coffee_cups write AFTER sessions write already succeeded
    quotaFailKey = 'coffee_cups_v1';

    await expect(
      hook.result.importBackup(
        {
          version: '3.1.0',
          exportedAt: '2026-03-02T00:00:00.000Z',
          settings: { workDurationMinutes: 50 },
          tags: [
            {
              id: 'new-tag',
              name: 'New Tag',
              color: '#00897B',
              isArchived: false,
              createdAt: '2026-03-01T00:00:00.000Z',
            },
          ],
          sessions: [
            {
              id: 'new-s',
              tagId: 'new-tag',
              sessionType: 'WORK',
              durationSeconds: 1500,
              completedAt: '2026-03-01T15:00:00.000Z',
            },
          ],
          coffeeCups: [
            {
              id: 'new-c',
              date: '2026-03-01',
              tagId: 'new-tag',
              createdAt: '2026-03-01T15:05:00.000Z',
            },
          ],
        },
        { overwriteSettings: true }
      )
    ).rejects.toMatchObject({ name: 'QuotaExceededError' });

    quotaFailKey = null;
    expect(await mockSessionsOrEmpty()).toEqual([initialSession]);
    expect(await mockCoffeeRepo.getAll()).toEqual([initialCup]);
    expect((await mockTagRepo.getAll()).map((t) => t.id)).toEqual(['orig-tag']);
    expect(setTags).not.toHaveBeenCalled();
    expect(setSessions).not.toHaveBeenCalled();
    expect(setCoffeeCups).not.toHaveBeenCalled();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('serializes concurrent guest mutations with importBackup without clobbering', async () => {
    const hook = renderHook(useBackupAndMigration, makeBaseHookProps());

    const importPromise = hook.result.importBackup({
      version: '3.1.0',
      exportedAt: '2026-03-02T00:00:00.000Z',
      tags: [],
      sessions: [
        {
          id: 'imp-s',
          tagId: null,
          sessionType: 'WORK',
          durationSeconds: 1500,
          completedAt: '2026-03-01T08:00:00.000Z',
        },
      ],
      coffeeCups: [
        {
          id: 'imp-c',
          date: '2026-03-01',
          tagId: null,
          createdAt: '2026-03-01T08:10:00.000Z',
        },
      ],
    });

    const addSessionPromise = mockSessionRepo.add({
      id: 'conc-s',
      tagId: null,
      sessionType: 'WORK',
      durationSeconds: 1500,
      completedAt: '2026-03-01T11:00:00.000Z',
    });
    const addCupPromise = mockCoffeeRepo.addCup('2026-03-01', null);

    await Promise.all([importPromise, addSessionPromise, addCupPromise]);

    const finalSessions = await mockSessionRepo.getAll();
    const finalCups = await mockCoffeeRepo.getAll();
    expect(finalSessions.map((s) => s.id).sort()).toEqual(['conc-s', 'imp-s']);
    expect(finalCups).toHaveLength(2);
  });

  it('chunks >2000 cloud records, aggregates exact server counts, and rejects offline imports', async () => {
    const updateSettings = vi.fn(async () => {});
    const offlineProps = makeBaseHookProps({
      isAuthenticated: true,
      updateSettings,
      convexSync: {
        isConvexConfigured: true,
        isConvexConnected: false,
        convexUser: { id: 'user-1' },
        convexCoffee: [],
        convexSessions: [],
        mutations: { importBackup: vi.fn() },
      } as unknown as Parameters<typeof useBackupAndMigration>[0]['convexSync'],
    });
    const offlineHook = renderHook(useBackupAndMigration, offlineProps);

    await expect(
      offlineHook.result.importBackup({
        version: '3.1.0',
        exportedAt: '2026-03-02T00:00:00.000Z',
        tags: [],
        sessions: [],
        coffeeCups: [],
      })
    ).rejects.toThrow(/active internet connection/);

    const chunkCalls: Array<{
      tags: unknown[];
      sessions: unknown[];
      coffeeCups: unknown[];
    }> = [];
    const importBackupMutation = vi.fn(async (payload) => {
      chunkCalls.push(payload);
      return {
        success: true,
        tagsAdded: chunkCalls.length === 1 ? 1 : 0,
        sessionsAdded: payload.sessions.length,
        coffeeAdded: payload.coffeeCups.length,
      };
    });

    const cloudHook = renderHook(
      useBackupAndMigration,
      makeBaseHookProps({
        isAuthenticated: true,
        updateSettings,
        convexSync: {
          isConvexConfigured: true,
          isConvexConnected: true,
          convexUser: { id: 'user-1' },
          convexCoffee: [],
          convexSessions: [],
          mutations: { importBackup: importBackupMutation },
        } as unknown as Parameters<typeof useBackupAndMigration>[0]['convexSync'],
      })
    );

    const baseMs = Date.parse('2025-02-01T00:00:00.000Z');
    const sessions = Array.from({ length: 2200 }, (_, i) => ({
      id: `cs-${i}`,
      tagId: 'tag-c',
      sessionType: 'WORK' as const,
      durationSeconds: 1500,
      completedAt: new Date(baseMs + (2200 - i) * 60_000).toISOString(), // intentionally unsorted
    }));

    const res = await cloudHook.result.importBackup(
      {
        version: '3.1.0',
        exportedAt: '2026-03-02T00:00:00.000Z',
        tags: [
          {
            id: 'tag-c',
            name: 'Cloud Tag',
            color: '#42A5F5',
            isArchived: false,
            createdAt: '2025-01-01T00:00:00.000Z',
          },
        ],
        sessions,
        coffeeCups: [],
        settings: { shortBreakDurationMinutes: 7 },
      },
      { overwriteSettings: true }
    );

    expect(chunkCalls).toHaveLength(6); // ceil(2200 / 400)
    expect(chunkCalls.every((c) => c.tags.length === 1)).toBe(true);
    expect(res).toEqual({
      tagsAdded: 1,
      sessionsAdded: 2200,
      coffeeAdded: 0,
      settingsApplied: true,
    });
    expect(updateSettings).toHaveBeenCalledWith({ shortBreakDurationMinutes: 7 });
  });

  it('aborts cloud import cleanly on partial failure, sign-out, account switch, sync-gate, or disconnect mid-import', async () => {
    const baseMs = Date.parse('2025-03-01T00:00:00.000Z');
    const largeBackup: BackupData = {
      version: '3.1.0',
      exportedAt: '2026-03-02T00:00:00.000Z',
      tags: [],
      sessions: Array.from({ length: 1200 }, (_, i) => ({
        id: `s-${i}`,
        tagId: null,
        sessionType: 'WORK',
        durationSeconds: 1500,
        completedAt: new Date(baseMs + i * 60_000).toISOString(),
      })),
      settings: { workDurationMinutes: 45 },
    };

    // 1. Partial failure on chunk 2 stops chunk 3 and skips settings overwrite
    let failCount = 0;
    const failSettings = vi.fn(async () => {});
    const partialHook = renderHook(
      useBackupAndMigration,
      makeBaseHookProps({
        isAuthenticated: true,
        updateSettings: failSettings,
        convexSync: {
          isConvexConfigured: true,
          isConvexConnected: true,
          convexUser: { id: 'user-1' },
          convexCoffee: [],
          convexSessions: [],
          mutations: {
            importBackup: vi.fn(async () => {
              failCount += 1;
              if (failCount === 2) throw new Error('Network error');
              return { success: true, tagsAdded: 0, sessionsAdded: 400, coffeeAdded: 0 };
            }),
          },
        } as unknown as Parameters<typeof useBackupAndMigration>[0]['convexSync'],
      })
    );
    await expect(
      partialHook.result.importBackup(largeBackup, { overwriteSettings: true })
    ).rejects.toThrow('Network error');
    expect(failCount).toBe(2);
    expect(failSettings).not.toHaveBeenCalled();

    // 2. Account switch mid-import aborts before chunk 2
    const scenarios = [
      {
        label: 'sign-out',
        mutateProps: (p: Parameters<typeof useBackupAndMigration>[0]) => ({
          ...p,
          isAuthenticated: false,
        }),
        expectedError: /account session changed/,
      },
      {
        label: 'account switch',
        mutateProps: (p: Parameters<typeof useBackupAndMigration>[0]) => ({
          ...p,
          convexSync: { ...p.convexSync, convexUser: { id: 'user-2' } },
        }),
        expectedError: /account session changed/,
      },
      {
        label: 'sync-gate activation',
        mutateProps: (p: Parameters<typeof useBackupAndMigration>[0]) => ({
          ...p,
          isSyncGateActive: true,
        }),
        expectedError: /account session changed/,
      },
      {
        label: 'disconnect',
        mutateProps: (p: Parameters<typeof useBackupAndMigration>[0]) => ({
          ...p,
          convexSync: { ...p.convexSync, isConvexConnected: false },
        }),
        expectedError: /active internet connection/,
      },
    ];

    for (const scenario of scenarios) {
      const deferred = createDeferred<{
        success: boolean;
        tagsAdded: number;
        sessionsAdded: number;
        coffeeAdded: number;
      }>();
      const mutationFn = vi.fn(() => deferred.promise);
      const settingsSpy = vi.fn(async () => {});
      const baseProps = makeBaseHookProps({
        isAuthenticated: true,
        updateSettings: settingsSpy,
        convexSync: {
          isConvexConfigured: true,
          isConvexConnected: true,
          convexUser: { id: 'user-1' },
          convexCoffee: [],
          convexSessions: [],
          mutations: { importBackup: mutationFn },
        } as unknown as Parameters<typeof useBackupAndMigration>[0]['convexSync'],
      });
      const hook = renderHook(useBackupAndMigration, baseProps);

      const pending = hook.result.importBackup(largeBackup, { overwriteSettings: true });
      hook.rerender(
        scenario.mutateProps(baseProps) as Parameters<typeof useBackupAndMigration>[0]
      );
      deferred.resolve({ success: true, tagsAdded: 0, sessionsAdded: 400, coffeeAdded: 0 });

      await expect(pending, scenario.label).rejects.toThrow(scenario.expectedError);
      expect(mutationFn, scenario.label).toHaveBeenCalledTimes(1);
      expect(settingsSpy, scenario.label).not.toHaveBeenCalled();
    }
  });

  it('executeChunkedBackupImport handles empty payload cleanly', async () => {
    const mockChunk = vi.fn();
    const res = await executeChunkedBackupImport({
      tags: [],
      sessions: [],
      coffeeCups: [],
      importBackupChunk: mockChunk,
    });
    expect(res).toEqual({ tagsAdded: 0, sessionsAdded: 0, coffeeAdded: 0 });
    expect(mockChunk).not.toHaveBeenCalled();
  });

  it('rejects overlapping double-submit imports and reports partial commit when settings update fails', async () => {
    const deferred = createDeferred<{
      success: boolean;
      tagsAdded: number;
      sessionsAdded: number;
      coffeeAdded: number;
    }>();
    const updateSettingsFail = vi.fn(async () => {
      throw new Error('Settings write failed');
    });

    const hook = renderHook(
      useBackupAndMigration,
      makeBaseHookProps({
        isAuthenticated: true,
        updateSettings: updateSettingsFail,
        convexSync: {
          isConvexConfigured: true,
          isConvexConnected: true,
          convexUser: { id: 'user-1' },
          convexCoffee: [],
          convexSessions: [],
          mutations: { importBackup: vi.fn(() => deferred.promise) },
        } as unknown as Parameters<typeof useBackupAndMigration>[0]['convexSync'],
      })
    );

    const backup: BackupData = {
      version: '3.1.0',
      exportedAt: '2026-03-02T00:00:00.000Z',
      tags: [],
      sessions: [
        {
          id: 'ds-1',
          tagId: null,
          sessionType: 'WORK',
          durationSeconds: 1500,
          completedAt: '2026-03-01T10:00:00.000Z',
        },
      ],
      settings: { workDurationMinutes: 35 },
    };

    const firstPromise = hook.result.importBackup(backup, { overwriteSettings: true });
    await expect(hook.result.importBackup(backup)).rejects.toThrow(
      'An import is already in progress.'
    );

    deferred.resolve({ success: true, tagsAdded: 0, sessionsAdded: 1, coffeeAdded: 0 });
    await expect(firstPromise).rejects.toThrow(
      /Data merged \(1 sessions, 0 tags, 0 coffee cups\), but settings could not be updated: Settings write failed/
    );
  });
});

async function mockSessionsOrEmpty() {
  return mockSessionRepo.getAll();
}

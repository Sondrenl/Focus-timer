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
import { DEFAULT_SETTINGS } from '../src/types/settings';
import { DEFAULT_PROFILE } from '../src/types/user';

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
let mockTagRepo: TagRepository;
let mockSessionRepo: SessionRepository;
let mockCoffeeRepo: CoffeeRepository;

function setupFreshStorage() {
  mockStorage = new Map();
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
    removeItem: (k: string) => void mockStorage.delete(k),
    clear: () => mockStorage.clear(),
    key: (i: number) => Array.from(mockStorage.keys())[i] ?? null,
    get length() {
      return mockStorage.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: rawStorage, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: rawStorage, location: { hostname: 'localhost' }, addEventListener: () => {}, removeEventListener: () => {} },
    configurable: true,
    writable: true,
  });
  const ls = new LocalStorageService('test_import:');
  mockTagRepo = new TagRepository(ls);
  mockSessionRepo = new SessionRepository(ls);
  mockCoffeeRepo = new CoffeeRepository(ls);
}

vi.mock('../src/context/services', () => ({
  get tagRepository() { return mockTagRepo; },
  get sessionRepository() { return mockSessionRepo; },
  get coffeeRepository() { return mockCoffeeRepo; },
  telemetryTracker: { clearAll: vi.fn(async () => {}) },
}));

import {
  validateBackupStructure,
  parseAndValidateBackupEntities,
  sanitizeBackupSettings,
} from '../src/utils/backupSanitizers';
import { executeChunkedBackupImport } from '../src/hooks/data/useCloudMigration';
import { useBackupAndMigration } from '../src/hooks/data/useBackupAndMigration';

type HookProps = Parameters<typeof useBackupAndMigration>[0];

const makeTag = (overrides: Partial<Tag> & Pick<Tag, 'id' | 'name'>): Tag => ({
  color: '#7E57C2',
  isArchived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeSession = (overrides: Partial<CompletedSession> & Pick<CompletedSession, 'id' | 'completedAt'>): CompletedSession => ({
  tagId: null,
  sessionType: 'WORK',
  durationSeconds: 1500,
  ...overrides,
});

const makeCup = (overrides: Partial<CoffeeCup> & Pick<CoffeeCup, 'id' | 'date' | 'createdAt'>): CoffeeCup => ({
  tagId: null,
  ...overrides,
});

const makeBackup = (overrides: Partial<BackupData> = {}): BackupData => ({
  version: '3.1.0',
  exportedAt: '2026-03-02T00:00:00.000Z',
  tags: [],
  sessions: [],
  coffeeCups: [],
  ...overrides,
});

const makeCloudSync = (overrides: Partial<{
  isConvexConnected: boolean;
  userId: string | null;
  importBackup: (...args: unknown[]) => unknown;
}> = {}) =>
  ({
    isConvexConfigured: true,
    isConvexConnected: overrides.isConvexConnected ?? true,
    convexUser: overrides.userId === null ? null : { id: overrides.userId ?? 'user-1' },
    convexCoffee: [],
    convexSessions: [],
    mutations: {
      importBackup: overrides.importBackup ?? vi.fn(async () => ({ success: true, tagsAdded: 0, sessionsAdded: 0, coffeeAdded: 0 })),
      clearSessions: vi.fn(async () => true),
      clearCoffee: vi.fn(async () => true),
      clearTelemetry: vi.fn(async () => true),
      resetTags: vi.fn(async () => []),
    },
  }) as unknown as HookProps['convexSync'];

const makeProps = (overrides: Partial<HookProps> = {}): HookProps => ({
  isAuthenticated: false,
  profile: { ...DEFAULT_PROFILE },
  settings: { ...DEFAULT_SETTINGS },
  updateSettings: vi.fn(async () => {}),
  resetProfileToDefaults: vi.fn(async () => ({ ...DEFAULT_PROFILE })),
  resetSettingsToDefaults: vi.fn(async () => ({ ...DEFAULT_SETTINGS })),
  convexSync: makeCloudSync({ userId: null }),
  tags: [],
  setTags: vi.fn(),
  setActiveTagId: vi.fn(),
  sessions: [],
  setSessions: vi.fn(),
  coffeeCups: [],
  setCoffeeCups: vi.fn(),
  ...overrides,
});

function createDeferred<T>() {
  let resolve!: (val: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('backupSanitizers', () => {
  const fixedNowMs = Date.parse('2026-06-15T12:00:00.000Z');

  it('rejects malformed backup structures and oversized arrays', () => {
    for (const bad of [null, [], {}, { tags: 'not-array' }]) {
      expect(() => validateBackupStructure(bad)).toThrow('Invalid backup file format.');
    }
    expect(() =>
      validateBackupStructure({ tags: Array.from({ length: 101 }, (_, i) => ({ name: `T${i}`, color: '#000' })) })
    ).toThrow(/maximum 100/);
  });

  it('mints collision-safe IDs, enforces calendar/future bounds, and caps coffee cups at 50/day', () => {
    const parsed = parseAndValidateBackupEntities(
      makeBackup({
        exportedAt: '2026-06-15T10:00:00.000Z',
        tags: [makeTag({ id: 'dup-tag', name: 'Tag A' }), makeTag({ id: 'dup-tag', name: 'Tag B' })],
        sessions: [
          makeSession({ id: 'dup-s', tagId: 'dup-tag', completedAt: '2026-06-10T10:00:00.000Z' }),
          makeSession({ id: 'dup-s', tagId: 'dup-tag', completedAt: '2026-06-10T11:00:00.000Z' }),
          makeSession({ id: 'bad-rollover', completedAt: '2026-02-30T10:00:00.000Z' }),
          makeSession({ id: 'future-s', completedAt: '2026-06-17T10:00:00.000Z' }),
        ],
        coffeeCups: [
          ...Array.from({ length: 55 }, (_, i) =>
            makeCup({ id: i < 2 ? 'dup-c' : `c-${i}`, date: '2026-06-10', tagId: 'dup-tag', createdAt: `2026-06-10T08:${String(i).padStart(2, '0')}:00.000Z` })
          ),
          makeCup({ id: 'bad-date', date: '2026-02-29', createdAt: '2026-02-28T08:00:00.000Z' }),
          makeCup({ id: 'future-cup', date: '2026-06-20', createdAt: '2026-06-10T08:00:00.000Z' }),
        ],
      }),
      fixedNowMs
    );

    expect(parsed.validTags).toHaveLength(2);
    expect(new Set(parsed.validTags.map((t) => t.id)).size).toBe(2);
    expect(parsed.validSessions).toHaveLength(2);
    expect(new Set(parsed.validSessions.map((s) => s.id)).size).toBe(2);
    expect(parsed.validCoffee).toHaveLength(50);
    expect(new Set(parsed.validCoffee.map((c) => c.id)).size).toBe(50);
    expect(parsed.skippedInvalidCount).toBe(4);
    expect(parsed.cappedCoffeeCups).toBe(5);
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
    expect(sanitizeBackupSettings({ notificationsEnabled: true })).toBeNull();
    expect(
      sanitizeBackupSettings({
        workDurationMinutes: Number.NaN,
        shortBreakDurationMinutes: Number.POSITIVE_INFINITY,
        longBreakDurationMinutes: '30',
        soundEnabled: 'true',
      })
    ).toBeNull();
  });
});

describe('useBackupAndMigration importBackup', () => {
  beforeEach(setupFreshStorage);
  afterEach(() => vi.restoreAllMocks());

  it('merges guest data with collision-safe IDs, combined 50/day cap, and opt-in settings', async () => {
    await mockTagRepo.saveAll([makeTag({ id: 'tag-existing', name: 'Study & Learning', color: '#5C6BC0' })]);
    await mockSessionRepo.saveAll([makeSession({ id: 'shared-s', tagId: 'tag-existing', completedAt: '2026-03-01T09:00:00.000Z' })]);
    await mockCoffeeRepo.saveAll(
      Array.from({ length: 48 }, (_, i) =>
        makeCup({ id: i === 0 ? 'shared-c' : `ec-${i}`, date: '2026-03-01', tagId: 'tag-existing', createdAt: `2026-03-01T07:${String(i).padStart(2, '0')}:00.000Z` })
      )
    );

    const updateSettings = vi.fn(async () => {});
    const hook = renderHook(useBackupAndMigration, makeProps({ updateSettings }));

    const backup = makeBackup({
      profile: { displayName: 'Ignored', avatarEmoji: 'icon:flame', dailyGoalMinutes: 999 },
      settings: { workDurationMinutes: 40, notificationsEnabled: true },
      tags: [
        makeTag({ id: 'inc-study', name: 'Study & Learning', color: '#000000' }),
        makeTag({ id: 'tag-existing', name: 'Brand New Tag', color: '#00897B' }),
      ],
      sessions: [
        makeSession({ id: 'shared-s', tagId: 'inc-study', durationSeconds: 1800, completedAt: '2026-03-01T12:00:00.000Z' }),
        makeSession({ id: 's-new-2', tagId: 'tag-existing', durationSeconds: 1200, completedAt: '2026-03-01T14:00:00.000Z' }),
      ],
      coffeeCups: Array.from({ length: 5 }, (_, i) =>
        makeCup({ id: i === 0 ? 'shared-c' : `ic-${i}`, date: '2026-03-01', tagId: 'inc-study', createdAt: `2026-03-01T11:${String(i).padStart(2, '0')}:00.000Z` })
      ),
    });

    expect(await hook.result.importBackup(backup, { overwriteSettings: false })).toEqual({
      tagsAdded: 1,
      sessionsAdded: 2,
      coffeeAdded: 2,
      settingsApplied: false,
    });
    expect(updateSettings).not.toHaveBeenCalled();

    const storedSessions = await mockSessionRepo.getAll();
    const storedCups = await mockCoffeeRepo.getAll();
    expect(storedSessions).toHaveLength(3);
    expect(new Set(storedSessions.map((s) => s.id)).size).toBe(3);
    expect(storedCups).toHaveLength(50);
    expect(new Set(storedCups.map((c) => c.id)).size).toBe(50);

    expect(await hook.result.importBackup(backup, { overwriteSettings: true })).toEqual({
      tagsAdded: 0,
      sessionsAdded: 0,
      coffeeAdded: 0,
      settingsApplied: true,
    });
    expect(updateSettings).toHaveBeenCalledWith({ workDurationMinutes: 40 });

    await mockTagRepo.saveAll(Array.from({ length: 100 }, (_, i) => makeTag({ id: `t-${i}`, name: `Tag ${i}` })));
    await expect(
      hook.result.importBackup(makeBackup({ tags: [makeTag({ id: 't-extra', name: 'Overflow' })] }))
    ).rejects.toThrow('Cannot exceed maximum limit of 100 tags.');
  });

  it('rolls back all guest writes on QuotaExceededError without updating React state', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const initTag = makeTag({ id: 'orig-tag', name: 'Original' });
    const initSession = makeSession({ id: 'orig-s', tagId: 'orig-tag', completedAt: '2026-03-01T09:00:00.000Z' });
    const initCup = makeCup({ id: 'orig-c', date: '2026-03-01', tagId: 'orig-tag', createdAt: '2026-03-01T09:05:00.000Z' });

    await mockTagRepo.saveAll([initTag]);
    await mockSessionRepo.saveAll([initSession]);
    await mockCoffeeRepo.saveAll([initCup]);

    const setTags = vi.fn();
    const setSessions = vi.fn();
    const setCoffeeCups = vi.fn();
    const updateSettings = vi.fn(async () => {});
    const hook = renderHook(useBackupAndMigration, makeProps({ setTags, setSessions, setCoffeeCups, updateSettings }));

    quotaFailKey = 'coffee_cups_v1';
    await expect(
      hook.result.importBackup(
        makeBackup({
          settings: { workDurationMinutes: 50 },
          tags: [makeTag({ id: 'new-tag', name: 'New' })],
          sessions: [makeSession({ id: 'new-s', tagId: 'new-tag', completedAt: '2026-03-01T15:00:00.000Z' })],
          coffeeCups: [makeCup({ id: 'new-c', date: '2026-03-01', tagId: 'new-tag', createdAt: '2026-03-01T15:05:00.000Z' })],
        }),
        { overwriteSettings: true }
      )
    ).rejects.toMatchObject({ name: 'QuotaExceededError' });

    quotaFailKey = null;
    expect(await mockSessionRepo.getAll()).toEqual([initSession]);
    expect(await mockCoffeeRepo.getAll()).toEqual([initCup]);
    expect((await mockTagRepo.getAll()).map((t) => t.id)).toEqual(['orig-tag']);
    expect(setTags).not.toHaveBeenCalled();
    expect(setSessions).not.toHaveBeenCalled();
    expect(setCoffeeCups).not.toHaveBeenCalled();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('serializes concurrent guest mutations with importBackup without clobbering', async () => {
    const hook = renderHook(useBackupAndMigration, makeProps());
    await Promise.all([
      hook.result.importBackup(
        makeBackup({
          sessions: [makeSession({ id: 'imp-s', completedAt: '2026-03-01T08:00:00.000Z' })],
          coffeeCups: [makeCup({ id: 'imp-c', date: '2026-03-01', createdAt: '2026-03-01T08:10:00.000Z' })],
        })
      ),
      mockSessionRepo.add(makeSession({ id: 'conc-s', completedAt: '2026-03-01T11:00:00.000Z' })),
      mockCoffeeRepo.addCup('2026-03-01', null),
    ]);

    expect((await mockSessionRepo.getAll()).map((s) => s.id).sort()).toEqual(['conc-s', 'imp-s']);
    expect(await mockCoffeeRepo.getAll()).toHaveLength(2);
  });

  it('chunks >2000 cloud records, aggregates exact server counts, and rejects offline imports', async () => {
    const offlineHook = renderHook(
      useBackupAndMigration,
      makeProps({ isAuthenticated: true, convexSync: makeCloudSync({ isConvexConnected: false }) })
    );
    await expect(offlineHook.result.importBackup(makeBackup())).rejects.toThrow(/active internet connection/);

    const chunkCalls: Array<{ tags: unknown[]; sessions: unknown[] }> = [];
    const updateSettings = vi.fn(async () => {});
    const cloudHook = renderHook(
      useBackupAndMigration,
      makeProps({
        isAuthenticated: true,
        updateSettings,
        convexSync: makeCloudSync({
          importBackup: vi.fn(async (payload) => {
            const p = payload as { tags: unknown[]; sessions: unknown[]; coffeeCups: unknown[] };
            chunkCalls.push(p);
            return { success: true, tagsAdded: chunkCalls.length === 1 ? 1 : 0, sessionsAdded: p.sessions.length, coffeeAdded: p.coffeeCups.length };
          }),
        }),
      })
    );

    const baseMs = Date.parse('2025-02-01T00:00:00.000Z');
    const res = await cloudHook.result.importBackup(
      makeBackup({
        tags: [makeTag({ id: 'tag-c', name: 'Cloud Tag' })],
        sessions: Array.from({ length: 2200 }, (_, i) =>
          makeSession({ id: `cs-${i}`, tagId: 'tag-c', completedAt: new Date(baseMs + (2200 - i) * 60_000).toISOString() })
        ),
        settings: { shortBreakDurationMinutes: 7 },
      }),
      { overwriteSettings: true }
    );

    expect(chunkCalls).toHaveLength(6);
    expect(chunkCalls.every((c) => c.tags.length === 1)).toBe(true);
    expect(res).toEqual({ tagsAdded: 1, sessionsAdded: 2200, coffeeAdded: 0, settingsApplied: true });
    expect(updateSettings).toHaveBeenCalledWith({ shortBreakDurationMinutes: 7 });
  });

  it('aborts cloud import on partial failure, sign-out, account switch, sync-gate, or disconnect', async () => {
    const baseMs = Date.parse('2025-03-01T00:00:00.000Z');
    const largeBackup = makeBackup({
      sessions: Array.from({ length: 1200 }, (_, i) =>
        makeSession({ id: `s-${i}`, completedAt: new Date(baseMs + i * 60_000).toISOString() })
      ),
      settings: { workDurationMinutes: 45 },
    });

    let calls = 0;
    const failSettings = vi.fn(async () => {});
    const partialHook = renderHook(
      useBackupAndMigration,
      makeProps({
        isAuthenticated: true,
        updateSettings: failSettings,
        convexSync: makeCloudSync({
          importBackup: vi.fn(async () => {
            if (++calls === 2) throw new Error('Network error');
            return { success: true, tagsAdded: 0, sessionsAdded: 400, coffeeAdded: 0 };
          }),
        }),
      })
    );
    await expect(partialHook.result.importBackup(largeBackup, { overwriteSettings: true })).rejects.toThrow('Network error');
    expect(calls).toBe(2);
    expect(failSettings).not.toHaveBeenCalled();

    const scenarios: Array<{ label: string; mutate: (p: HookProps) => HookProps; expected: RegExp }> = [
      { label: 'sign-out', mutate: (p) => ({ ...p, isAuthenticated: false }), expected: /account session changed/ },
      { label: 'account switch', mutate: (p) => ({ ...p, convexSync: makeCloudSync({ userId: 'user-2' }) }), expected: /account session changed/ },
      { label: 'sync-gate', mutate: (p) => ({ ...p, isSyncGateActive: true }), expected: /account session changed/ },
      { label: 'disconnect', mutate: (p) => ({ ...p, convexSync: makeCloudSync({ isConvexConnected: false }) }), expected: /active internet connection/ },
    ];

    for (const { label, mutate, expected } of scenarios) {
      const deferred = createDeferred<{ success: boolean; tagsAdded: number; sessionsAdded: number; coffeeAdded: number }>();
      const mutationFn = vi.fn(() => deferred.promise);
      const settingsSpy = vi.fn(async () => {});
      const baseProps = makeProps({ isAuthenticated: true, updateSettings: settingsSpy, convexSync: makeCloudSync({ importBackup: mutationFn }) });
      const hook = renderHook(useBackupAndMigration, baseProps);

      const pending = hook.result.importBackup(largeBackup, { overwriteSettings: true });
      hook.rerender(mutate(baseProps));
      deferred.resolve({ success: true, tagsAdded: 0, sessionsAdded: 400, coffeeAdded: 0 });

      await expect(pending, label).rejects.toThrow(expected);
      expect(mutationFn, label).toHaveBeenCalledTimes(1);
      expect(settingsSpy, label).not.toHaveBeenCalled();
    }
  });

  it('handles empty chunked import, rejects double-submit, and reports partial settings failure', async () => {
    const mockChunk = vi.fn();
    expect(await executeChunkedBackupImport({ tags: [], sessions: [], coffeeCups: [], importBackupChunk: mockChunk })).toEqual({
      tagsAdded: 0,
      sessionsAdded: 0,
      coffeeAdded: 0,
    });
    expect(mockChunk).not.toHaveBeenCalled();

    const deferred = createDeferred<{ success: boolean; tagsAdded: number; sessionsAdded: number; coffeeAdded: number }>();
    const hook = renderHook(
      useBackupAndMigration,
      makeProps({
        isAuthenticated: true,
        updateSettings: vi.fn(async () => { throw new Error('Settings write failed'); }),
        convexSync: makeCloudSync({ importBackup: vi.fn(() => deferred.promise) }),
      })
    );

    const backup = makeBackup({
      sessions: [makeSession({ id: 'ds-1', completedAt: '2026-03-01T10:00:00.000Z' })],
      settings: { workDurationMinutes: 35 },
    });

    const first = hook.result.importBackup(backup, { overwriteSettings: true });
    await expect(hook.result.importBackup(backup)).rejects.toThrow('An import is already in progress.');

    deferred.resolve({ success: true, tagsAdded: 0, sessionsAdded: 1, coffeeAdded: 0 });
    await expect(first).rejects.toThrow(
      /Data merged \(1 sessions, 0 tags, 0 coffee cups\), but settings could not be updated: Settings write failed/
    );
  });
});

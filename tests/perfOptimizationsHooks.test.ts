// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  harnessUseState,
  harnessUseEffect,
  harnessUseRef,
  harnessUseCallback,
  harnessUseMemo,
  renderHook,
} from './helpers/reactHookHarness';
import type { CompletedSession } from '../src/types/session';
import type { CoffeeCup } from '../src/types/coffee';
import type { UserSettings } from '../src/types/settings';
import type { NotificationService, PushSubscriptionStatus } from '../src/services/notification/NotificationService';

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: harnessUseState,
    useEffect: harnessUseEffect,
    useRef: harnessUseRef,
    useCallback: harnessUseCallback,
    useMemo: harnessUseMemo,
  };
});

const mockSessionsGetAll = vi.fn<() => Promise<CompletedSession[]>>();
const mockCoffeeGetAll = vi.fn<() => Promise<CoffeeCup[]>>();
const mockSettingsGetSync = vi.fn<() => UserSettings>();
const mockHasExplicitNotificationsPreference = vi.fn<() => boolean>();

vi.mock('../src/context/services', () => ({
  sessionRepository: {
    getAll: () => mockSessionsGetAll(),
    add: vi.fn(),
  },
  coffeeRepository: {
    getAll: () => mockCoffeeGetAll(),
    addCup: vi.fn(),
    removeCup: vi.fn(),
  },
  settingsRepository: {
    getSync: () => mockSettingsGetSync(),
    hasExplicitNotificationsPreference: () => mockHasExplicitNotificationsPreference(),
  },
}));

import { useSessionsData } from '../src/hooks/data/useSessionsData';
import { useCoffeeData } from '../src/hooks/data/useCoffeeData';
import { usePushSubscriptionSync } from '../src/hooks/usePushSubscriptionSync';

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

const baseConvexSync = {
  isConvexConfigured: true,
  isConvexConnected: true,
  convexUser: undefined,
  convexSessions: undefined,
  convexCoffee: undefined,
  vapidPublicKey: undefined,
  devicePushStatus: undefined,
  mutations: {
    recordSession: vi.fn(),
    addCup: vi.fn(),
    removeCup: vi.fn(),
  },
} as unknown as Parameters<typeof useSessionsData>[0]['convexSync'];

const staleSession: CompletedSession = {
  id: 'stale-s1',
  tagId: null,
  sessionType: 'WORK',
  durationSeconds: 1500,
  completedAt: '2026-04-01T10:00:00.000Z',
};
const cloudSession: CompletedSession = {
  id: 'cloud-s1',
  tagId: null,
  sessionType: 'WORK',
  durationSeconds: 1500,
  completedAt: '2026-04-02T10:00:00.000Z',
};
const staleCup: CoffeeCup = {
  id: 'stale-c1',
  date: '2026-04-01',
  tagId: null,
  createdAt: '2026-04-01T08:00:00.000Z',
};
const cloudCup: CoffeeCup = {
  id: 'cloud-c1',
  date: '2026-04-02',
  tagId: null,
  createdAt: '2026-04-02T08:00:00.000Z',
};

describe.each([
  {
    name: 'useSessionsData',
    useTargetHook: useSessionsData as (
      props: Parameters<typeof useSessionsData>[0]
    ) => unknown,
    selectItems: (res: unknown) => (res as ReturnType<typeof useSessionsData>).sessions,
    getMock: () => mockSessionsGetAll,
    staleItem: staleSession,
    cloudItem: cloudSession,
    cloudField: 'convexSessions' as const,
  },
  {
    name: 'useCoffeeData',
    useTargetHook: useCoffeeData as (
      props: Parameters<typeof useCoffeeData>[0]
    ) => unknown,
    selectItems: (res: unknown) => (res as ReturnType<typeof useCoffeeData>).coffeeCups,
    getMock: () => mockCoffeeGetAll,
    staleItem: staleCup,
    cloudItem: cloudCup,
    cloudField: 'convexCoffee' as const,
  },
])('$name guest lazy-load & sign-out/session-expiry guards', ({
  useTargetHook,
  selectItems,
  getMock,
  staleItem,
  cloudItem,
  cloudField,
}) => {
  const getItems = (res: unknown) =>
    selectItems(res as never);

  beforeEach(() => {
    vi.clearAllMocks();
    getMock().mockResolvedValue([staleItem] as never);
  });

  it('skips localStorage getAll() on cloud mount', async () => {
    const hook = renderHook(useTargetHook, {
      isAuthenticated: true,
      isLoggingOut: false,
      isExpectingCloudSession: true,
      convexSync: {
        ...baseConvexSync,
        [cloudField]: [cloudItem],
      } as typeof baseConvexSync,
    });

    await flushMicrotasks();
    expect(getMock()).not.toHaveBeenCalled();
    expect(getItems(hook.result)).toEqual([cloudItem]);
    hook.unmount();
  });

  it('does NOT call getAll() or resurrect stale localStorage data on cloud mount -> logout', async () => {
    const hook = renderHook(useTargetHook, {
      isAuthenticated: true,
      isLoggingOut: false,
      isExpectingCloudSession: true,
      convexSync: baseConvexSync,
    });
    expect(getMock()).not.toHaveBeenCalled();

    // User clicks Logout: isLoggingOut flips true, isAuthenticated & isExpectingCloudSession flip false
    hook.rerender({
      isAuthenticated: false,
      isLoggingOut: true,
      isExpectingCloudSession: false,
      convexSync: baseConvexSync,
    });
    await flushMicrotasks();

    expect(getMock()).not.toHaveBeenCalled();
    expect(getItems(hook.result)).toEqual([]);

    // Logout finishes: isLoggingOut returns to false
    hook.rerender({
      isAuthenticated: false,
      isLoggingOut: false,
      isExpectingCloudSession: false,
      convexSync: baseConvexSync,
    });
    await flushMicrotasks();

    expect(getMock()).not.toHaveBeenCalled();
    expect(getItems(hook.result)).toEqual([]);
    hook.unmount();
  });

  it('does NOT call getAll() or resurrect stale localStorage data on cloud mount -> session expiry', async () => {
    const hook = renderHook(useTargetHook, {
      isAuthenticated: true,
      isLoggingOut: false,
      isExpectingCloudSession: true,
      convexSync: baseConvexSync,
    });
    expect(getMock()).not.toHaveBeenCalled();

    // Session expires without isLoggingOut: isAuthenticated & isExpectingCloudSession flip false
    hook.rerender({
      isAuthenticated: false,
      isLoggingOut: false,
      isExpectingCloudSession: false,
      convexSync: baseConvexSync,
    });
    await flushMicrotasks();

    expect(getMock()).not.toHaveBeenCalled();
    expect(getItems(hook.result)).toEqual([]);
    hook.unmount();
  });

  it('loads guest data on cold-start expired token (isExpectingCloudSession true -> false, never authenticated)', async () => {
    const hook = renderHook(useTargetHook, {
      isAuthenticated: false,
      isLoggingOut: false,
      isExpectingCloudSession: true,
      convexSync: baseConvexSync,
    });
    await flushMicrotasks();
    expect(getMock()).not.toHaveBeenCalled();
    expect(getItems(hook.result)).toEqual([]);

    // Cold-start auth settles unauthenticated
    hook.rerender({
      isAuthenticated: false,
      isLoggingOut: false,
      isExpectingCloudSession: false,
      convexSync: baseConvexSync,
    });
    await flushMicrotasks();

    expect(getMock()).toHaveBeenCalledTimes(1);
    expect(getItems(hook.result)).toEqual([staleItem]);
    hook.unmount();
  });
});

describe('useCoffeeData todayCoffeeCups cloud split', () => {
  it('serves convexCoffeeToday when full convexCoffee is not loaded yet and prefers convexCoffee once loaded', () => {
    const todayCup: CoffeeCup = {
      id: 'today-c1',
      date: '2026-12-05',
      tagId: 'work',
      createdAt: '2026-12-05T08:00:00.000Z',
    };
    const historicalCup: CoffeeCup = {
      id: 'hist-c1',
      date: '2026-12-01',
      tagId: null,
      createdAt: '2026-12-01T08:00:00.000Z',
    };

    const hook = renderHook(useCoffeeData, {
      isAuthenticated: true,
      isLoggingOut: false,
      isExpectingCloudSession: true,
      convexSync: {
        ...baseConvexSync,
        convexCoffee: undefined,
        convexCoffeeToday: [todayCup],
      } as typeof baseConvexSync,
    });

    expect(hook.result.coffeeCups).toEqual([]);
    expect(hook.result.todayCoffeeCups).toEqual([todayCup]);

    // Once full history resolves (e.g. user visits Stats), todayCoffeeCups reads from convexCoffee
    hook.rerender({
      isAuthenticated: true,
      isLoggingOut: false,
      isExpectingCloudSession: true,
      convexSync: {
        ...baseConvexSync,
        convexCoffee: [historicalCup, todayCup],
        convexCoffeeToday: undefined,
      } as typeof baseConvexSync,
    });

    expect(hook.result.coffeeCups).toEqual([historicalCup, todayCup]);
    expect(hook.result.todayCoffeeCups).toEqual([historicalCup, todayCup]);
    hook.unmount();
  });
});

function createMockNotificationService(options?: {
  existingEndpoint?: string | null;
  expirationTime?: number | null;
  permission?: 'granted' | 'denied' | 'default' | 'unsupported';
}) {
  let status: PushSubscriptionStatus = 'unsubscribed';
  const statusListeners = new Set<(s: PushSubscriptionStatus) => void>();
  const resyncListeners = new Set<() => void>();
  const permission = options?.permission ?? 'granted';
  let existingSub: PushSubscription | null = options?.existingEndpoint
    ? ({
        endpoint: options.existingEndpoint,
        expirationTime: options.expirationTime ?? null,
      } as unknown as PushSubscription)
    : null;

  const setStatus = (next: PushSubscriptionStatus) => {
    status = next;
    for (const listener of statusListeners) listener(next);
  };

  const syncPushSubscription = vi.fn(
    async ({ vapidPublicKey }: { vapidPublicKey: string | null | undefined }) => {
      const trimmed = vapidPublicKey?.trim();
      if (!trimmed) {
        setStatus('unconfigured');
        return {
          ok: false,
          status: 'unconfigured' as PushSubscriptionStatus,
          reason: 'VAPID public key unavailable',
        };
      }
      setStatus('active');
      return { ok: true, status: 'active' as PushSubscriptionStatus };
    }
  );

  const service = {
    getPushStatus: () => status,
    subscribePushStatus: (listener: (s: PushSubscriptionStatus) => void) => {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    subscribePushResyncRequested: (listener: () => void) => {
      resyncListeners.add(listener);
      return () => resyncListeners.delete(listener);
    },
    resetPushStatus: vi.fn((next: PushSubscriptionStatus) => {
      setStatus(next);
    }),
    hasPermission: vi.fn(() => permission === 'granted'),
    getPermissionState: vi.fn(() => permission),
    syncPushSubscription,
    getExistingPushSubscription: vi.fn(async () => existingSub),
    unsubscribePush: vi.fn(async (unregisterFn?: (endpoint?: string) => Promise<unknown>) => {
      const ep = existingSub?.endpoint;
      existingSub = null;
      setStatus('unsubscribed');
      if (unregisterFn) {
        await unregisterFn(ep);
      }
    }),
    hasSubscriptionChanged: vi.fn(async () => false),
  };

  return {
    service: service as unknown as NotificationService,
    mocks: service,
    setExistingEndpoint(next: string | null) {
      existingSub = next ? ({ endpoint: next, expirationTime: null } as unknown as PushSubscription) : null;
    },
  };
}

describe('usePushSubscriptionSync VAPID key loading-window handling', () => {
  const enabledSettings = {
    notificationsEnabled: true,
  } as UserSettings;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockSettingsGetSync.mockReturnValue(enabledSettings);
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for in-flight vapidPublicKey === undefined and succeeds when key resolves without marking unconfigured', async () => {
    const { service, mocks } = createMockNotificationService();
    const settingsRef = { current: enabledSettings };
    const registerPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: undefined as string | null | undefined,
      registerPushSubscription,
    });

    // Trigger sync while VAPID query is still in-flight (undefined)
    const syncPromise = hook.result.syncPushSubscription();
    await flushMicrotasks();

    // Must NOT have called notificationService.syncPushSubscription with undefined
    expect(mocks.syncPushSubscription).not.toHaveBeenCalled();
    expect(hook.result.pushStatus).not.toBe('unconfigured');

    // Convex query resolves with the VAPID public key
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      registerPushSubscription,
    });

    const result = await syncPromise;
    expect(result).toEqual({ ok: true, status: 'active' });
    expect(mocks.syncPushSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        vapidPublicKey:
          'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      })
    );
    expect(hook.result.pushStatus).toBe('active');
    hook.unmount();
  });

  it('times out cleanly with error (not unconfigured) if vapidPublicKey stays undefined', async () => {
    const { service, mocks } = createMockNotificationService();
    const settingsRef = { current: enabledSettings };
    const registerPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: undefined,
      registerPushSubscription,
    });

    const syncPromise = hook.result.syncPushSubscription();
    await vi.advanceTimersByTimeAsync(4_000);

    const result = await syncPromise;
    expect(result).toEqual({
      ok: false,
      status: 'error',
      reason: 'VAPID public key still loading',
    });
    expect(mocks.syncPushSubscription).not.toHaveBeenCalled();
    expect(hook.result.pushStatus).not.toBe('unconfigured');
    hook.unmount();
  });

  it('still marks unconfigured when vapidPublicKey === null', async () => {
    const { service, mocks } = createMockNotificationService();
    const settingsRef = { current: enabledSettings };
    const registerPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: null,
      registerPushSubscription,
    });

    expect(hook.result.pushStatus).toBe('unconfigured');

    const result = await hook.result.syncPushSubscription();
    expect(result.ok).toBe(false);
    expect(result.status).toBe('unconfigured');
    expect(mocks.syncPushSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ vapidPublicKey: null })
    );
    hook.unmount();
  });

  it('aborts pending VAPID wait cleanly on sign-out without invoking notificationService.syncPushSubscription', async () => {
    const { service, mocks } = createMockNotificationService();
    const settingsRef = { current: enabledSettings };
    const registerPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: undefined,
      registerPushSubscription,
    });

    const syncPromise = hook.result.syncPushSubscription();
    await flushMicrotasks();

    // User signs out while waiting for VAPID key
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: false,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: undefined,
      registerPushSubscription,
    });

    const result = await syncPromise;
    expect(result.ok).toBe(false);
    expect(result.status).toBe('unsubscribed');
    expect(mocks.syncPushSubscription).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('short-circuits waitForVapidPublicKey immediately without arming a timer when called after unmount', async () => {
    const { service, mocks } = createMockNotificationService();
    const settingsRef = { current: enabledSettings };
    const registerPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: undefined,
      registerPushSubscription,
    });

    const staleSync = hook.result.syncPushSubscription;
    hook.unmount();

    const timerCountBefore = vi.getTimerCount();
    const result = await staleSync();
    expect(vi.getTimerCount()).toBe(timerCountBefore);
    expect(result.ok).toBe(false);
    expect(result.status).toBe('unsubscribed');
    expect(mocks.syncPushSubscription).not.toHaveBeenCalled();
  });
});

describe('usePushSubscriptionSync 2B orphaned subscription reconciliation', () => {
  const disabledSettings = {
    notificationsEnabled: false,
  } as UserSettings;
  const enabledSettings = {
    notificationsEnabled: true,
  } as UserSettings;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockSettingsGetSync.mockReturnValue(disabledSettings);
    mockHasExplicitNotificationsPreference.mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('adopts existing same-user browser subscription after storage eviction without unsubscribing', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/same-user-tok';
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const registerPushSubscription = vi.fn(async () => {});
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription,
      unregisterPushSubscription,
    });

    await flushMicrotasks();

    expect(onAdoptExistingSubscription).toHaveBeenCalledTimes(1);
    expect(mocks.unsubscribePush).not.toHaveBeenCalled();
    expect(unregisterPushSubscription).not.toHaveBeenCalled();
    expect(onBrowserPushEndpointChange).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('waits without adopting or unsubscribing while checkedServerEndpoint mismatches browserPushEndpoint', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/pending-check-tok';
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: false,
      checkedServerEndpoint: null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription: vi.fn(async () => {}),
    });

    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(2_000);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).not.toHaveBeenCalled();
    expect(onBrowserPushEndpointChange).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('unsubscribes orphaned cross-user or unregistered browser subscription locally without calling server unregister', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/other-user-tok';
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-2',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: false,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(mocks.unsubscribePush).toHaveBeenCalledWith(undefined);
    expect(unregisterPushSubscription).not.toHaveBeenCalled();
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);
    hook.unmount();
  });

  it('unsubscribes and unregisters orphaned endpoint after 1500ms debounce when local notificationsEnabled is explicitly false', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/explicit-off-tok';
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await flushMicrotasks();
    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_500);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledWith({
      deviceId: expect.any(String),
      endpoint: ep,
    });
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);
    hook.unmount();
  });

  it('never re-adopts when notificationsEnabled transitions true -> false in the same session', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/session-disabled-tok';
    mockSettingsGetSync.mockReturnValue(enabledSettings);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: enabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null as string | null,
      isEndpointRegisteredForUser: undefined as boolean | undefined,
      checkedServerEndpoint: null as string | null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    // User toggles notifications off in the same session (marks explicit preference)
    mockSettingsGetSync.mockReturnValue(disabledSettings);
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    settingsRef.current = disabledSettings;
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await flushMicrotasks();
    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_500);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledWith({
      deviceId: expect.any(String),
      endpoint: ep,
    });
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);
    hook.unmount();
  });

  it('neither adopts nor unsubscribes while currentUserId is null', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/null-user-tok';
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: null,
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(2_000);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).not.toHaveBeenCalled();
    expect(unregisterPushSubscription).not.toHaveBeenCalled();
    expect(onBrowserPushEndpointChange).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('does not latch disabledInSessionRef across logout and storage clear before re-login adoption', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/relogin-adopt-tok';
    mockSettingsGetSync.mockReturnValue(enabledSettings);
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: enabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1' as string | null,
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null as string | null,
      isEndpointRegisteredForUser: undefined as boolean | undefined,
      checkedServerEndpoint: null as string | null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription: vi.fn(async () => {}),
    });

    // User logs out (isAuthenticated -> false, notificationsEnabled -> false while explicit flag still true)
    mockSettingsGetSync.mockReturnValue(disabledSettings);
    settingsRef.current = disabledSettings;
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: false,
      isConvexConnected: true,
      currentUserId: null,
      notificationsEnabled: false,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: undefined,
      checkedServerEndpoint: null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription: vi.fn(async () => {}),
    });
    await flushMicrotasks();

    // Storage is cleared and user signs back in with intact browser subscription
    mockHasExplicitNotificationsPreference.mockReturnValue(false);
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription: vi.fn(async () => {}),
    });
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).toHaveBeenCalledTimes(1);
    expect(mocks.unsubscribePush).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('retains pendingUnregisterEndpoint when 2B server unregister fails and retries on reconnect even without liveSub', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/retry-2b-fail-tok';
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(true);

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep as string | null,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep as string | null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(1_500);
    await flushMicrotasks();

    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledTimes(1);
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);

    // Connection drops and reconnects (with browserPushEndpoint cleared by AuthProfileContext);
    // Effect 1 retries pendingUnregisterEndpoint once even though liveSub is now null
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: false,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });
    await flushMicrotasks();

    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: null,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(1_500);
    await flushMicrotasks();

    expect(unregisterPushSubscription).toHaveBeenCalledTimes(2);
    expect(unregisterPushSubscription).toHaveBeenNthCalledWith(2, {
      deviceId: expect.any(String),
      endpoint: ep,
    });
    expect(onBrowserPushEndpointChange).toHaveBeenLastCalledWith(null);
    hook.unmount();
  });

  it('unregisters server endpoint when 2B cleanup runs without a liveSub.endpoint', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/no-livesub-2b-tok';
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: null });
    const settingsRef = { current: disabledSettings };
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => true);

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription: vi.fn(),
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(1_500);
    await flushMicrotasks();

    expect(mocks.unsubscribePush).not.toHaveBeenCalled();
    expect(unregisterPushSubscription).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledWith({
      deviceId: expect.any(String),
      endpoint: ep,
    });
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);
    hook.unmount();
  });

  it('retries direct unsubscribePushSubscription transient server failure via Effect 1 on reconnect', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/direct-unsub-fail-tok';
    mockSettingsGetSync.mockReturnValue(enabledSettings);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: enabledSettings };
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(true);

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: undefined,
      checkedServerEndpoint: null,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await hook.result.unsubscribePushSubscription();
    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledTimes(1);

    // Settings update to disabled while offline, then reconnect restores server cleanup
    mockSettingsGetSync.mockReturnValue(disabledSettings);
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    settingsRef.current = disabledSettings;
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: false,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: undefined,
      checkedServerEndpoint: null,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });
    await flushMicrotasks();

    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: undefined,
      checkedServerEndpoint: null,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(1_500);
    await flushMicrotasks();

    expect(unregisterPushSubscription).toHaveBeenCalledTimes(2);
    expect(unregisterPushSubscription).toHaveBeenNthCalledWith(2, {
      deviceId: expect.any(String),
      endpoint: ep,
    });
    hook.unmount();
  });

  it('propagates rotated endpoint via onBrowserPushEndpointChange in both adoption and cleanup paths', async () => {
    const staleEp = 'https://fcm.googleapis.com/fcm/send/stale-ep';
    const rotatedEp = 'https://fcm.googleapis.com/fcm/send/rotated-ep';

    // 1. Adoption candidate sees rotated live endpoint -> updates browserPushEndpoint without adopting or unsubscribing
    const adoptEnv = createMockNotificationService({ existingEndpoint: staleEp });
    const adoptFn = vi.fn();
    const adoptEndpointChange = vi.fn();
    adoptEnv.setExistingEndpoint(rotatedEp);

    const adoptHook = renderHook(usePushSubscriptionSync, {
      notificationService: adoptEnv.service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef: { current: disabledSettings },
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: staleEp,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: staleEp,
      onAdoptExistingSubscription: adoptFn,
      onBrowserPushEndpointChange: adoptEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription: vi.fn(async () => {}),
    });

    await flushMicrotasks();
    expect(adoptEndpointChange).toHaveBeenCalledWith(rotatedEp);
    expect(adoptFn).not.toHaveBeenCalled();
    expect(adoptEnv.mocks.unsubscribePush).not.toHaveBeenCalled();
    adoptHook.unmount();

    // 2. Cleanup candidate sees rotated live endpoint -> updates browserPushEndpoint without unsubscribing
    const cleanupEnv = createMockNotificationService({ existingEndpoint: staleEp });
    const cleanupEndpointChange = vi.fn();
    const unregisterMock = vi.fn(async () => {});

    const cleanupHook = renderHook(usePushSubscriptionSync, {
      notificationService: cleanupEnv.service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-2',
      notificationsEnabled: false,
      settingsRef: { current: disabledSettings },
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: staleEp,
      isEndpointRegisteredForUser: false,
      checkedServerEndpoint: staleEp,
      onAdoptExistingSubscription: vi.fn(),
      onBrowserPushEndpointChange: cleanupEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription: unregisterMock,
    });

    cleanupEnv.setExistingEndpoint(rotatedEp);
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();

    expect(cleanupEndpointChange).toHaveBeenCalledWith(rotatedEp);
    expect(cleanupEnv.mocks.unsubscribePush).not.toHaveBeenCalled();
    expect(unregisterMock).not.toHaveBeenCalled();
    cleanupHook.unmount();
  });

  it('cleans up expired browser subscription instead of adopting it', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/expired-tok';
    const { service, mocks } = createMockNotificationService({
      existingEndpoint: ep,
      expirationTime: Date.now() - 1_000,
    });
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef: { current: disabledSettings },
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledWith({
      deviceId: expect.any(String),
      endpoint: ep,
    });
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);
    hook.unmount();
  });

  it('cleans up subscription and resets status to permission_denied when permission is denied', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/revoked-perm-tok';
    const { service, mocks } = createMockNotificationService({
      existingEndpoint: ep,
      permission: 'denied',
    });
    const onAdoptExistingSubscription = vi.fn();
    const onBrowserPushEndpointChange = vi.fn();
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef: { current: disabledSettings },
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep,
      isEndpointRegisteredForUser: true,
      checkedServerEndpoint: ep,
      onAdoptExistingSubscription,
      onBrowserPushEndpointChange,
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();

    expect(onAdoptExistingSubscription).not.toHaveBeenCalled();
    expect(mocks.unsubscribePush).toHaveBeenCalledTimes(1);
    expect(unregisterPushSubscription).toHaveBeenCalledWith({
      deviceId: expect.any(String),
      endpoint: ep,
    });
    expect(mocks.resetPushStatus).toHaveBeenCalledWith('permission_denied');
    expect(onBrowserPushEndpointChange).toHaveBeenCalledWith(null);
    hook.unmount();
  });

  it('cancels scheduled 2B cleanup if notifications are toggled ON during the 1500ms debounce', async () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/debounce-cancel-tok';
    mockHasExplicitNotificationsPreference.mockReturnValue(true);
    const { service, mocks } = createMockNotificationService({ existingEndpoint: ep });
    const settingsRef = { current: disabledSettings };
    const unregisterPushSubscription = vi.fn(async () => {});

    const hook = renderHook(usePushSubscriptionSync, {
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: false,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: ep as string | null,
      isEndpointRegisteredForUser: true as boolean | undefined,
      checkedServerEndpoint: ep as string | null,
      onAdoptExistingSubscription: vi.fn(),
      onBrowserPushEndpointChange: vi.fn(),
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.unsubscribePush).not.toHaveBeenCalled();

    // Toggle notifications back ON before 1500ms elapses
    mockSettingsGetSync.mockReturnValue(enabledSettings);
    settingsRef.current = enabledSettings;
    hook.rerender({
      notificationService: service,
      isConvexConfigured: true,
      isAuthenticated: true,
      isConvexConnected: true,
      currentUserId: 'user-1',
      notificationsEnabled: true,
      settingsRef,
      vapidPublicKey: null,
      isServerSubscriptionRegistered: false,
      browserPushEndpoint: null,
      isEndpointRegisteredForUser: undefined,
      checkedServerEndpoint: null,
      onAdoptExistingSubscription: vi.fn(),
      onBrowserPushEndpointChange: vi.fn(),
      registerPushSubscription: vi.fn(async () => {}),
      unregisterPushSubscription,
    });

    await vi.advanceTimersByTimeAsync(2_000);
    await flushMicrotasks();

    expect(mocks.unsubscribePush).not.toHaveBeenCalled();
    expect(unregisterPushSubscription).not.toHaveBeenCalled();
    hook.unmount();
  });
});

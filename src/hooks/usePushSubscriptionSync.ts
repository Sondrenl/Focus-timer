import { useState, useEffect, useCallback, useRef, MutableRefObject } from 'react';
import {
  NotificationService,
  PushRegisterPayload,
  PushSubscriptionStatus,
} from '../services/notification/NotificationService';
import { UserSettings } from '../types/settings';
import { DEVICE_ID } from '../context/timer/timerPersistence';
import { settingsRepository } from '../context/services';

const PUSH_RESYNC_TTL_MS = 15 * 60 * 1000;
const SERVER_PRUNE_RECOVERY_COOLDOWN_MS = 30 * 1000;
const UNSUB_RECONCILE_DEBOUNCE_MS = 1_500;
const SYNC_ERROR_RETRY_DELAYS_MS = [3_000, 8_000, 20_000];
const VAPID_KEY_LOAD_TIMEOUT_MS = 4_000;

interface UsePushSubscriptionSyncParams {
  notificationService: NotificationService;
  isConvexConfigured: boolean;
  isAuthenticated: boolean;
  isConvexConnected?: boolean;
  currentUserId?: string | null;
  isLoggingOutRef?: MutableRefObject<boolean>;
  notificationsEnabled: boolean;
  settingsRef: MutableRefObject<UserSettings>;
  vapidPublicKey?: string | null;
  isServerSubscriptionRegistered?: boolean;
  browserPushEndpoint?: string | null;
  isEndpointRegisteredForUser?: boolean;
  checkedServerEndpoint?: string | null;
  onAdoptExistingSubscription?: () => void;
  onBrowserPushEndpointChange?: (endpoint: string | null) => void;
  registerPushSubscription: (args: PushRegisterPayload) => Promise<unknown>;
  unregisterPushSubscription?: (args: { deviceId: string; endpoint?: string }) => Promise<unknown>;
}

export function usePushSubscriptionSync({
  notificationService,
  isConvexConfigured,
  isAuthenticated,
  isConvexConnected = true,
  currentUserId = null,
  isLoggingOutRef,
  notificationsEnabled,
  settingsRef,
  vapidPublicKey,
  isServerSubscriptionRegistered,
  browserPushEndpoint = null,
  isEndpointRegisteredForUser,
  checkedServerEndpoint,
  onAdoptExistingSubscription,
  onBrowserPushEndpointChange,
  registerPushSubscription,
  unregisterPushSubscription,
}: UsePushSubscriptionSyncParams) {
  const [pushStatus, setPushStatus] = useState<PushSubscriptionStatus>(() =>
    notificationService.getPushStatus()
  );
  const [pendingUnregisterEndpoint, setPendingUnregisterEndpoint] = useState<string | null>(null);
  const pendingUnregisterEndpointRef = useRef<string | null>(pendingUnregisterEndpoint);
  pendingUnregisterEndpointRef.current = pendingUnregisterEndpoint;
  const lastSyncedAtRef = useRef<number>(0);
  const lastPruneRecoveryAtRef = useRef<number>(0);
  const lastUnsubReconcileAtRef = useRef<number>(0);
  const lastOrphanCleanupAtRef = useRef<number>(0);
  const lastOrphanCleanupTargetRef = useRef<string | null>(null);
  const unsubReconcileInFlightRef = useRef<boolean>(false);
  const prevConnectedRef = useRef<boolean>(isConvexConnected);
  const isConvexConnectedRef = useRef<boolean>(isConvexConnected);
  isConvexConnectedRef.current = isConvexConnected;
  const isServerRegisteredRef = useRef<boolean | undefined>(isServerSubscriptionRegistered);
  isServerRegisteredRef.current = isServerSubscriptionRegistered;
  const onAdoptExistingSubscriptionRef = useRef(onAdoptExistingSubscription);
  onAdoptExistingSubscriptionRef.current = onAdoptExistingSubscription;
  const onBrowserPushEndpointChangeRef = useRef(onBrowserPushEndpointChange);
  onBrowserPushEndpointChangeRef.current = onBrowserPushEndpointChange;
  const prevNotificationsEnabledRef = useRef<boolean>(notificationsEnabled);
  const prevUserIdRef = useRef<string | null>(currentUserId);
  const disabledInSessionRef = useRef<boolean>(false);
  const adoptedUserEndpointRef = useRef<string | null>(null);
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  const isAuthOperational = isConvexConfigured && isAuthenticated;
  const isAuthOperationalRef = useRef<boolean>(isAuthOperational);
  isAuthOperationalRef.current = isAuthOperational;

  const vapidPublicKeyRef = useRef<string | null | undefined>(vapidPublicKey);
  vapidPublicKeyRef.current = vapidPublicKey;
  const vapidWaitersRef = useRef<Set<(value: string | null | undefined) => void>>(new Set());

  const resolveVapidWaiters = useCallback((value: string | null | undefined) => {
    if (vapidWaitersRef.current.size === 0) return;
    const waiters = Array.from(vapidWaitersRef.current);
    vapidWaitersRef.current.clear();
    for (const resolve of waiters) {
      resolve(value);
    }
  }, []);

  useEffect(() => {
    if (vapidPublicKey !== undefined) {
      resolveVapidWaiters(vapidPublicKey);
    }
  }, [vapidPublicKey, resolveVapidWaiters]);

  useEffect(() => {
    if (!isAuthOperational || !notificationsEnabled || !isConvexConnected || isLoggingOutRef?.current) {
      resolveVapidWaiters(undefined);
    }
  }, [isAuthOperational, notificationsEnabled, isConvexConnected, isLoggingOutRef, resolveVapidWaiters]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      resolveVapidWaiters(undefined);
    };
  }, [resolveVapidWaiters]);

  const waitForVapidPublicKey = useCallback((): Promise<string | null | undefined> => {
    if (!isMountedRef.current) {
      return Promise.resolve(undefined);
    }
    if (vapidPublicKeyRef.current !== undefined) {
      return Promise.resolve(vapidPublicKeyRef.current);
    }
    return new Promise((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onResolve = (value: string | null | undefined) => {
        if (settled) return;
        settled = true;
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        vapidWaitersRef.current.delete(onResolve);
        resolve(value);
      };
      vapidWaitersRef.current.add(onResolve);
      timer = setTimeout(() => {
        onResolve(vapidPublicKeyRef.current);
      }, VAPID_KEY_LOAD_TIMEOUT_MS);
    });
  }, []);

  const clearScheduledRetry = useCallback(() => {
    if (retryTimeoutRef.current !== null) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => clearScheduledRetry, [clearScheduledRetry]);

  const isNotificationsEnabledLive = useCallback((): boolean => {
    if (!settingsRef.current.notificationsEnabled) return false;
    try {
      return Boolean(settingsRepository.getSync().notificationsEnabled);
    } catch {
      return Boolean(settingsRef.current.notificationsEnabled);
    }
  }, [settingsRef]);

  useEffect(() => {
    setPushStatus(notificationService.getPushStatus());
    return notificationService.subscribePushStatus((status) => {
      if (status !== 'active') {
        lastSyncedAtRef.current = 0;
      }
      setPushStatus(status);
    });
  }, [notificationService]);

  const handleMissingPermission = useCallback(
    (requireServerRegistered = true) => {
      clearScheduledRetry();
      retryAttemptRef.current = 0;
      lastSyncedAtRef.current = 0;
      const perm = notificationService.getPermissionState();
      notificationService.resetPushStatus(
        perm === 'unsupported'
          ? 'unsupported'
          : perm === 'denied'
            ? 'permission_denied'
            : 'unsubscribed'
      );
      if (
        perm === 'denied' &&
        (!requireServerRegistered || isServerRegisteredRef.current === true) &&
        unregisterPushSubscription
      ) {
        void unregisterPushSubscription({ deviceId: DEVICE_ID }).catch(() => {});
      }
    },
    [clearScheduledRetry, notificationService, unregisterPushSubscription]
  );

  const performSyncRef = useRef<() => Promise<{ ok: boolean; status: PushSubscriptionStatus; reason?: string }>>(
    async () => ({ ok: false, status: 'unsubscribed' })
  );

  const performSync = useCallback(async () => {
    clearScheduledRetry();
    if (!isAuthOperational || isLoggingOutRef?.current || !isNotificationsEnabledLive()) {
      retryAttemptRef.current = 0;
      return {
        ok: false,
        status: 'unsubscribed' as PushSubscriptionStatus,
        reason: 'Notifications disabled, unauthenticated, or logging out',
      };
    }
    if (!isConvexConnectedRef.current) {
      return {
        ok: false,
        status: 'error' as PushSubscriptionStatus,
        reason: 'Offline',
      };
    }

    let resolvedVapidKey = vapidPublicKeyRef.current;
    if (resolvedVapidKey === undefined) {
      resolvedVapidKey = await waitForVapidPublicKey();
      if (
        !isMountedRef.current ||
        !isAuthOperationalRef.current ||
        isLoggingOutRef?.current ||
        !isNotificationsEnabledLive()
      ) {
        retryAttemptRef.current = 0;
        return {
          ok: false,
          status: 'unsubscribed' as PushSubscriptionStatus,
          reason: 'Notifications disabled, unauthenticated, or logging out',
        };
      }
      if (!isConvexConnectedRef.current) {
        return {
          ok: false,
          status: 'error' as PushSubscriptionStatus,
          reason: 'Offline',
        };
      }
      if (resolvedVapidKey === undefined) {
        return {
          ok: false,
          status: 'error' as PushSubscriptionStatus,
          reason: 'VAPID public key still loading',
        };
      }
    }

    const result = await notificationService.syncPushSubscription({
      vapidPublicKey: resolvedVapidKey,
      deviceId: DEVICE_ID,
      registerFn: registerPushSubscription,
    });
    if (result.ok) {
      lastSyncedAtRef.current = Date.now();
      retryAttemptRef.current = 0;
    } else if (
      result.status === 'error' &&
      retryTimeoutRef.current === null &&
      isMountedRef.current &&
      isAuthOperationalRef.current &&
      isConvexConnectedRef.current &&
      !isLoggingOutRef?.current &&
      isNotificationsEnabledLive() &&
      retryAttemptRef.current < SYNC_ERROR_RETRY_DELAYS_MS.length
    ) {
      const delayMs = SYNC_ERROR_RETRY_DELAYS_MS[retryAttemptRef.current];
      retryAttemptRef.current += 1;
      retryTimeoutRef.current = setTimeout(() => {
        retryTimeoutRef.current = null;
        void performSyncRef.current();
      }, delayMs);
    }
    return result;
  }, [
    clearScheduledRetry,
    isAuthOperational,
    notificationService,
    registerPushSubscription,
    isLoggingOutRef,
    isNotificationsEnabledLive,
    waitForVapidPublicKey,
  ]);
  performSyncRef.current = performSync;

  const canAutoSync = useCallback((): boolean => {
    return Boolean(
      isAuthOperational &&
        isConvexConnectedRef.current &&
        !isLoggingOutRef?.current &&
        isNotificationsEnabledLive() &&
        vapidPublicKey &&
        notificationService.hasPermission()
    );
  }, [
    isAuthOperational,
    isLoggingOutRef,
    isNotificationsEnabledLive,
    vapidPublicKey,
    notificationService,
  ]);

  const syncPushSubscription = useCallback(async () => {
    retryAttemptRef.current = 0;
    if (!isAuthOperational || isLoggingOutRef?.current) {
      clearScheduledRetry();
      notificationService.resetPushStatus('unsubscribed');
      return { ok: false, status: 'unsubscribed' as PushSubscriptionStatus, reason: 'Unauthenticated' };
    }
    if (!isNotificationsEnabledLive()) {
      clearScheduledRetry();
      notificationService.resetPushStatus('unsubscribed');
      return {
        ok: false,
        status: 'unsubscribed' as PushSubscriptionStatus,
        reason: 'Notifications disabled',
      };
    }
    return performSync();
  }, [
    clearScheduledRetry,
    notificationService,
    isAuthOperational,
    isLoggingOutRef,
    isNotificationsEnabledLive,
    performSync,
  ]);

  const unsubscribePushSubscription = useCallback(async () => {
    clearScheduledRetry();
    retryAttemptRef.current = 0;
    lastSyncedAtRef.current = 0;
    disabledInSessionRef.current = true;
    adoptedUserEndpointRef.current = null;
    unsubReconcileInFlightRef.current = true;
    let serverUnregisterFailed = false;
    let failedEndpoint: string | null = null;

    try {
      await notificationService.unsubscribePush(
        isAuthOperationalRef.current && unregisterPushSubscription
          ? async (endpoint) => {
              try {
                await unregisterPushSubscription({
                  deviceId: DEVICE_ID,
                  ...(endpoint ? { endpoint } : {}),
                });
              } catch {
                serverUnregisterFailed = true;
                failedEndpoint = endpoint ?? null;
              }
            }
          : undefined
      );
      if (isMountedRef.current) {
        if (serverUnregisterFailed && failedEndpoint) {
          lastUnsubReconcileAtRef.current = Date.now();
          setPendingUnregisterEndpoint(failedEndpoint);
        } else {
          setPendingUnregisterEndpoint(null);
        }
        onBrowserPushEndpointChangeRef.current?.(null);
      }
    } finally {
      unsubReconcileInFlightRef.current = false;
    }
  }, [clearScheduledRetry, notificationService, unregisterPushSubscription]);

  // Register/refresh Web Push subscription when authenticated + notifications enabled
  useEffect(() => {
    if (!isAuthOperational || !notificationsEnabled || isLoggingOutRef?.current) {
      clearScheduledRetry();
      retryAttemptRef.current = 0;
      lastSyncedAtRef.current = 0;
      notificationService.resetPushStatus('unsubscribed');
      return;
    }
    if (vapidPublicKey === null) {
      clearScheduledRetry();
      retryAttemptRef.current = 0;
      lastSyncedAtRef.current = 0;
      notificationService.resetPushStatus('unconfigured');
      return;
    }
    if (!vapidPublicKey) return;
    if (!notificationService.hasPermission()) {
      handleMissingPermission(true);
      return;
    }

    retryAttemptRef.current = 0;
    void performSync();
  }, [
    clearScheduledRetry,
    notificationService,
    isAuthOperational,
    currentUserId,
    notificationsEnabled,
    vapidPublicKey,
    isLoggingOutRef,
    handleMissingPermission,
    performSync,
  ]);

  // Track user transitions and authenticated manual disable events so 2B never re-adopts after a toggle OFF
  useEffect(() => {
    const switchedUser =
      prevUserIdRef.current !== null &&
      currentUserId !== null &&
      prevUserIdRef.current !== currentUserId;
    if (!isAuthOperational || switchedUser) {
      disabledInSessionRef.current = false;
      adoptedUserEndpointRef.current = null;
      setPendingUnregisterEndpoint(null);
    }
    if (!isAuthOperational || currentUserId !== null) {
      prevUserIdRef.current = currentUserId;
    }

    if (notificationsEnabled) {
      setPendingUnregisterEndpoint(null);
    } else if (
      isAuthOperational &&
      prevNotificationsEnabledRef.current &&
      settingsRepository.hasExplicitNotificationsPreference()
    ) {
      disabledInSessionRef.current = true;
      adoptedUserEndpointRef.current = null;
    }
    prevNotificationsEnabledRef.current = notificationsEnabled;
  }, [isAuthOperational, currentUserId, notificationsEnabled]);

  // Reconcile server-side unsubscribe after reconnect if notifications were disabled,
  // browser permission was revoked while offline, or a prior endpoint unregister failed transiently
  useEffect(() => {
    const shouldBeUnsubscribed =
      !notificationsEnabled || notificationService.getPermissionState() === 'denied';
    const needsServerCleanup =
      isServerSubscriptionRegistered === true || pendingUnregisterEndpoint !== null;
    if (!shouldBeUnsubscribed || !needsServerCleanup) {
      lastUnsubReconcileAtRef.current = 0;
      return;
    }
    if (!isAuthOperational || !isConvexConnected || isLoggingOutRef?.current) {
      if (!isConvexConnected) {
        lastUnsubReconcileAtRef.current = 0;
      }
      return;
    }
    const now = Date.now();
    if (
      unsubReconcileInFlightRef.current ||
      now - lastUnsubReconcileAtRef.current < SERVER_PRUNE_RECOVERY_COOLDOWN_MS
    ) {
      return;
    }
    const timeoutId = setTimeout(() => {
      const stillShouldBeUnsubscribed =
        !isNotificationsEnabledLive() || notificationService.getPermissionState() === 'denied';
      const activePendingEndpoint = pendingUnregisterEndpointRef.current;
      const stillNeedsCleanup =
        isServerRegisteredRef.current === true || activePendingEndpoint !== null;
      if (
        !stillShouldBeUnsubscribed ||
        !isConvexConnectedRef.current ||
        isLoggingOutRef?.current ||
        !stillNeedsCleanup ||
        unsubReconcileInFlightRef.current
      ) {
        return;
      }
      unsubReconcileInFlightRef.current = true;
      lastUnsubReconcileAtRef.current = Date.now();
      let serverUnregisterFailed = false;
      void notificationService
        .unsubscribePush(
          unregisterPushSubscription
            ? async (endpoint) => {
                const resolvedEndpoint = endpoint ?? activePendingEndpoint ?? undefined;
                try {
                  await unregisterPushSubscription({
                    deviceId: DEVICE_ID,
                    ...(resolvedEndpoint ? { endpoint: resolvedEndpoint } : {}),
                  });
                } catch {
                  serverUnregisterFailed = true;
                }
              }
            : undefined
        )
        .then(() => {
          if (notificationService.getPermissionState() === 'denied') {
            notificationService.resetPushStatus('permission_denied');
          }
          if (isMountedRef.current) {
            if (!serverUnregisterFailed) {
              setPendingUnregisterEndpoint(null);
            }
            onBrowserPushEndpointChangeRef.current?.(null);
          }
        })
        .finally(() => {
          unsubReconcileInFlightRef.current = false;
        });
    }, UNSUB_RECONCILE_DEBOUNCE_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    isAuthOperational,
    isConvexConnected,
    isLoggingOutRef,
    notificationsEnabled,
    isServerSubscriptionRegistered,
    pendingUnregisterEndpoint,
    isNotificationsEnabledLive,
    unregisterPushSubscription,
    notificationService,
  ]);

  // 2B orphaned browser subscription reconciliation when local notificationsEnabled is false:
  // adopt & migrate if Convex confirms the browser endpoint belongs to the signed-in user
  // after cleared/evicted storage; otherwise clean up orphaned browser/server subscriptions.
  useEffect(() => {
    if (!isConvexConnected) {
      lastOrphanCleanupAtRef.current = 0;
    }
    if (
      !isAuthOperational ||
      !isConvexConnected ||
      !currentUserId ||
      isLoggingOutRef?.current ||
      notificationsEnabled ||
      pendingUnregisterEndpoint !== null ||
      !browserPushEndpoint
    ) {
      return;
    }
    if (
      checkedServerEndpoint !== browserPushEndpoint ||
      isEndpointRegisteredForUser === undefined
    ) {
      return;
    }

    const adoptionKey = `${currentUserId}:${browserPushEndpoint}`;
    if (lastOrphanCleanupTargetRef.current !== adoptionKey) {
      lastOrphanCleanupTargetRef.current = adoptionKey;
      lastOrphanCleanupAtRef.current = 0;
    }
    if (adoptedUserEndpointRef.current === adoptionKey) {
      return;
    }

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const scheduleOrphanCleanup = (delayMs: number) => {
      if (timeoutId !== null) return;
      if (
        lastOrphanCleanupAtRef.current > 0 &&
        Date.now() - lastOrphanCleanupAtRef.current < SERVER_PRUNE_RECOVERY_COOLDOWN_MS
      ) {
        return;
      }
      timeoutId = setTimeout(() => {
        timeoutId = null;
        void (async () => {
          if (
            cancelled ||
            !isAuthOperationalRef.current ||
            !isConvexConnectedRef.current ||
            isLoggingOutRef?.current ||
            isNotificationsEnabledLive() ||
            unsubReconcileInFlightRef.current
          ) {
            return;
          }
          const liveSub = await notificationService.getExistingPushSubscription();
          if (cancelled) return;
          if (liveSub?.endpoint && liveSub.endpoint !== browserPushEndpoint) {
            if (isMountedRef.current) {
              lastOrphanCleanupAtRef.current = 0;
              onBrowserPushEndpointChangeRef.current?.(liveSub.endpoint);
            }
            return;
          }
          if (
            !isAuthOperationalRef.current ||
            !isConvexConnectedRef.current ||
            isLoggingOutRef?.current ||
            isNotificationsEnabledLive() ||
            unsubReconcileInFlightRef.current
          ) {
            return;
          }
          const shouldUnregisterServer =
            isServerRegisteredRef.current === true || isEndpointRegisteredForUser === true;
          let serverUnregisterFailed = false;
          const runServerUnregister = async (endpoint?: string) => {
            if (!shouldUnregisterServer || !unregisterPushSubscription) return;
            try {
              await unregisterPushSubscription({
                deviceId: DEVICE_ID,
                ...(endpoint ? { endpoint } : {}),
              });
            } catch {
              serverUnregisterFailed = true;
            }
          };

          unsubReconcileInFlightRef.current = true;
          try {
            if (!liveSub?.endpoint) {
              if (shouldUnregisterServer && unregisterPushSubscription) {
                await runServerUnregister(browserPushEndpoint);
              }
            } else {
              await notificationService.unsubscribePush(
                shouldUnregisterServer && unregisterPushSubscription
                  ? (endpoint) => runServerUnregister(endpoint ?? liveSub.endpoint)
                  : undefined
              );
              if (notificationService.getPermissionState() === 'denied') {
                notificationService.resetPushStatus('permission_denied');
              }
            }

            if (isMountedRef.current) {
              if (serverUnregisterFailed) {
                const now = Date.now();
                lastOrphanCleanupAtRef.current = now;
                lastUnsubReconcileAtRef.current = now;
                setPendingUnregisterEndpoint(liveSub?.endpoint ?? browserPushEndpoint);
              } else {
                lastOrphanCleanupAtRef.current = 0;
                setPendingUnregisterEndpoint(null);
              }
              onBrowserPushEndpointChangeRef.current?.(null);
            }
          } finally {
            unsubReconcileInFlightRef.current = false;
          }
        })();
      }, delayMs);
    };

    const canAdoptCandidate =
      isEndpointRegisteredForUser === true &&
      !disabledInSessionRef.current &&
      !settingsRepository.hasExplicitNotificationsPreference() &&
      notificationService.getPermissionState() === 'granted' &&
      Boolean(onAdoptExistingSubscriptionRef.current);

    if (canAdoptCandidate) {
      void (async () => {
        const liveSub = await notificationService.getExistingPushSubscription();
        if (
          cancelled ||
          !isAuthOperationalRef.current ||
          !isConvexConnectedRef.current ||
          isLoggingOutRef?.current ||
          isNotificationsEnabledLive() ||
          disabledInSessionRef.current ||
          settingsRepository.hasExplicitNotificationsPreference()
        ) {
          return;
        }
        if (!liveSub?.endpoint) {
          if (isMountedRef.current) {
            onBrowserPushEndpointChangeRef.current?.(null);
          }
          return;
        }
        if (liveSub.endpoint !== browserPushEndpoint) {
          if (isMountedRef.current) {
            lastOrphanCleanupAtRef.current = 0;
            onBrowserPushEndpointChangeRef.current?.(liveSub.endpoint);
          }
          return;
        }
        const isExpired =
          typeof liveSub.expirationTime === 'number' && liveSub.expirationTime <= Date.now();
        if (isExpired || notificationService.getPermissionState() !== 'granted') {
          scheduleOrphanCleanup(0);
          return;
        }
        adoptedUserEndpointRef.current = adoptionKey;
        onAdoptExistingSubscriptionRef.current?.();
      })();
    } else {
      const delayMs =
        disabledInSessionRef.current || settingsRepository.hasExplicitNotificationsPreference()
          ? UNSUB_RECONCILE_DEBOUNCE_MS
          : 0;
      scheduleOrphanCleanup(delayMs);
    }

    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
  }, [
    isAuthOperational,
    isConvexConnected,
    isLoggingOutRef,
    currentUserId,
    notificationsEnabled,
    pendingUnregisterEndpoint,
    browserPushEndpoint,
    checkedServerEndpoint,
    isEndpointRegisteredForUser,
    isNotificationsEnabledLive,
    unregisterPushSubscription,
    notificationService,
  ]);

  // Retry push sync when Convex WebSocket reconnects or if server pruned this device's push subscription
  useEffect(() => {
    const wasConnected = prevConnectedRef.current;
    prevConnectedRef.current = isConvexConnected;
    const justReconnected = !wasConnected && isConvexConnected;

    if (!canAutoSync()) return;

    if (
      justReconnected &&
      (notificationService.getPushStatus() !== 'active' || isServerRegisteredRef.current === false)
    ) {
      retryAttemptRef.current = 0;
      lastSyncedAtRef.current = 0;
      void performSync();
      return;
    }

    if (isServerSubscriptionRegistered === false && notificationsEnabled) {
      const now = Date.now();
      if (now - lastPruneRecoveryAtRef.current >= SERVER_PRUNE_RECOVERY_COOLDOWN_MS) {
        lastPruneRecoveryAtRef.current = now;
        retryAttemptRef.current = 0;
        lastSyncedAtRef.current = 0;
        void performSync();
      }
    }
  }, [
    isConvexConnected,
    isServerSubscriptionRegistered,
    notificationsEnabled,
    canAutoSync,
    notificationService,
    performSync,
  ]);

  // Re-sync on Service Worker pushsubscriptionchange / controllerchange
  useEffect(() => {
    return notificationService.subscribePushResyncRequested(() => {
      if (!canAutoSync()) return;
      retryAttemptRef.current = 0;
      lastSyncedAtRef.current = 0;
      void performSync();
    });
  }, [notificationService, canAutoSync, performSync]);

  // Listen to browser Permissions API onchange and focus/online/visibility return
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    let statusObj: PermissionStatus | null = null;

    const handlePermChange = () => {
      if (cancelled || !isAuthOperational || isLoggingOutRef?.current) return;
      if (notificationService.hasPermission()) {
        if (isNotificationsEnabledLive() && vapidPublicKey) {
          lastSyncedAtRef.current = 0;
          void performSync();
        }
      } else {
        handleMissingPermission(false);
      }
    };

    if (navigator?.permissions && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((permStatus) => {
          if (cancelled) return;
          statusObj = permStatus;
          permStatus.addEventListener?.('change', handlePermChange);
        })
        .catch(() => {});
    }

    const handleReturn = async () => {
      if (document.visibilityState === 'hidden') return;
      if (
        !isAuthOperational ||
        isLoggingOutRef?.current ||
        !isNotificationsEnabledLive() ||
        !vapidPublicKey
      ) {
        return;
      }
      if (!notificationService.hasPermission()) {
        handleMissingPermission(true);
        return;
      }
      const serverMissing = isServerRegisteredRef.current === false;
      const endpointChanged = await notificationService.hasSubscriptionChanged();
      if (cancelled) return;
      if (
        !serverMissing &&
        !endpointChanged &&
        notificationService.getPushStatus() === 'active' &&
        Date.now() - lastSyncedAtRef.current < PUSH_RESYNC_TTL_MS
      ) {
        return;
      }
      retryAttemptRef.current = 0;
      void performSync();
    };

    const onEvent = () => {
      void handleReturn();
    };
    window.addEventListener('focus', onEvent);
    window.addEventListener('online', onEvent);
    document.addEventListener('visibilitychange', onEvent);

    return () => {
      cancelled = true;
      statusObj?.removeEventListener?.('change', handlePermChange);
      window.removeEventListener('focus', onEvent);
      window.removeEventListener('online', onEvent);
      document.removeEventListener('visibilitychange', onEvent);
    };
  }, [
    notificationService,
    isAuthOperational,
    isLoggingOutRef,
    isNotificationsEnabledLive,
    vapidPublicKey,
    handleMissingPermission,
    performSync,
  ]);

  return {
    pushStatus,
    syncPushSubscription,
    unsubscribePushSubscription,
  };
}

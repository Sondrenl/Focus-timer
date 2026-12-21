import React, { useState, useEffect, useRef } from 'react';
import { Card } from '../ui/Card';
import { Switch } from '../ui/Switch';
import { Volume2, Bell } from 'lucide-react';
import { UserSettings } from '../../types/settings';
import { SoundService } from '../../services/audio/SoundService';
import {
  NotificationService,
  NotificationPermissionStatus,
  PushSubscriptionStatus,
} from '../../services/notification/NotificationService';
import { getCompletionNotificationCopy } from '../../services/notification/notificationCopy';

interface SoundNotificationSectionProps {
  settings: UserSettings;
  updateSettings: (updates: Partial<UserSettings>) => void | Promise<void>;
  sound: SoundService;
  notifications: NotificationService;
  onSaved: () => void;
  disabled?: boolean;
  pushStatus?: PushSubscriptionStatus;
  isPushAuthenticated?: boolean;
  onSyncPush?: () => Promise<{ ok: boolean; status: PushSubscriptionStatus; reason?: string }>;
  onUnsubscribePush?: () => Promise<void>;
  onScheduleTestPush?: () => Promise<{ scheduled: boolean; reason?: string }>;
}

interface NotifMessage {
  text: string;
  tone: 'error' | 'info';
}

export const SoundNotificationSection: React.FC<SoundNotificationSectionProps> = ({
  settings,
  updateSettings,
  sound,
  notifications,
  onSaved,
  disabled = false,
  pushStatus = 'unsubscribed',
  isPushAuthenticated = false,
  onSyncPush,
  onUnsubscribePush,
  onScheduleTestPush,
}) => {
  const [permissionState, setPermissionState] = useState<NotificationPermissionStatus>(() =>
    notifications.getPermissionState()
  );
  const [notifMessage, setNotifMessage] = useState<NotifMessage | null>(null);
  const [isSchedulingTestPush, setIsSchedulingTestPush] = useState(false);
  const notifFeedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (notifFeedbackTimeoutRef.current !== null) {
        clearTimeout(notifFeedbackTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let permStatusObj: PermissionStatus | null = null;

    const refreshPermission = () => {
      if (cancelled) return;
      setPermissionState(notifications.getPermissionState());
    };
    refreshPermission();

    if (
      typeof navigator !== 'undefined' &&
      navigator?.permissions &&
      typeof navigator.permissions.query === 'function'
    ) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((permStatus) => {
          if (cancelled) return;
          permStatusObj = permStatus;
          permStatus.addEventListener?.('change', refreshPermission);
        })
        .catch(() => {});
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshPermission();
      }
    };

    window.addEventListener('focus', refreshPermission);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      permStatusObj?.removeEventListener?.('change', refreshPermission);
      window.removeEventListener('focus', refreshPermission);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [notifications]);

  const clearNotifMessage = () => {
    if (notifFeedbackTimeoutRef.current !== null) {
      clearTimeout(notifFeedbackTimeoutRef.current);
      notifFeedbackTimeoutRef.current = null;
    }
    setNotifMessage(null);
  };

  const showNotifMessage = (text: string, tone: 'error' | 'info' = 'error') => {
    setNotifMessage({ text, tone });
    if (notifFeedbackTimeoutRef.current !== null) {
      clearTimeout(notifFeedbackTimeoutRef.current);
      notifFeedbackTimeoutRef.current = null;
    }
    if (tone === 'info') {
      notifFeedbackTimeoutRef.current = setTimeout(() => {
        notifFeedbackTimeoutRef.current = null;
        setNotifMessage(null);
      }, 5000);
    }
  };

  const handleTestSound = () => {
    if (disabled) return;
    sound.prepareForPlayback();
    sound.playChime(settings.soundVolume ?? 0.8);
  };

  const effectiveNotificationsEnabled =
    Boolean(settings.notificationsEnabled) && permissionState === 'granted';

  const handleToggleNotifications = async (enable: boolean) => {
    if (disabled) return;
    if (!enable) {
      clearNotifMessage();
      await updateSettings({ notificationsEnabled: false });
      setPermissionState(notifications.getPermissionState());
      onSaved();
      if (onUnsubscribePush) {
        await onUnsubscribePush();
      }
      return;
    }

    const currentPerm = notifications.getPermissionState();
    if (currentPerm === 'unsupported') {
      setPermissionState(currentPerm);
      if (settings.notificationsEnabled) {
        await updateSettings({ notificationsEnabled: false });
      }
      showNotifMessage(
        "Notifications aren't supported here. On iPhone or iPad, add this app to your Home Screen first.",
        'error'
      );
      return;
    }

    if (currentPerm === 'denied') {
      setPermissionState(currentPerm);
      if (settings.notificationsEnabled) {
        await updateSettings({ notificationsEnabled: false });
      }
      showNotifMessage(
        'Notifications are blocked. Allow them for this site in your browser settings, then try again.',
        'error'
      );
      return;
    }

    if (currentPerm === 'granted') {
      setPermissionState(currentPerm);
      clearNotifMessage();
      await updateSettings({ notificationsEnabled: true });
      onSaved();
      if (isPushAuthenticated && onSyncPush) {
        const res = await onSyncPush();
        if (!res.ok) {
          showNotifMessage(
            "Couldn't turn on notifications right now. Check your connection and try again.",
            'error'
          );
        }
      }
      return;
    }

    // Request permission from browser before turning the toggle on
    const granted = await notifications.requestPermission();
    const updatedPerm = notifications.getPermissionState();
    setPermissionState(updatedPerm);

    if (granted) {
      clearNotifMessage();
      await updateSettings({ notificationsEnabled: true });
      onSaved();
      if (isPushAuthenticated && onSyncPush) {
        const res = await onSyncPush();
        if (!res.ok) {
          showNotifMessage(
            "Couldn't turn on notifications right now. Check your connection and try again.",
            'error'
          );
        }
      }
    } else {
      if (settings.notificationsEnabled) {
        await updateSettings({ notificationsEnabled: false });
      }
      if (updatedPerm === 'denied') {
        showNotifMessage(
          'Notifications are blocked. Allow them for this site in your browser settings, then try again.',
          'error'
        );
      } else {
        showNotifMessage(
          "Permission wasn't granted. Allow notifications when prompted to turn this on.",
          'error'
        );
      }
    }
  };

  const handleTestNotification = async () => {
    if (disabled) return;
    const currentPerm = notifications.getPermissionState();
    if (currentPerm === 'unsupported') {
      setPermissionState(currentPerm);
      showNotifMessage(
        "Notifications aren't supported here. On iPhone or iPad, add this app to your Home Screen first.",
        'error'
      );
      return;
    }

    let granted = currentPerm === 'granted';
    if (granted) {
      setPermissionState('granted');
    } else {
      granted = await notifications.requestPermission();
      const updatedPerm = notifications.getPermissionState();
      setPermissionState(updatedPerm);

      if (!granted) {
        showNotifMessage(
          updatedPerm === 'denied'
            ? 'Notifications are blocked. Allow them for this site in your browser settings, then try again.'
            : "Permission wasn't granted. Allow notifications when prompted to turn this on.",
          'error'
        );
        return;
      }
    }

    if (!settings.notificationsEnabled) {
      await updateSettings({ notificationsEnabled: true });
      onSaved();
    }

    if (isPushAuthenticated && onSyncPush) {
      void onSyncPush();
    }

    const { title, body } = getCompletionNotificationCopy('WORK');
    const sent = await notifications.notify(title, body, true, undefined, {
      silent: !settings.soundEnabled,
    });
    if (sent) {
      showNotifMessage('Test notification sent.', 'info');
    } else {
      showNotifMessage(
        "Couldn't send test notification. Check your device notification settings and try again.",
        'error'
      );
    }
  };

  const handleDelayedPushTest = async () => {
    if (disabled || !onScheduleTestPush || isSchedulingTestPush) return;
    setIsSchedulingTestPush(true);
    try {
      if (onSyncPush) {
        const syncRes = await onSyncPush();
        if (!syncRes.ok) {
          showNotifMessage(
            "Couldn't turn on notifications right now. Check your connection and try again.",
            'error'
          );
          return;
        }
      }
      const res = await onScheduleTestPush();
      if (res.scheduled) {
        showNotifMessage(
          'Test notification scheduled in 5 seconds — lock your screen to check.',
          'info'
        );
      } else if (res.reason === 'rate_limited') {
        showNotifMessage(
          'Please wait a few seconds before sending another test notification.',
          'info'
        );
      } else {
        showNotifMessage(
          "Couldn't send test notification right now. Check your connection and try again.",
          'error'
        );
      }
    } catch {
      showNotifMessage(
        "Couldn't send test notification right now. Check your connection and try again.",
        'error'
      );
    } finally {
      setIsSchedulingTestPush(false);
    }
  };

  const getNotificationSubtitle = (): { text: string; className: string } | null => {
    if (notifMessage) {
      return {
        text: notifMessage.text,
        className:
          notifMessage.tone === 'error'
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-md-primary font-medium',
      };
    }
    if (effectiveNotificationsEnabled && isPushAuthenticated) {
      if (pushStatus === 'unsupported') {
        return {
          text: "Notifications aren't supported in this browser.",
          className: 'text-rose-600 dark:text-rose-400',
        };
      }
      if (pushStatus === 'error' || pushStatus === 'unconfigured') {
        return {
          text: "Notifications couldn't connect right now. Check your connection and try turning them off and on again.",
          className: 'text-rose-600 dark:text-rose-400',
        };
      }
    }
    return null;
  };

  const notifSubtitle = getNotificationSubtitle();

  return (
    <Card variant="filled" className="p-6 bg-md-surface-container-low border border-md-outline-variant/20 flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-md-tertiary/10 text-md-tertiary flex items-center justify-center">
            <Volume2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-md-on-surface">Audio & Alerts</h3>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {/* Audio Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm font-semibold text-md-on-surface">Audio</div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={handleTestSound}
              disabled={disabled}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-md-surface-container hover:bg-md-surface-container-high text-xs font-semibold text-md-primary transition-colors shrink-0 flex items-center justify-center"
            >
              Test Audio
            </button>
            <Switch
              checked={settings.soundEnabled}
              disabled={disabled}
              onChange={(val) => {
                if (disabled) return;
                if (val) {
                  sound.prepareForPlayback();
                }
                updateSettings({ soundEnabled: val });
                onSaved();
              }}
            />
          </div>
        </div>

        {/* Audio Volume Slider */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-md-outline-variant/15 pt-4">
          <div className="text-sm font-semibold text-md-on-surface">Audio Volume</div>
          <div className="flex items-center gap-3.5 w-full sm:w-auto shrink-0">
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={settings.soundVolume ?? 0.8}
              onChange={(e) => {
                if (disabled) return;
                const val = parseFloat(e.target.value);
                sound.prepareForPlayback();
                updateSettings({ soundVolume: Math.round(val * 100) / 100 });
              }}
              onMouseUp={onSaved}
              onTouchEnd={onSaved}
              onKeyUp={onSaved}
              className="flex-1 sm:w-48 md:w-60 h-2.5 rounded-full accent-md-primary cursor-pointer bg-md-surface-container-highest"
              aria-label="Audio Volume"
            />
            <span className="text-sm font-bold text-md-on-surface w-12 text-right tabular-nums shrink-0">
              {Math.round((settings.soundVolume ?? 0.8) * 100)}%
            </span>
          </div>
        </div>

        {/* Notifications Toggle & Test */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-md-outline-variant/15 pt-4">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-md-on-surface-variant shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-md-on-surface">Notifications</div>
              {notifSubtitle && (
                <div className={`text-xs ${notifSubtitle.className}`}>{notifSubtitle.text}</div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isPushAuthenticated &&
              effectiveNotificationsEnabled &&
              onScheduleTestPush && (
                <button
                  onClick={handleDelayedPushTest}
                  disabled={disabled || isSchedulingTestPush}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-md-surface-container hover:bg-md-surface-container-high text-xs font-semibold text-md-secondary transition-colors shrink-0 flex items-center justify-center disabled:opacity-60"
                  title="Send a test notification after 5 seconds so you can lock your phone to check it"
                >
                  {isSchedulingTestPush ? 'Scheduling…' : 'Test Lock-Screen (5s)'}
                </button>
              )}
            <button
              onClick={handleTestNotification}
              disabled={disabled}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-md-surface-container hover:bg-md-surface-container-high text-xs font-semibold text-md-primary transition-colors shrink-0 flex items-center justify-center"
            >
              Test Alert
            </button>
            <Switch
              checked={effectiveNotificationsEnabled}
              disabled={disabled}
              onChange={handleToggleNotifications}
            />
          </div>
        </div>
      </div>
    </Card>
  );
};

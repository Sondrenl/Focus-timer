import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { SoundNotificationSection } from '../src/components/settings/SoundNotificationSection';
import { DEFAULT_SETTINGS, type UserSettings } from '../src/types/settings';
import type { SoundService } from '../src/services/audio/SoundService';
import type {
  NotificationPermissionStatus,
  NotificationService,
  PushSubscriptionStatus,
} from '../src/services/notification/NotificationService';

function renderSection(options: {
  notificationsEnabled: boolean;
  soundEnabled?: boolean;
  permissionState: NotificationPermissionStatus;
  pushStatus?: PushSubscriptionStatus;
  isPushAuthenticated?: boolean;
  otherPushDeviceCount?: number;
}) {
  const settings: UserSettings = {
    ...DEFAULT_SETTINGS,
    soundEnabled: options.soundEnabled ?? false,
    notificationsEnabled: options.notificationsEnabled,
  };

  const mockNotifications = {
    getPermissionState: () => options.permissionState,
  } as unknown as NotificationService;

  const mockSound = {} as unknown as SoundService;

  return renderToStaticMarkup(
    React.createElement(SoundNotificationSection, {
      settings,
      updateSettings: vi.fn(),
      sound: mockSound,
      notifications: mockNotifications,
      onSaved: vi.fn(),
      pushStatus: options.pushStatus ?? 'unsubscribed',
      isPushAuthenticated: options.isPushAuthenticated ?? true,
      otherPushDeviceCount: options.otherPushDeviceCount ?? 0,
      onScheduleTestPush: vi.fn(async () => ({ scheduled: true })),
    })
  );
}

function getNotificationSwitchChecked(html: string): string | null {
  const matches = [...html.matchAll(/role="switch"[^>]*aria-checked="(true|false)"/g)];
  return matches.length >= 2 ? matches[1][1] : null;
}

describe('SoundNotificationSection toggle & multi-browser status copy', () => {
  it('renders notification switch as unchecked when notificationsEnabled is true but browser permission is not granted', () => {
    for (const perm of ['denied', 'default', 'unsupported'] as const) {
      const html = renderSection({
        notificationsEnabled: true,
        soundEnabled: true,
        permissionState: perm,
        pushStatus: 'active',
        isPushAuthenticated: true,
      });

      expect(getNotificationSwitchChecked(html)).toBe('false');
      expect(html).not.toContain('Test Lock-Screen (5s)');
    }
  });

  it('renders notification switch as checked and exposes Test Lock-Screen button only when enabled and granted', () => {
    const html = renderSection({
      notificationsEnabled: true,
      soundEnabled: false,
      permissionState: 'granted',
      pushStatus: 'active',
      isPushAuthenticated: true,
    });

    expect(getNotificationSwitchChecked(html)).toBe('true');
    expect(html).toContain('Test Lock-Screen (5s)');
  });

  it('uses per-browser wording and surfaces otherPushDeviceCount accurately across states', () => {
    // OFF / default with 0, 1, and 2 other devices
    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'default',
        otherPushDeviceCount: 0,
      })
    ).toContain('Push notifications for this browser when intervals complete');

    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'default',
        otherPushDeviceCount: 1,
      })
    ).toContain('Off in this browser — Active on 1 other browser or device.');

    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'default',
        otherPushDeviceCount: 2,
      })
    ).toContain('Off in this browser — Active on 2 other browsers or devices.');

    // OFF / granted with 0 and 1 other device
    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'granted',
        otherPushDeviceCount: 0,
      })
    ).toContain('Permission granted — toggle switch on to enable alerts in this browser');

    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'granted',
        otherPushDeviceCount: 1,
      })
    ).toContain('Off in this browser — Active on 1 other browser or device. Toggle on to also alert here.');

    // Denied with and without other devices
    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'denied',
        otherPushDeviceCount: 0,
      })
    ).toContain('Blocked in this browser — enable Notifications in your browser site settings');

    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'denied',
        otherPushDeviceCount: 2,
      })
    ).toContain(
      'Blocked in this browser — enable Notifications in your browser site settings. Active on 2 other browsers or devices.'
    );

    // Unsupported with other devices
    expect(
      renderSection({
        notificationsEnabled: false,
        permissionState: 'unsupported',
        otherPushDeviceCount: 1,
      })
    ).toContain(
      'Requires Add to Home Screen on iOS, or a supported desktop/Android browser — Active on 1 other browser or device.'
    );

    // Active ON with 0, 1, and 3 other devices
    expect(
      renderSection({
        notificationsEnabled: true,
        permissionState: 'granted',
        pushStatus: 'active',
        otherPushDeviceCount: 0,
      })
    ).toContain('Background Web Push active in this browser — delivers on locked screens &amp; watches');

    expect(
      renderSection({
        notificationsEnabled: true,
        permissionState: 'granted',
        pushStatus: 'active',
        otherPushDeviceCount: 1,
      })
    ).toContain('Background Web Push active in this browser (and 1 other browser/device)');

    expect(
      renderSection({
        notificationsEnabled: true,
        permissionState: 'granted',
        pushStatus: 'active',
        otherPushDeviceCount: 3,
      })
    ).toContain('Background Web Push active in this browser (and 3 other browsers/devices)');

    // Unauthenticated should not show otherPushDeviceCount note
    const unauthHtml = renderSection({
      notificationsEnabled: false,
      permissionState: 'default',
      isPushAuthenticated: false,
      otherPushDeviceCount: 2,
    });
    expect(unauthHtml).toContain('Push notifications for this browser when intervals complete');
    expect(unauthHtml).not.toContain('other browser');
  });
});

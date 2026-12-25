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
      onScheduleTestPush: vi.fn(async () => ({ scheduled: true })),
    })
  );
}

function getNotificationSwitchChecked(html: string): string | null {
  const matches = [...html.matchAll(/role="switch"[^>]*aria-checked="(true|false)"/g)];
  return matches.length >= 2 ? matches[1][1] : null;
}

describe('SoundNotificationSection toggle & error-only copy', () => {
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

  it('uses Audio and Audio Volume labels without help text', () => {
    const html = renderSection({
      notificationsEnabled: false,
      permissionState: 'default',
    });

    expect(html).toContain('>Audio<');
    expect(html).toContain('>Test Audio<');
    expect(html).toContain('>Audio Volume<');
    expect(html).not.toContain('Sound &amp; Chime');
    expect(html).not.toContain('Chime Volume');
    expect(html).not.toContain('in-app chime');
    expect(html).not.toContain('web chime volume');
  });

  it('hides notification subtitle text when working, connecting, or cleanly off', () => {
    const offHtml = renderSection({
      notificationsEnabled: false,
      permissionState: 'default',
    });
    expect(offHtml).not.toContain('Push notifications for this browser');
    expect(offHtml).not.toContain('other browser');

    const grantedOffHtml = renderSection({
      notificationsEnabled: false,
      permissionState: 'granted',
    });
    expect(grantedOffHtml).not.toContain('Permission granted');

    const activeHtml = renderSection({
      notificationsEnabled: true,
      permissionState: 'granted',
      pushStatus: 'active',
    });
    expect(activeHtml).not.toContain('Background Web Push');
    expect(activeHtml).not.toContain('delivers on locked screens');

    const connectingHtml = renderSection({
      notificationsEnabled: true,
      permissionState: 'granted',
      pushStatus: 'unsubscribed',
    });
    expect(connectingHtml).not.toContain('connecting background push');
  });

  it('shows a plain-language error message when push fails while notifications are enabled', () => {
    for (const status of ['error', 'unconfigured'] as const) {
      const html = renderSection({
        notificationsEnabled: true,
        permissionState: 'granted',
        pushStatus: status,
        isPushAuthenticated: true,
      });

      expect(html).toContain(
        'Notifications couldn&#x27;t connect right now. Check your connection and try turning them off and on again.'
      );
      expect(html).not.toContain('VAPID');
      expect(html).not.toContain('Web Push');
    }

    const unsupportedHtml = renderSection({
      notificationsEnabled: true,
      permissionState: 'granted',
      pushStatus: 'unsupported',
      isPushAuthenticated: true,
    });
    expect(unsupportedHtml).toContain(
      'Notifications aren&#x27;t supported in this browser.'
    );
    expect(unsupportedHtml).not.toContain('Check your connection');
  });
});

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  AVATAR_ICON_OPTIONS,
  ProfileAvatar,
  resolveAvatarIconId,
} from '../src/components/ui/ProfileAvatar';

describe('ProfileAvatar icon registry and rendering', () => {
  it('exposes exactly 10 selectable Lucide icon options with valid IDs', () => {
    expect(AVATAR_ICON_OPTIONS).toHaveLength(10);
    const ids = new Set(AVATAR_ICON_OPTIONS.map((o) => o.id));
    expect(ids.size).toBe(10);
    for (const opt of AVATAR_ICON_OPTIONS) {
      expect(opt.id.startsWith('icon:')).toBe(true);
      expect(opt.id.length).toBeLessThanOrEqual(32);
    }
  });

  it('resolves icon IDs and legacy emojis while ignoring unrecognized strings', () => {
    expect(resolveAvatarIconId('icon:coffee')).toBe('icon:coffee');
    expect(resolveAvatarIconId('icon:star')).toBe('icon:star');
    expect(resolveAvatarIconId('☕')).toBe('icon:coffee');
    expect(resolveAvatarIconId('🚀')).toBe('icon:rocket');
    expect(resolveAvatarIconId('  🎯  ')).toBe('icon:target');
    expect(resolveAvatarIconId('🦄')).toBeNull();
    expect(resolveAvatarIconId('')).toBeNull();
    expect(resolveAvatarIconId(undefined)).toBeNull();
  });

  it('renders the Google account photo img with no-referrer when enabled and no icon is selected', () => {
    const html = renderToStaticMarkup(
      React.createElement(ProfileAvatar, {
        avatarEmoji: '',
        avatarUrl: 'https://lh3.googleusercontent.com/a/example-photo',
        showGooglePhoto: true,
        alt: 'Alex',
        iconClassName: 'w-5 h-5',
        imgClassName: 'w-10 h-10 rounded-full object-cover',
      })
    );
    expect(html).toContain('<img');
    expect(html).toContain('src="https://lh3.googleusercontent.com/a/example-photo"');
    expect(html).toContain('referrerPolicy="no-referrer"');
  });

  it('renders a Lucide SVG instead of Google photo or raw emoji when an icon or legacy emoji is set', () => {
    const iconHtml = renderToStaticMarkup(
      React.createElement(ProfileAvatar, {
        avatarEmoji: '☕',
        avatarUrl: 'https://lh3.googleusercontent.com/a/example-photo',
        showGooglePhoto: true,
        alt: 'Alex',
        iconClassName: 'w-5 h-5',
        imgClassName: 'w-10 h-10 rounded-full object-cover',
      })
    );
    expect(iconHtml).toContain('<svg');
    expect(iconHtml).not.toContain('☕');
    expect(iconHtml).not.toContain('<img');
  });

  it('falls back to default User SVG for unrecognized legacy emojis when no Google photo is shown', () => {
    const html = renderToStaticMarkup(
      React.createElement(ProfileAvatar, {
        avatarEmoji: '🦄',
        avatarUrl: undefined,
        showGooglePhoto: false,
        alt: 'Alex',
        iconClassName: 'w-5 h-5',
        imgClassName: 'w-10 h-10 rounded-full object-cover',
      })
    );
    expect(html).toContain('<svg');
    expect(html).not.toContain('🦄');
  });

  it('rejects non-https avatarUrl values', () => {
    for (const badUrl of ['http://example.com/a.png', 'javascript:alert(1)']) {
      const html = renderToStaticMarkup(
        React.createElement(ProfileAvatar, {
          avatarEmoji: '',
          avatarUrl: badUrl,
          showGooglePhoto: true,
          alt: 'Alex',
          iconClassName: 'w-5 h-5',
          imgClassName: 'w-10 h-10 rounded-full object-cover',
        })
      );
      expect(html).not.toContain('<img');
      expect(html).toContain('<svg');
    }
  });
});

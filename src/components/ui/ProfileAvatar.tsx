import React, { useState } from 'react';
import {
  BookOpen,
  Brain,
  Code2,
  Coffee,
  Flame,
  Rocket,
  Sprout,
  Star,
  Target,
  User,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface AvatarIconOption {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const AVATAR_ICON_OPTIONS: readonly AvatarIconOption[] = [
  { id: 'icon:coffee', label: 'Coffee', Icon: Coffee },
  { id: 'icon:flame', label: 'Flame', Icon: Flame },
  { id: 'icon:zap', label: 'Energy', Icon: Zap },
  { id: 'icon:rocket', label: 'Rocket', Icon: Rocket },
  { id: 'icon:brain', label: 'Mind', Icon: Brain },
  { id: 'icon:target', label: 'Target', Icon: Target },
  { id: 'icon:book', label: 'Study', Icon: BookOpen },
  { id: 'icon:code', label: 'Code', Icon: Code2 },
  { id: 'icon:sprout', label: 'Growth', Icon: Sprout },
  { id: 'icon:star', label: 'Star', Icon: Star },
] as const;

const AVATAR_ICON_BY_ID = new Map<string, LucideIcon>(
  AVATAR_ICON_OPTIONS.map((option) => [option.id, option.Icon])
);

const LEGACY_EMOJI_TO_ICON_ID: Record<string, string> = {
  '☕': 'icon:coffee',
  '🔥': 'icon:flame',
  '⚡': 'icon:zap',
  '🚀': 'icon:rocket',
  '🧠': 'icon:brain',
  '🎯': 'icon:target',
  '📚': 'icon:book',
  '💻': 'icon:code',
  '🌱': 'icon:sprout',
  '⭐': 'icon:star',
};

/**
 * Resolves a stored avatarEmoji value (either `icon:<name>` or a known legacy emoji)
 * to one of the 10 supported icon IDs. Returns null for empty or unrecognized values
 * so raw emojis are never rendered in the UI.
 */
export function resolveAvatarIconId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (AVATAR_ICON_BY_ID.has(trimmed)) {
    return trimmed;
  }
  return LEGACY_EMOJI_TO_ICON_ID[trimmed] ?? null;
}

interface ProfileAvatarProps {
  avatarEmoji?: string | null;
  avatarUrl?: string | null;
  showGooglePhoto?: boolean;
  alt: string;
  iconClassName: string;
  imgClassName: string;
  fallbackClassName?: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  avatarEmoji,
  avatarUrl,
  showGooglePhoto = false,
  alt,
  iconClassName,
  imgClassName,
  fallbackClassName,
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const resolvedIconId = resolveAvatarIconId(avatarEmoji);

  if (resolvedIconId) {
    const Icon = AVATAR_ICON_BY_ID.get(resolvedIconId)!;
    return <Icon className={iconClassName} aria-hidden="true" />;
  }

  const safeUrl =
    showGooglePhoto && typeof avatarUrl === 'string' && avatarUrl.startsWith('https://')
      ? avatarUrl
      : null;

  if (safeUrl && failedUrl !== safeUrl) {
    return (
      <img
        src={safeUrl}
        alt={alt}
        className={imgClassName}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(safeUrl)}
      />
    );
  }

  return <User className={fallbackClassName ?? iconClassName} aria-hidden="true" />;
};

import React, { useState } from 'react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { AVATAR_ICON_OPTIONS, ProfileAvatar, resolveAvatarIconId } from '../ui/ProfileAvatar';
import { User, Edit2, Sparkles, Target } from 'lucide-react';
import { UserProfile } from '../../types/user';
import { CompletedSession } from '../../types/session';
import { Tag } from '../../types/tag';
import { formatDurationHoursMins } from '../../utils/formatters';
import { toDateKey } from '../../utils/dates';
import { useTodayKey } from '../../hooks/useTodayKey';
import { getEffectiveSessionDate } from '../../utils/stats/focusStats';

interface ProfileSummaryCardProps {
  profile: UserProfile;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  sessions: CompletedSession[];
  tags: Tag[];
  isAuthenticated: boolean;
  hasCachedCloudProfile?: boolean;
  isHydrating?: boolean;
  isProfileSkeleton?: boolean;
  isTagsSkeleton?: boolean;
  isSessionsLoading?: boolean;
  isOfflineUnavailable?: boolean;
  userEmail?: string;
  onEditGoal: () => void;
}

export const ProfileSummaryCard: React.FC<ProfileSummaryCardProps> = ({
  profile,
  updateProfile,
  sessions,
  tags,
  isAuthenticated,
  hasCachedCloudProfile = false,
  isHydrating = false,
  isProfileSkeleton = false,
  isTagsSkeleton = false,
  isSessionsLoading = false,
  isOfflineUnavailable = false,
  userEmail,
  onEditGoal,
}) => {
  const displayName = profile.displayName || 'Focus Practitioner';
  const dailyGoalMinutes = profile.dailyGoalMinutes || 120;
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editName, setEditName] = useState(displayName);
  const [editAvatarIcon, setEditAvatarIcon] = useState(() =>
    resolveAvatarIconId(profile.avatarEmoji) ?? ''
  );
  const todayStr = useTodayKey();

  const [initialEditValues, setInitialEditValues] = useState<{
    displayName: string;
    avatarEmoji: string;
  }>({
    displayName,
    avatarEmoji: resolveAvatarIconId(profile.avatarEmoji) ?? '',
  });

  const canShowGooglePhoto = isAuthenticated || hasCachedCloudProfile;
  const hasGooglePhoto =
    canShowGooglePhoto &&
    typeof profile.avatarUrl === 'string' &&
    profile.avatarUrl.startsWith('https://');

  const openEditModal = () => {
    if (isHydrating) return;
    const initialName = profile.displayName || 'Focus Practitioner';
    const initialIcon = resolveAvatarIconId(profile.avatarEmoji) ?? '';
    setInitialEditValues({
      displayName: initialName,
      avatarEmoji: initialIcon,
    });
    setEditName(initialName);
    setEditAvatarIcon(initialIcon);
    setSaveError(null);
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isHydrating) return;
    const safeDisplayName = editName.trim().slice(0, 50) || 'Focus Practitioner';
    const safeIcon = editAvatarIcon.trim().slice(0, 32);

    const patch: Partial<UserProfile> = {};
    if (safeDisplayName !== initialEditValues.displayName) {
      patch.displayName = safeDisplayName;
    }
    if (safeIcon !== initialEditValues.avatarEmoji) {
      patch.avatarEmoji = safeIcon;
    }

    setSaveError(null);
    if (Object.keys(patch).length > 0) {
      setIsSaving(true);
      try {
        await updateProfile(patch);
      } catch (err) {
        console.warn('[ProfileSummaryCard] Failed to save profile:', err);
        setSaveError('Failed to save profile changes. Please try again.');
        return;
      } finally {
        setIsSaving(false);
      }
    }
    setIsEditingProfile(false);
  };

  const workSessions = sessions.filter((s) => s.sessionType === 'WORK');

  // Total Session Time in seconds (Work sessions only)
  const totalSessionSeconds = workSessions.reduce(
    (acc, curr) => acc + Math.max(0, curr.durationSeconds),
    0
  );

  // Today's Session Time in minutes (local calendar date, matching Statistics exact-midnight attribution)
  const todaySessionSeconds = workSessions
    .filter((s) => {
      const effectiveDate = getEffectiveSessionDate(s.completedAt, s.durationSeconds);
      return effectiveDate ? toDateKey(effectiveDate) === todayStr : false;
    })
    .reduce((acc, curr) => acc + Math.max(0, curr.durationSeconds), 0);
  const todaySessionMinutes = Math.floor(todaySessionSeconds / 60);
  const goalProgressPercent = Math.min(
    100,
    Math.floor((todaySessionSeconds / (dailyGoalMinutes * 60)) * 100)
  );
  const activeTagsCount = tags.filter((t) => !t.isArchived).length;

  return (
    <>
      <Card variant="filled" className="p-6 bg-md-surface-container-low border border-md-outline-variant/20 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
          {/* Clickable Avatar Icon with compact Edit pen badge */}
          <button
            type="button"
            onClick={openEditModal}
            disabled={isHydrating}
            title="Edit Profile"
            aria-label="Edit Profile"
            className="relative group rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-md-primary focus-visible:ring-offset-2 transition-transform active:scale-95 disabled:opacity-50 disabled:pointer-events-none shrink-0"
          >
            <div className="w-20 h-20 rounded-3xl bg-md-primary/10 border-2 border-md-primary/30 group-hover:border-md-primary/60 flex items-center justify-center shadow-xs select-none overflow-hidden transition-colors">
              {isProfileSkeleton ? (
                isOfflineUnavailable ? (
                  <User className="w-10 h-10 text-md-outline" aria-hidden="true" />
                ) : (
                  <div
                    className="w-full h-full bg-md-surface-container-highest animate-pulse"
                    aria-hidden="true"
                  />
                )
              ) : (
                <ProfileAvatar
                  avatarEmoji={profile.avatarEmoji}
                  avatarUrl={profile.avatarUrl}
                  showGooglePhoto={canShowGooglePhoto}
                  alt={displayName}
                  iconClassName="w-10 h-10 text-md-primary"
                  imgClassName="w-full h-full object-cover"
                />
              )}
            </div>
            <span
              aria-hidden="true"
              className="w-7 h-7 flex items-center justify-center rounded-full bg-md-primary text-md-on-primary ring-2 ring-md-surface-container-low shadow-xs absolute -bottom-1 -right-1 group-hover:bg-md-primary-hover transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </button>

          <div className="flex-1 w-full">
            <div className="flex flex-col items-center sm:items-start">
              {isProfileSkeleton ? (
                isOfflineUnavailable ? (
                  <>
                    <h3 className="text-xl font-bold text-md-on-surface" aria-label="Profile name unavailable offline">
                      —
                    </h3>
                    <span className="text-xs text-md-on-surface-variant mt-0.5">
                      Offline — reconnect to load profile
                    </span>
                  </>
                ) : (
                  <>
                    <div
                      className="h-6 w-40 rounded-full bg-md-surface-container-highest animate-pulse"
                      aria-label="Loading profile name"
                    />
                    <div
                      className="h-4 w-32 rounded-full bg-md-surface-container-highest animate-pulse mt-1.5"
                      aria-hidden="true"
                    />
                  </>
                )
              ) : (
                <>
                  <h3 className="text-xl font-bold text-md-on-surface">
                    {displayName}
                  </h3>
                  {canShowGooglePhoto && userEmail ? (
                    <span className="text-xs text-md-on-surface-variant font-mono mt-0.5">
                      {userEmail}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-md-primary mt-0.5">
                      <Sparkles className="w-3 h-3" /> Guest Account
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Daily Goal Progress Bar */}
            <div className="mt-4 p-3.5 rounded-2xl bg-md-surface-container/70 border border-md-outline-variant/15">
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="flex items-center gap-1.5 text-md-on-surface">
                  <Target className="w-4 h-4 text-md-primary" />
                  Today's Goal
                </span>
                <div className="flex items-center gap-2">
                  {isSessionsLoading || isProfileSkeleton ? (
                    isOfflineUnavailable ? (
                      <span
                        className="text-md-on-surface-variant font-mono"
                        aria-label="Goal progress unavailable offline"
                      >
                        —
                      </span>
                    ) : (
                      <span
                        className="inline-block h-4 w-24 rounded-full bg-md-surface-container-highest animate-pulse"
                        aria-label="Syncing goal progress"
                      />
                    )
                  ) : (
                    <span className="text-md-on-surface-variant font-mono">
                      {todaySessionMinutes}m / {dailyGoalMinutes}m
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onEditGoal}
                    className="min-h-[44px] px-2.5 py-1 text-xs font-bold text-md-primary hover:underline ml-1 rounded-lg bg-md-primary/10 flex items-center"
                  >
                    Edit Goal
                  </button>
                </div>
              </div>

              <div className="w-full h-2.5 rounded-full bg-md-surface-variant overflow-hidden">
                {isSessionsLoading || isProfileSkeleton ? (
                  isOfflineUnavailable ? (
                    <div className="h-full w-0 rounded-full bg-md-surface-container-highest" />
                  ) : (
                    <div className="h-full w-1/3 rounded-full bg-md-surface-container-highest animate-pulse" />
                  )
                ) : (
                  <div
                    className="h-full rounded-full bg-md-primary transition-all duration-500 ease-out"
                    style={{ width: `${goalProgressPercent}%` }}
                  />
                )}
              </div>

              {!isSessionsLoading && !isProfileSkeleton && goalProgressPercent >= 100 && (
                <div className="mt-2 text-xs font-bold text-emerald-600">
                  Daily target completed! Great work today.
                </div>
              )}
            </div>

            {/* Lifetime Summary */}
            <div className="grid grid-cols-3 gap-2 text-center mt-3 pt-2 border-t border-md-outline-variant/15 text-xs text-md-on-surface-variant">
              <div>
                <span className="block font-bold text-sm text-md-on-surface">
                  {isSessionsLoading ? (
                    isOfflineUnavailable ? (
                      <span aria-label="Session time unavailable offline">—</span>
                    ) : (
                      <span
                        className="inline-block h-4 w-12 rounded-full bg-md-surface-container-highest animate-pulse align-middle"
                        aria-label="Syncing session time"
                      />
                    )
                  ) : (
                    formatDurationHoursMins(totalSessionSeconds)
                  )}
                </span>
                Total Session Time
              </div>
              <div>
                <span className="block font-bold text-sm text-md-on-surface">
                  {isSessionsLoading ? (
                    isOfflineUnavailable ? (
                      <span aria-label="Sessions unavailable offline">—</span>
                    ) : (
                      <span
                        className="inline-block h-4 w-10 rounded-full bg-md-surface-container-highest animate-pulse align-middle"
                        aria-label="Syncing sessions completed"
                      />
                    )
                  ) : (
                    workSessions.length
                  )}
                </span>
                Sessions Completed
              </div>
              <div>
                <span className="block font-bold text-sm text-md-on-surface">
                  {isTagsSkeleton ? (
                    isOfflineUnavailable ? (
                      <span aria-label="Tags count unavailable offline">—</span>
                    ) : (
                      <span
                        className="inline-block h-4 w-10 rounded-full bg-md-surface-container-highest animate-pulse align-middle"
                        aria-label="Syncing tags count"
                      />
                    )
                  ) : (
                    activeTagsCount
                  )}
                </span>
                Tags Created
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Edit Profile Modal */}
      <Modal
        isOpen={isEditingProfile}
        onClose={() => {
          if (!isSaving) setIsEditingProfile(false);
        }}
        dismissible={!isSaving}
        title="Edit Profile"
      >
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-5">
          {saveError && (
            <div className="px-3 py-2 rounded-xl bg-md-error/10 border border-md-error/25 text-xs font-medium text-md-error">
              {saveError}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-md-on-surface-variant">
              Display Name
            </label>
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Your name or handle"
              maxLength={50}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-md-on-surface-variant">
              Avatar
            </label>

            {/* Google Photo / Default Icon Tile */}
            <button
              type="button"
              onClick={() => setEditAvatarIcon('')}
              aria-pressed={editAvatarIcon === ''}
              className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all text-left ${
                editAvatarIcon === ''
                  ? 'border-md-primary bg-md-primary/10 text-md-primary shadow-xs'
                  : 'border-md-outline-variant/30 hover:bg-md-surface-container text-md-on-surface'
              }`}
            >
              <span className="w-10 h-10 rounded-full bg-md-surface-container flex items-center justify-center overflow-hidden shrink-0">
                <ProfileAvatar
                  avatarEmoji=""
                  avatarUrl={profile.avatarUrl}
                  showGooglePhoto={canShowGooglePhoto}
                  alt={displayName}
                  iconClassName="w-5 h-5 text-md-primary"
                  imgClassName="w-10 h-10 rounded-full object-cover"
                />
              </span>
              <span className="text-xs font-semibold">
                {hasGooglePhoto ? 'Google Photo' : 'Default Icon'}
              </span>
            </button>

            {/* 10 Lucide Icon Options (5x2 grid) */}
            <div className="grid grid-cols-5 gap-2">
              {AVATAR_ICON_OPTIONS.map(({ id, label, Icon }) => {
                const isSelected = editAvatarIcon === id;
                return (
                  <button
                    type="button"
                    key={id}
                    onClick={() => setEditAvatarIcon(id)}
                    aria-label={label}
                    aria-pressed={isSelected}
                    title={label}
                    className={`min-h-[48px] p-2.5 rounded-2xl border transition-all flex items-center justify-center ${
                      isSelected
                        ? 'border-md-primary bg-md-primary/10 text-md-primary shadow-xs scale-105'
                        : 'border-md-outline-variant/30 text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                    }`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-md-outline-variant/20">
            <Button
              type="button"
              variant="text"
              size="sm"
              disabled={isSaving}
              onClick={() => setIsEditingProfile(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="filled" size="sm" disabled={isSaving || isHydrating}>
              {isSaving ? 'Saving...' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};

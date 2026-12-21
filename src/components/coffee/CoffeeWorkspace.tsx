import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Coffee, Plus, Minus } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuthProfile } from '../../context/AuthProfileContext';
import { CoffeeTagSelector } from './CoffeeTagSelector';
import {
  COFFEE_DONUT_CENTER,
  COFFEE_DONUT_CIRCUMFERENCE,
  COFFEE_DONUT_RADIUS,
  COFFEE_DONUT_STROKE_WIDTH,
  COFFEE_DONUT_VIEWBOX_SIZE,
  DEFAULT_COFFEE_COLOR,
  computeCoffeeDonutSegments,
  findCoffeeDonutSegmentAtPoint,
} from './coffeeDonut';
import { toDateKey } from '../../utils/dates';
import { getAlphaColor, sanitizeHexColor } from '../../utils/colors';
import { useTodayKey } from '../../hooks/useTodayKey';

export type CoffeeShortcutAction = 'add' | 'remove' | null;

export interface CoffeeShortcutKeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target: EventTarget | null;
}

export function resolveCoffeeShortcutAction(
  e: CoffeeShortcutKeyEventLike,
  hasOpenOverlay: boolean
): CoffeeShortcutAction {
  if (e.metaKey || e.ctrlKey || e.altKey) {
    return null;
  }

  const target = e.target as Partial<HTMLElement> | null;
  const tagName = typeof target?.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (
    target &&
    (['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName) || Boolean(target.isContentEditable))
  ) {
    return null;
  }

  if (hasOpenOverlay) {
    return null;
  }

  if (e.key === '+' || e.key === '=') {
    return 'add';
  }
  if (e.key === '-') {
    return 'remove';
  }

  return null;
}

const DONUT_SEGMENT_TRANSITION =
  'stroke-dasharray 380ms cubic-bezier(0.22, 1, 0.36, 1), stroke-dashoffset 380ms cubic-bezier(0.22, 1, 0.36, 1), stroke-width 180ms ease, opacity 220ms ease';

export const CoffeeWorkspace: React.FC = () => {
  const { todayCoffeeCups, addCoffeeCup, removeCoffeeCup, activeTags, tags, activeTagId } = useData();
  const {
    isAuthenticated,
    isExpectingCloudSession,
    isCloudUserHydrating,
    isCloudWriteBlocked,
    cloudSnapshot,
    convexSync,
  } = useAuthProfile();
  // Active tag used for logging new cups (+ button, track tint, top selector).
  // Kept intact during soft-deselect so users can always tap + right away.
  const [selectedTagId, setSelectedTagId] = useState<string | null>(activeTagId);
  // Visual highlight state on the donut & chips:
  // undefined = soft-deselected (all cups equally bright); null = "No Tag"; string = specific tag.
  const [focusedDonutTagId, setFocusedDonutTagId] = useState<string | null | undefined>(undefined);
  const [hoveredTagId, setHoveredTagId] = useState<string | null | undefined>(undefined);
  const [enteringIds, setEnteringIds] = useState<Set<string>>(() => new Set());
  const seenSegmentIdsRef = useRef<Set<string> | null>(null);
  const enterRafRef = useRef<number | null>(null);
  const enterRafInnerRef = useRef<number | null>(null);
  const donutContainerRef = useRef<HTMLDivElement>(null);
  const chipsContainerRef = useRef<HTMLDivElement>(null);

  const hasCloudCoffeeForToday =
    Array.isArray(convexSync.convexCoffee) ||
    Array.isArray(convexSync.convexCoffeeToday);
  const isCoffeeCountLoading =
    isCloudUserHydrating ||
    (isExpectingCloudSession &&
      isAuthenticated &&
      !hasCloudCoffeeForToday &&
      convexSync.isConvexConnected);
  const isCoffeeActionsDisabled = isCloudWriteBlocked || isCoffeeCountLoading;
  const isCoffeeTagSkeleton = isCloudUserHydrating && !cloudSnapshot?.tags;

  // Mimic the timer's tag selector: coffee tag observes the timer tag, but not vice versa
  useEffect(() => {
    setSelectedTagId(activeTagId);
  }, [activeTagId]);

  // If the currently selected coffee tag is archived or deleted, fallback to the timer's active tag
  useEffect(() => {
    if (selectedTagId && !activeTags.some((t) => t.id === selectedTagId)) {
      setSelectedTagId(activeTagId);
    }
  }, [activeTags, selectedTagId, activeTagId]);

  // Soft-deselect donut highlight when clicking/tapping anywhere outside the donut or chips,
  // while leaving selectedTagId intact so adding a new cup continues using it.
  useEffect(() => {
    const handlePointerDownOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      const inDonut = Boolean(donutContainerRef.current && target && donutContainerRef.current.contains(target));
      const inChips = Boolean(chipsContainerRef.current && target && chipsContainerRef.current.contains(target));
      if (!inDonut && !inChips) {
        setFocusedDonutTagId(undefined);
        setHoveredTagId(undefined);
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, []);

  const todayKey = useTodayKey();

  // Filter cups for today and sort chronologically ascending
  const cupsForDate = useMemo(() => {
    return todayCoffeeCups
      .filter((c) => c.date === todayKey)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [todayCoffeeCups, todayKey]);

  const totalCount = cupsForDate.length;

  const currentTag = activeTags.find((t) => t.id === selectedTagId);
  const safeTagColor = sanitizeHexColor(
    currentTag ? currentTag.color : DEFAULT_COFFEE_COLOR,
    DEFAULT_COFFEE_COLOR
  );
  const currentTagName = currentTag ? currentTag.name : 'No Tag';

  const donutSegments = useMemo(
    () => computeCoffeeDonutSegments(cupsForDate, tags),
    [cupsForDate, tags]
  );

  // Smoothly animate newly added tag slices in (skipping initial mount)
  useEffect(() => {
    if (isCoffeeCountLoading) return;

    const currentIds = new Set(donutSegments.map((s) => s.id));
    if (seenSegmentIdsRef.current === null) {
      seenSegmentIdsRef.current = currentIds;
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const newlyAdded = donutSegments
      .filter((s) => !seenSegmentIdsRef.current!.has(s.id))
      .map((s) => s.id);
    seenSegmentIdsRef.current = currentIds;

    if (newlyAdded.length === 0 || prefersReducedMotion) {
      return;
    }

    setEnteringIds(new Set(newlyAdded));
    if (enterRafRef.current !== null) cancelAnimationFrame(enterRafRef.current);
    if (enterRafInnerRef.current !== null) cancelAnimationFrame(enterRafInnerRef.current);

    enterRafRef.current = requestAnimationFrame(() => {
      enterRafRef.current = null;
      enterRafInnerRef.current = requestAnimationFrame(() => {
        enterRafInnerRef.current = null;
        setEnteringIds(new Set());
      });
    });
  }, [donutSegments, isCoffeeCountLoading]);

  useEffect(() => {
    return () => {
      if (enterRafRef.current !== null) cancelAnimationFrame(enterRafRef.current);
      if (enterRafInnerRef.current !== null) cancelAnimationFrame(enterRafInnerRef.current);
    };
  }, []);

  // Effective highlighted tag: hover takes precedence over explicit click focus.
  // When soft-deselected (undefined), all slices stay equally bright at opacity 1.
  const activeHighlightTagId = hoveredTagId !== undefined ? hoveredTagId : focusedDonutTagId;
  const activeSegments = useMemo(
    () =>
      activeHighlightTagId !== undefined
        ? donutSegments.filter((s) => s.tagId === activeHighlightTagId)
        : [],
    [donutSegments, activeHighlightTagId]
  );
  const hasActiveHighlight = activeSegments.length > 0;

  // Compute breakdown of cups by tag for this date
  const tagBreakdown = useMemo(() => {
    const counts = new Map<string | null, number>();
    cupsForDate.forEach((c) => {
      const tid = c.tagId || null;
      counts.set(tid, (counts.get(tid) || 0) + 1);
    });

    const list: { tagId: string | null; name: string; color: string; count: number }[] = [];
    counts.forEach((count, tid) => {
      if (tid === null) {
        list.push({ tagId: null, name: 'No Tag', color: DEFAULT_COFFEE_COLOR, count });
      } else {
        const found = tags.find((t) => t.id === tid);
        list.push({
          tagId: tid,
          name: found ? found.name : 'Unknown Tag',
          color: found ? found.color : '#9E9E9E',
          count,
        });
      }
    });

    return list.sort((a, b) => b.count - a.count);
  }, [cupsForDate, tags]);

  const handleAdd = useCallback(async () => {
    if (isCoffeeActionsDisabled) return;
    try {
      await addCoffeeCup(selectedTagId, toDateKey(new Date()));
    } catch (err) {
      console.warn('Failed to add coffee cup:', err);
    }
  }, [isCoffeeActionsDisabled, addCoffeeCup, selectedTagId]);

  // Find cups logged for today matching the currently selected tag (or untagged if selectedTagId is null)
  const cupsOfSelectedTag = useMemo(() => {
    return cupsForDate.filter((c) => (selectedTagId ? c.tagId === selectedTagId : !c.tagId));
  }, [cupsForDate, selectedTagId]);

  const canRemove = !isCoffeeActionsDisabled && cupsOfSelectedTag.length > 0;

  const handleRemove = useCallback(async () => {
    if (!canRemove) return;

    const targetCup = cupsOfSelectedTag[cupsOfSelectedTag.length - 1];
    if (!targetCup) return;

    try {
      await removeCoffeeCup(todayKey, targetCup.tagId, targetCup.id);
    } catch (err) {
      console.warn('Failed to remove coffee cup:', err);
    }
  }, [canRemove, cupsOfSelectedTag, removeCoffeeCup, todayKey]);

  const handleTopTagSelect = useCallback((tagId: string | null) => {
    setSelectedTagId(tagId);
    setFocusedDonutTagId(undefined);
  }, []);

  const handleSelectAndToggleFocus = useCallback(
    (tagId: string | null) => {
      if (isCoffeeActionsDisabled) return;
      if (tagId === null || activeTags.some((t) => t.id === tagId)) {
        setSelectedTagId(tagId);
      }
      setFocusedDonutTagId((prev) => (prev === tagId ? undefined : tagId));
    },
    [isCoffeeActionsDisabled, activeTags]
  );

  const resolveSegmentFromPointer = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      return findCoffeeDonutSegmentAtPoint({
        dx,
        dy,
        radiusPx: rect.width / 2,
        segments: donutSegments,
      });
    },
    [donutSegments]
  );

  const handleDonutMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (isCoffeeActionsDisabled || donutSegments.length === 0) return;
      const matched = resolveSegmentFromPointer(e);
      const nextHovered = matched ? matched.tagId : undefined;
      if (nextHovered !== hoveredTagId) {
        setHoveredTagId(nextHovered);
      }
    },
    [isCoffeeActionsDisabled, donutSegments.length, resolveSegmentFromPointer, hoveredTagId]
  );

  const handleDonutClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (isCoffeeActionsDisabled || donutSegments.length === 0) return;
      const matched = resolveSegmentFromPointer(e);
      if (!matched) {
        setFocusedDonutTagId(undefined);
        setHoveredTagId(undefined);
        return;
      }
      handleSelectAndToggleFocus(matched.tagId);
    },
    [
      isCoffeeActionsDisabled,
      donutSegments.length,
      resolveSegmentFromPointer,
      handleSelectAndToggleFocus,
    ]
  );

  // Keyboard shortcut listener (+ / = to add cup, - to remove cup)
  useEffect(() => {
    if (isCoffeeActionsDisabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const hasOpenOverlay = Boolean(
        document.querySelector('[role="dialog"], [role="listbox"]')
      );
      const action = resolveCoffeeShortcutAction(e, hasOpenOverlay);
      if (action === 'add') {
        e.preventDefault();
        handleAdd();
      } else if (action === 'remove') {
        e.preventDefault();
        handleRemove();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCoffeeActionsDisabled, handleAdd, handleRemove]);

  return (
    <div className="w-full max-w-xl mx-auto flex flex-col items-center justify-center py-6 px-4">
      {/* 1. Top Tag Selector for Next Cup */}
      <div className="w-full flex flex-col items-center mb-6">
        <CoffeeTagSelector
          selectedTagId={selectedTagId}
          onSelectTagId={handleTopTagSelect}
          isSkeleton={isCoffeeTagSkeleton}
          disabled={isCoffeeActionsDisabled}
        />
      </div>

      {/* 2. Central Coffee Continuous SVG Donut (soft-deselect shows all slices equally bright) */}
      <div className="relative flex flex-col items-center justify-center my-2 select-none">
        <div
          ref={donutContainerRef}
          className="relative w-72 h-72 md:w-80 md:h-80 flex items-center justify-center"
        >
          <svg
            height="100%"
            width="100%"
            viewBox={`0 0 ${COFFEE_DONUT_VIEWBOX_SIZE} ${COFFEE_DONUT_VIEWBOX_SIZE}`}
            onMouseMove={handleDonutMouseMove}
            onMouseLeave={() => setHoveredTagId(undefined)}
            onClick={handleDonutClick}
            className={`drop-shadow-xs overflow-visible ${
              !isCoffeeActionsDisabled && hoveredTagId !== undefined
                ? 'cursor-pointer'
                : 'cursor-default'
            }`}
            aria-label={
              totalCount === 0
                ? 'No coffee cups logged today'
                : `${totalCount} coffee ${totalCount === 1 ? 'cup' : 'cups'} logged today`
            }
          >
            {/* Track Ring tinted to the selected tag color */}
            <circle
              cx={COFFEE_DONUT_CENTER}
              cy={COFFEE_DONUT_CENTER}
              r={COFFEE_DONUT_RADIUS}
              stroke={getAlphaColor(safeTagColor, '22')}
              fill="none"
              strokeWidth={COFFEE_DONUT_STROKE_WIDTH}
              className="transition-colors duration-300"
            />

            {/* Continuous Tag-Grouped Segments */}
            {!isCoffeeCountLoading &&
              donutSegments.map((segment) => {
                const isEntering = enteringIds.has(segment.id);
                const isMatch = segment.tagId === activeHighlightTagId;
                const baseOpacity = hasActiveHighlight ? (isMatch ? 1 : 0.35) : 1;
                const dashLen = isEntering ? 0 : segment.dashLength;
                const dashOff = isEntering ? 0 : segment.dashOffset;

                return (
                  <circle
                    key={segment.id}
                    cx={COFFEE_DONUT_CENTER}
                    cy={COFFEE_DONUT_CENTER}
                    r={COFFEE_DONUT_RADIUS}
                    transform={`rotate(-90 ${COFFEE_DONUT_CENTER} ${COFFEE_DONUT_CENTER})`}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth={COFFEE_DONUT_STROKE_WIDTH}
                    strokeLinecap="butt"
                    strokeDasharray={`${dashLen} ${COFFEE_DONUT_CIRCUMFERENCE}`}
                    strokeDashoffset={dashOff}
                    pointerEvents="none"
                    style={{
                      opacity: isEntering ? 0 : baseOpacity,
                      transition: DONUT_SEGMENT_TRANSITION,
                    }}
                  />
                );
              })}

            {/* Active Highlight Overlay matching TagDistributionDonut */}
            {!isCoffeeCountLoading &&
              activeSegments.map((segment) => {
                const isEntering = enteringIds.has(segment.id);
                const dashLen = isEntering ? 0 : segment.dashLength;
                const dashOff = isEntering ? 0 : segment.dashOffset;

                return (
                  <circle
                    key={`highlight-${segment.id}`}
                    cx={COFFEE_DONUT_CENTER}
                    cy={COFFEE_DONUT_CENTER}
                    r={COFFEE_DONUT_RADIUS}
                    transform={`rotate(-90 ${COFFEE_DONUT_CENTER} ${COFFEE_DONUT_CENTER})`}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth={COFFEE_DONUT_STROKE_WIDTH + 4}
                    strokeLinecap="butt"
                    strokeDasharray={`${dashLen} ${COFFEE_DONUT_CIRCUMFERENCE}`}
                    strokeDashoffset={dashOff}
                    pointerEvents="none"
                    className="drop-shadow-md"
                    style={{
                      opacity: isEntering ? 0 : 1,
                      transition: DONUT_SEGMENT_TRANSITION,
                    }}
                  />
                );
              })}
          </svg>

          {/* Center Content Stack */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
            {/* Coffee Icon tinted to the selected tag color */}
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center mb-1.5 shadow-xs transition-colors duration-300"
              style={{
                backgroundColor: getAlphaColor(safeTagColor, '1F'),
                color: safeTagColor,
              }}
            >
              <Coffee className="w-7 h-7" />
            </div>

            {/* Total Cups Number */}
            {isCoffeeCountLoading ? (
              <div
                className="h-16 md:h-[72px] w-16 my-1 rounded-2xl bg-md-surface-container-highest animate-pulse"
                aria-label="Loading coffee count"
              />
            ) : (
              <div className="text-6xl md:text-7xl font-extrabold text-md-on-surface tracking-tighter tabular-nums font-mono drop-shadow-xs">
                {totalCount}
              </div>
            )}

            <div className="text-xs font-bold text-md-on-surface-variant mt-0.5 uppercase tracking-wider">
              {isCoffeeCountLoading ? 'Syncing...' : totalCount === 1 ? 'Cup Total' : 'Cups Total'}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Controls (Minus and Plus Buttons centered on the midpoint between them) */}
      <div className="flex items-center justify-center gap-6 mt-4 mb-2">
        {/* Left: Minus Button in matching 80px slot so gap midpoint is dead center */}
        <div className="w-20 flex items-center justify-end">
          <button
            onClick={handleRemove}
            disabled={!canRemove}
            title={
              isCoffeeActionsDisabled
                ? 'Syncing cloud data...'
                : !canRemove
                ? selectedTagId
                  ? `No cups logged with tag "${currentTagName}" to remove`
                  : 'No untagged cups to remove'
                : `Remove cup (${currentTagName})`
            }
            className={`flex items-center justify-center w-16 h-16 md:w-14 md:h-14 rounded-full transition-all duration-200 active:scale-95 shadow-xs ${
              !canRemove
                ? 'bg-md-surface-container text-md-outline/40 cursor-not-allowed opacity-50'
                : 'bg-md-surface-container-high hover:bg-md-surface-container-highest text-md-on-surface-variant hover:text-md-on-surface'
            }`}
            aria-label={
              isCoffeeActionsDisabled
                ? 'Syncing cloud data...'
                : !canRemove
                ? 'No cups available to remove for the selected tag'
                : `Remove cup of coffee (${currentTagName})`
            }
          >
            <Minus className="w-7 h-7 md:w-6 md:h-6" />
          </button>
        </div>

        {/* Add Button (Hero FAB showing next cup tag indicator) */}
        <button
          onClick={handleAdd}
          disabled={isCoffeeActionsDisabled}
          className={`flex items-center justify-center w-20 h-20 rounded-full text-white shadow-elevation-2 hover:shadow-elevation-3 transition-all duration-200 active:scale-95 group relative shrink-0 ${
            isCoffeeActionsDisabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''
          }`}
          style={{ backgroundColor: safeTagColor }}
          aria-label={
            isCoffeeActionsDisabled
              ? 'Syncing cloud data...'
              : `Add cup of coffee with tag ${currentTagName}`
          }
          title={isCoffeeActionsDisabled ? 'Syncing cloud data...' : `Add cup (${currentTagName})`}
        >
          <Plus className="w-9 h-9 stroke-[2.5]" />
        </button>
      </div>

      {/* Helper Cue directly below plus/minus buttons */}
      <div className="text-[11px] text-md-outline mb-4 select-none text-center">
        Tap or press <kbd className="font-mono px-1 py-0.5 rounded bg-md-surface-container border border-md-outline-variant/30 text-md-on-surface">+</kbd> to log a cup with{' '}
        {isCoffeeTagSkeleton ? (
          <span
            className="inline-block h-3 w-16 rounded-full bg-md-surface-container-highest animate-pulse align-middle"
            aria-label="Loading tag"
          />
        ) : (
          <span className="font-bold text-md-on-surface">{currentTagName}</span>
        )}
      </div>

      {/* 4. Tag Breakdown Chips for Today (hover/click highlights donut; outside click soft-deselects) */}
      <div ref={chipsContainerRef} className="w-full flex flex-col items-center mb-2">
        {tagBreakdown.length > 0 ? (
          <div
            className="flex flex-wrap items-center justify-center gap-2 max-w-md"
            onMouseLeave={() => setHoveredTagId(undefined)}
          >
            {tagBreakdown.map((item) => {
              const isHighlighted = hasActiveHighlight && activeHighlightTagId === item.tagId;
              const isSelectedForAdd = selectedTagId === item.tagId;
              return (
                <button
                  key={item.tagId ?? 'untagged'}
                  type="button"
                  disabled={isCoffeeActionsDisabled}
                  onMouseEnter={() => {
                    if (!isCoffeeActionsDisabled) setHoveredTagId(item.tagId);
                  }}
                  onClick={() => handleSelectAndToggleFocus(item.tagId)}
                  aria-pressed={focusedDonutTagId === item.tagId}
                  className={`flex items-center gap-2 md:gap-1.5 min-h-[40px] md:min-h-0 px-3.5 py-1.5 md:px-2.5 md:py-1 rounded-full text-xs font-semibold transition-all duration-150 border focus:outline-none focus-visible:ring-2 focus-visible:ring-md-primary disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none ${
                    isHighlighted
                      ? 'border-md-primary bg-md-primary/10 ring-1 ring-md-primary/30 shadow-xs'
                      : hasActiveHighlight
                      ? 'border-md-outline-variant/30 bg-md-surface-container opacity-60 hover:opacity-100 hover:bg-md-surface-container-high'
                      : isSelectedForAdd
                      ? 'border-md-primary/60 bg-md-primary/5 hover:bg-md-surface-container-high'
                      : 'border-md-outline-variant/30 bg-md-surface-container hover:bg-md-surface-container-high'
                  }`}
                  title={`Click to set next cup tag to ${item.name}`}
                >
                  <span
                    className="w-2.5 h-2.5 md:w-2 md:h-2 rounded-full shrink-0 transition-transform duration-150"
                    style={{
                      backgroundColor: sanitizeHexColor(item.color),
                      transform: isHighlighted ? 'scale(1.2)' : 'scale(1)',
                    }}
                  />
                  <span className="text-md-on-surface">{item.name}:</span>
                  <span className="font-bold text-md-on-surface">{item.count}</span>
                </button>
              );
            })}
          </div>
        ) : isCoffeeCountLoading ? null : (
          <span className="text-xs text-md-outline">
            No coffee logged for this day yet.
          </span>
        )}
      </div>
    </div>
  );
};

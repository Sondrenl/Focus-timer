import type { CoffeeCup } from '../../types/coffee';
import type { Tag } from '../../types/tag';
import { sanitizeHexColor } from '../../utils/colors';

export const COFFEE_DONUT_VIEWBOX_SIZE = 280;
export const COFFEE_DONUT_CENTER = 140;
export const COFFEE_DONUT_RADIUS = 122;
export const COFFEE_DONUT_CIRCUMFERENCE = 2 * Math.PI * COFFEE_DONUT_RADIUS;
export const COFFEE_DONUT_STROKE_WIDTH = 11;
export const DEFAULT_COFFEE_COLOR = '#8D6E63';

export interface CoffeeDonutSegment {
  id: string;
  tagId: string | null;
  name: string;
  label: string;
  color: string;
  dashLength: number;
  dashOffset: number;
  startRatio: number;
  endRatio: number;
  isLast: boolean;
  count: number;
}

function resolveTagMeta(
  tagId: string | null | undefined,
  tags: Tag[]
): { tagId: string | null; name: string; color: string } {
  if (!tagId) {
    return {
      tagId: null,
      name: 'No Tag',
      color: DEFAULT_COFFEE_COLOR,
    };
  }
  const found = tags.find((t) => t.id === tagId);
  return {
    tagId,
    name: found ? found.name : 'Unknown Tag',
    color: sanitizeHexColor(found ? found.color : '#9E9E9E', '#9E9E9E'),
  };
}

/**
 * Computes seamless, continuous clockwise SVG `<circle>` dash segments grouped by tag,
 * starting at 12 o'clock and matching TagDistributionDonut.
 * Sorted by count ascending (smallest slice first), breaking ties newest-first
 * so newly logged tags always enter at 12 o'clock going clockwise down the right side.
 */
export function computeCoffeeDonutSegments(
  cups: CoffeeCup[],
  tags: Tag[]
): CoffeeDonutSegment[] {
  const total = cups.length;
  if (total === 0) {
    return [];
  }

  const grouped = new Map<
    string | null,
    { tagId: string | null; name: string; color: string; count: number; firstIndex: number }
  >();
  cups.forEach((cup, idx) => {
    const meta = resolveTagMeta(cup.tagId, tags);
    const existing = grouped.get(meta.tagId);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(meta.tagId, { ...meta, count: 1, firstIndex: idx });
    }
  });

  const entries = [...grouped.values()].sort(
    (a, b) => a.count - b.count || b.firstIndex - a.firstIndex
  );
  let accumulatedRatio = 0;

  return entries.map((entry, idx) => {
    const ratio = entry.count / total;
    const startRatio = accumulatedRatio;
    const isLast = idx === entries.length - 1;
    const endRatio = isLast ? 1 : accumulatedRatio + ratio;
    // Tiny 0.4px overlap prevents subpixel anti-aliasing seams between adjacent slices
    const dashLength =
      ratio * COFFEE_DONUT_CIRCUMFERENCE + (entries.length > 1 ? 0.4 : 0);
    const dashOffset =
      accumulatedRatio === 0 ? 0 : -(accumulatedRatio * COFFEE_DONUT_CIRCUMFERENCE);
    accumulatedRatio += ratio;

    return {
      id: `group-${entry.tagId ?? 'untagged'}`,
      tagId: entry.tagId,
      name: entry.name,
      label: `${entry.name}: ${entry.count} ${entry.count === 1 ? 'cup' : 'cups'}`,
      color: entry.color,
      dashLength,
      dashOffset,
      startRatio,
      endRatio,
      isLast,
      count: entry.count,
    };
  });
}

/**
 * Returns true when slices present in both renders changed their relative order
 * (e.g. one tag overtook another tag's cup count). Used to avoid crossing-slice
 * SVG dash-offset flicker on rank swaps while keeping smooth transitions otherwise.
 */
export function didContinuingSegmentOrderChange(
  prevIds: readonly string[],
  nextIds: readonly string[]
): boolean {
  const nextSet = new Set(nextIds);
  const prevCommon = prevIds.filter((id) => nextSet.has(id));
  if (prevCommon.length <= 1) return false;

  const prevSet = new Set(prevIds);
  const nextCommon = nextIds.filter((id) => prevSet.has(id));
  return prevCommon.some((id, idx) => id !== nextCommon[idx]);
}

/**
 * Polar hit-test helper matching TagDistributionDonut so clicking/hovering anywhere
 * on the donut ring resolves the segment without focusable SVG bounding-box outlines.
 */
export function findCoffeeDonutSegmentAtPoint(params: {
  dx: number;
  dy: number;
  radiusPx: number;
  segments: CoffeeDonutSegment[];
}): CoffeeDonutSegment | null {
  const { dx, dy, radiusPx, segments } = params;
  if (segments.length === 0 || radiusPx <= 0) return null;

  const svgDist = Math.hypot(dx, dy) * (COFFEE_DONUT_CENTER / radiusPx);
  const innerThreshold = COFFEE_DONUT_RADIUS - COFFEE_DONUT_STROKE_WIDTH / 2 - 10;
  const outerThreshold = COFFEE_DONUT_RADIUS + COFFEE_DONUT_STROKE_WIDTH / 2 + 10;

  if (svgDist < innerThreshold || svgDist > outerThreshold) {
    return null;
  }

  let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  const ratio = deg / 360;

  return (
    segments.find((slice) =>
      slice.isLast
        ? ratio >= slice.startRatio && ratio <= 1.001
        : ratio >= slice.startRatio && ratio < slice.endRatio
    ) ?? null
  );
}

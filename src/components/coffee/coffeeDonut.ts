import type { CoffeeCup } from '../../types/coffee';
import type { Tag } from '../../types/tag';
import { sanitizeHexColor } from '../../utils/colors';

export const COFFEE_DONUT_VIEWBOX_SIZE = 280;
export const COFFEE_DONUT_CENTER = 140;
export const COFFEE_DONUT_RADIUS = 122;
export const COFFEE_DONUT_CIRCUMFERENCE = 2 * Math.PI * COFFEE_DONUT_RADIUS;
export const COFFEE_DONUT_STROKE_WIDTH = 11;
export const COFFEE_DONUT_PILL_MAX = 19;
export const DEFAULT_COFFEE_COLOR = '#8D6E63';

export interface CoffeeDonutSegment {
  id: string;
  tagId: string | null;
  label: string;
  color: string;
  dashLength: number;
  dashOffset: number;
  startRatio: number;
  endRatio: number;
  isLast: boolean;
  linecap: 'round' | 'butt';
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
 * Computes clockwise SVG `<circle>` dash segments starting at 12 o'clock:
 * - 0 cups: empty array (track ring only).
 * - 1 cup: single full circle.
 * - 2..19 cups: newest-first rounded pills so newly added cups always appear on the right side.
 * - >= 20 cups: seamless continuous tag-grouped line segments matching TagDistributionDonut.
 */
export function computeCoffeeDonutSegments(
  cups: CoffeeCup[],
  tags: Tag[]
): CoffeeDonutSegment[] {
  const total = cups.length;
  if (total === 0) {
    return [];
  }

  if (total === 1) {
    const meta = resolveTagMeta(cups[0].tagId, tags);
    return [
      {
        id: cups[0].id,
        tagId: meta.tagId,
        label: `Cup #1: ${meta.name}`,
        color: meta.color,
        dashLength: COFFEE_DONUT_CIRCUMFERENCE,
        dashOffset: 0,
        startRatio: 0,
        endRatio: 1,
        isLast: true,
        linecap: 'round',
        count: 1,
      },
    ];
  }

  // Per-cup rounded pills up through 19 cups, ordered newest-first (12 o'clock -> clockwise right side)
  if (total <= COFFEE_DONUT_PILL_MAX) {
    const orderedCups = [...cups].reverse();
    const sliceLength = COFFEE_DONUT_CIRCUMFERENCE / total;
    // Account for highlight strokeWidth (11 + 4 = 15px) rounded caps so pills keep a crisp gap even at 19 cups
    const centerGapPx = Math.min(24, Math.max(19.5, sliceLength * 0.25));

    return orderedCups.map((cup, idx) => {
      const meta = resolveTagMeta(cup.tagId, tags);
      const dashLength = Math.max(4, sliceLength - centerGapPx);
      const dashOffset = -(idx * sliceLength + centerGapPx / 2);
      const startRatio = idx / total;
      const isLast = idx === total - 1;
      return {
        id: cup.id,
        tagId: meta.tagId,
        label: `Cup #${total - idx}: ${meta.name}`,
        color: meta.color,
        dashLength,
        dashOffset,
        startRatio,
        endRatio: isLast ? 1 : (idx + 1) / total,
        isLast,
        linecap: 'round',
        count: 1,
      };
    });
  }

  // Tag-grouped seamless continuous line segments at 20+ cups
  const grouped = new Map<
    string | null,
    { tagId: string | null; name: string; color: string; count: number }
  >();
  for (const cup of cups) {
    const meta = resolveTagMeta(cup.tagId, tags);
    const existing = grouped.get(meta.tagId);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(meta.tagId, { ...meta, count: 1 });
    }
  }

  const entries = [...grouped.values()].sort((a, b) => b.count - a.count);
  let accumulatedRatio = 0;

  return entries.map((entry, idx) => {
    const ratio = entry.count / total;
    const startRatio = accumulatedRatio;
    const isLast = idx === entries.length - 1;
    const endRatio = isLast ? 1 : accumulatedRatio + ratio;
    // Tiny 0.4px overlap prevents subpixel anti-aliasing seams between adjacent slices
    const dashLength =
      ratio * COFFEE_DONUT_CIRCUMFERENCE + (entries.length > 1 ? 0.4 : 0);
    const dashOffset = -(accumulatedRatio * COFFEE_DONUT_CIRCUMFERENCE);
    accumulatedRatio += ratio;

    return {
      id: `group-${entry.tagId ?? 'untagged'}`,
      tagId: entry.tagId,
      label: `${entry.name}: ${entry.count} ${entry.count === 1 ? 'cup' : 'cups'}`,
      color: entry.color,
      dashLength,
      dashOffset,
      startRatio,
      endRatio,
      isLast,
      linecap: 'butt',
      count: entry.count,
    };
  });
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

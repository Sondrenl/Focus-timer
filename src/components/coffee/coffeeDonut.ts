import type { CoffeeCup } from '../../types/coffee';
import type { Tag } from '../../types/tag';
import { sanitizeHexColor } from '../../utils/colors';

export const COFFEE_DONUT_VIEWBOX_SIZE = 280;
export const COFFEE_DONUT_CENTER = 140;
export const COFFEE_DONUT_RADIUS = 122;
export const COFFEE_DONUT_STROKE_WIDTH = 11;
export const COFFEE_DONUT_GROUP_THRESHOLD = 20;
export const COFFEE_DONUT_ROUND_CAP_LIMIT = 16;
export const DEFAULT_COFFEE_COLOR = '#8D6E63';

export interface CoffeeDonutSegment {
  id: string;
  tagId: string | null;
  label: string;
  color: string;
  path: string;
  isFullCircle?: boolean;
  count: number;
}

function polarToCartesian(center: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: center + radius * Math.cos(rad),
    y: center + radius * Math.sin(rad),
  };
}

function describeClockwiseArc(
  center: number,
  radius: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const start = polarToCartesian(center, radius, startAngleDeg);
  const end = polarToCartesian(center, radius, endAngleDeg);
  const sweepDeg = endAngleDeg - startAngleDeg;
  const largeArcFlag = sweepDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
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
 * Computes clockwise SVG donut segments starting at 12 o'clock (-90°).
 * - 0 cups: empty array (track ring only).
 * - 1 cup: single full-circle segment.
 * - 2..20 cups: one segment per logged cup with crisp spacing.
 * - >20 cups: proportional tag-grouped segments so arcs remain legible up to 50/day.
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
        path: '',
        isFullCircle: true,
        count: 1,
      },
    ];
  }

  // Per-cup segments for normal daily counts
  if (total <= COFFEE_DONUT_GROUP_THRESHOLD) {
    const stepDeg = 360 / total;
    const useRoundCaps = total <= COFFEE_DONUT_ROUND_CAP_LIMIT;
    const gapDeg = useRoundCaps
      ? Math.min(10, Math.max(7.5, stepDeg * 0.25))
      : Math.min(4, Math.max(2, 360 / (total * 8)));

    return cups.map((cup, idx) => {
      const meta = resolveTagMeta(cup.tagId, tags);
      const startDeg = -90 + idx * stepDeg + gapDeg / 2;
      const endDeg = Math.max(startDeg + 0.5, -90 + (idx + 1) * stepDeg - gapDeg / 2);
      return {
        id: cup.id,
        tagId: meta.tagId,
        label: `Cup #${idx + 1}: ${meta.name}`,
        color: meta.color,
        path: describeClockwiseArc(
          COFFEE_DONUT_CENTER,
          COFFEE_DONUT_RADIUS,
          startDeg,
          endDeg
        ),
        count: 1,
      };
    });
  }

  // Tag-grouped proportional segments above 20 cups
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
  if (entries.length === 1) {
    const only = entries[0];
    return [
      {
        id: `group-${only.tagId ?? 'untagged'}`,
        tagId: only.tagId,
        label: `${only.name}: ${only.count} cups`,
        color: only.color,
        path: '',
        isFullCircle: true,
        count: only.count,
      },
    ];
  }

  const gapDeg = 2.5;
  let cursorDeg = -90;
  return entries.map((entry) => {
    const sliceDeg = (entry.count / total) * 360;
    const effectiveGap = Math.min(gapDeg, sliceDeg * 0.35);
    const startDeg = cursorDeg + effectiveGap / 2;
    const endDeg = Math.max(startDeg + 0.5, cursorDeg + sliceDeg - effectiveGap / 2);
    cursorDeg += sliceDeg;
    return {
      id: `group-${entry.tagId ?? 'untagged'}`,
      tagId: entry.tagId,
      label: `${entry.name}: ${entry.count} ${entry.count === 1 ? 'cup' : 'cups'}`,
      color: entry.color,
      path: describeClockwiseArc(
        COFFEE_DONUT_CENTER,
        COFFEE_DONUT_RADIUS,
        startDeg,
        endDeg
      ),
      count: entry.count,
    };
  });
}

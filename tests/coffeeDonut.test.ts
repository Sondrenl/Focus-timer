import { describe, it, expect } from 'vitest';
import {
  COFFEE_DONUT_CIRCUMFERENCE,
  COFFEE_DONUT_PILL_MAX,
  DEFAULT_COFFEE_COLOR,
  computeCoffeeDonutSegments,
  findCoffeeDonutSegmentAtPoint,
} from '../src/components/coffee/coffeeDonut';
import type { CoffeeCup } from '../src/types/coffee';
import type { Tag } from '../src/types/tag';

const TAGS: Tag[] = [
  {
    id: 'tag-work',
    name: 'Deep Work',
    color: '#6750A4',
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tag-read',
    name: 'Reading',
    color: '#00897B',
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

function makeCups(count: number, tagPattern: Array<string | null>): CoffeeCup[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `cup-${i + 1}`,
    date: '2026-12-21',
    tagId: tagPattern[i % tagPattern.length],
    createdAt: new Date(Date.parse('2026-12-21T08:00:00.000Z') + i * 60_000).toISOString(),
  }));
}

describe('computeCoffeeDonutSegments', () => {
  it('returns an empty list when no cups are logged', () => {
    expect(computeCoffeeDonutSegments([], TAGS)).toEqual([]);
  });

  it('returns a single full-circle round segment for 1 cup with its tag color', () => {
    const segments = computeCoffeeDonutSegments(makeCups(1, ['tag-work']), TAGS);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({
      id: 'cup-1',
      tagId: 'tag-work',
      color: '#6750A4',
      label: 'Cup #1: Deep Work',
      dashLength: COFFEE_DONUT_CIRCUMFERENCE,
      dashOffset: 0,
      startRatio: 0,
      endRatio: 1,
      isLast: true,
      linecap: 'round',
      count: 1,
    });
  });

  it('orders pills newest-first so new cups appear on the right side', () => {
    const cups = makeCups(3, ['tag-work', 'tag-read']);
    // cup-1 (work), cup-2 (read), cup-3 (work) -> newest is cup-3 at startRatio 0
    const segments = computeCoffeeDonutSegments(cups, TAGS);
    expect(segments.map((s) => s.id)).toEqual(['cup-3', 'cup-2', 'cup-1']);
    expect(segments[0].startRatio).toBe(0);
    expect(segments[0].label).toBe('Cup #3: Deep Work');
    expect(segments[2].isLast).toBe(true);
    expect(segments[2].endRatio).toBe(1);
  });

  it('keeps rounded pills all the way through 19 cups with non-touching highlight gaps', () => {
    for (const count of [2, 16, 17, 18, COFFEE_DONUT_PILL_MAX]) {
      const segments = computeCoffeeDonutSegments(makeCups(count, ['tag-work', 'tag-read']), TAGS);
      expect(segments).toHaveLength(count);
      const sliceLength = COFFEE_DONUT_CIRCUMFERENCE / count;
      for (const seg of segments) {
        expect(seg.linecap).toBe('round');
        expect(seg.dashLength).toBeGreaterThanOrEqual(4);
        // Gap accounts for highlight strokeWidth (15px) rounded caps so segments never overlap
        expect(sliceLength - seg.dashLength).toBeGreaterThanOrEqual(19);
      }
    }
  });

  it('falls back to default coffee color for untagged cups and grey for unknown tags', () => {
    const segments = computeCoffeeDonutSegments(makeCups(2, [null, 'missing-tag']), TAGS);
    // Ordered newest-first: cup-2 (missing-tag) then cup-1 (untagged)
    expect(segments[0].color).toBe('#9E9E9E');
    expect(segments[0].label).toBe('Cup #2: Unknown Tag');
    expect(segments[1].color).toBe(DEFAULT_COFFEE_COLOR);
    expect(segments[1].label).toBe('Cup #1: No Tag');
  });

  it('switches directly to seamless tag-grouped line segments at 20+ cups', () => {
    const cups20 = [
      ...makeCups(12, ['tag-work']),
      ...makeCups(8, ['tag-read']).map((c, i) => ({ ...c, id: `read-${i}` })),
    ];
    const segments = computeCoffeeDonutSegments(cups20, TAGS);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({
      tagId: 'tag-work',
      color: '#6750A4',
      count: 12,
      label: 'Deep Work: 12 cups',
      linecap: 'butt',
      startRatio: 0,
      endRatio: 0.6,
    });
    expect(segments[1]).toMatchObject({
      tagId: 'tag-read',
      color: '#00897B',
      count: 8,
      label: 'Reading: 8 cups',
      linecap: 'butt',
      startRatio: 0.6,
      endRatio: 1,
      isLast: true,
    });
    // Slight 0.4px overlap eliminates subpixel gaps between adjacent slices
    expect(segments[0].dashLength).toBeCloseTo(0.6 * COFFEE_DONUT_CIRCUMFERENCE + 0.4, 2);
  });

  it('sanitizes invalid tag colors and handles singular count label in grouped mode', () => {
    const tagsWithBadColor: Tag[] = [
      {
        id: 'bad-color',
        name: 'Bad',
        color: 'javascript:alert(1)',
        isArchived: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      ...TAGS,
    ];
    const cups = [
      ...makeCups(20, ['tag-work']),
      {
        id: 'single-bad',
        date: '2026-12-21',
        tagId: 'bad-color',
        createdAt: '2026-12-21T12:00:00.000Z',
      },
    ];
    const segments = computeCoffeeDonutSegments(cups, tagsWithBadColor);
    expect(segments).toHaveLength(2);
    expect(segments[1]).toMatchObject({
      tagId: 'bad-color',
      color: '#9E9E9E',
      label: 'Bad: 1 cup',
      count: 1,
      linecap: 'butt',
    });
  });

  it('hit-tests polar coordinates on the ring (right side hits newest cup; hole and outside return null)', () => {
    const segments = computeCoffeeDonutSegments(makeCups(2, ['tag-work', 'tag-read']), TAGS);
    // 2 cups newest-first: right half = cup-2 (tag-read), left half = cup-1 (tag-work)
    const rightHit = findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 140, segments });
    expect(rightHit?.id).toBe('cup-2');
    expect(rightHit?.tagId).toBe('tag-read');

    const leftHit = findCoffeeDonutSegmentAtPoint({ dx: -122, dy: 0, radiusPx: 140, segments });
    expect(leftHit?.id).toBe('cup-1');
    expect(leftHit?.tagId).toBe('tag-work');

    // Inner hole and outside ring return null
    expect(findCoffeeDonutSegmentAtPoint({ dx: 0, dy: 0, radiusPx: 140, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 140, dy: 0, radiusPx: 140, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 0, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 140, segments: [] })).toBeNull();
  });
});

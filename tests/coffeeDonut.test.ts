import { describe, it, expect } from 'vitest';
import {
  COFFEE_DONUT_CIRCUMFERENCE,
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

  it('returns a single continuous full-circle segment for 1 cup with its tag color', () => {
    const segments = computeCoffeeDonutSegments(makeCups(1, ['tag-work']), TAGS);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({
      id: 'group-tag-work',
      tagId: 'tag-work',
      color: '#6750A4',
      label: 'Deep Work: 1 cup',
      dashLength: COFFEE_DONUT_CIRCUMFERENCE,
      dashOffset: 0,
      startRatio: 0,
      endRatio: 1,
      isLast: true,
      count: 1,
    });
  });

  it('renders seamless continuous tag-grouped slices with newest-tag tie-breaking on the right side', () => {
    // 1 Deep Work (index 0) + 1 Reading (index 1, newest) -> tied at 1 each, Reading first (right half)
    const segments = computeCoffeeDonutSegments(makeCups(2, ['tag-work', 'tag-read']), TAGS);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({
      tagId: 'tag-read',
      color: '#00897B',
      count: 1,
      label: 'Reading: 1 cup',
      startRatio: 0,
      endRatio: 0.5,
      isLast: false,
    });
    expect(segments[1]).toMatchObject({
      tagId: 'tag-work',
      color: '#6750A4',
      count: 1,
      label: 'Deep Work: 1 cup',
      startRatio: 0.5,
      endRatio: 1,
      isLast: true,
    });
    // Slight 0.4px overlap eliminates subpixel gaps between adjacent slices
    expect(segments[0].dashLength).toBeCloseTo(0.5 * COFFEE_DONUT_CIRCUMFERENCE + 0.4, 2);
    expect(segments[1].dashLength).toBeCloseTo(0.5 * COFFEE_DONUT_CIRCUMFERENCE + 0.4, 2);
  });

  it('groups cups continuously regardless of count (e.g. 5 or 25 cups)', () => {
    const five = computeCoffeeDonutSegments(makeCups(5, ['tag-work', 'tag-read']), TAGS);
    expect(five).toHaveLength(2);
    // 3 Deep Work, 2 Reading
    expect(five[0]).toMatchObject({ tagId: 'tag-work', count: 3, startRatio: 0, endRatio: 0.6 });
    expect(five[1]).toMatchObject({ tagId: 'tag-read', count: 2, startRatio: 0.6, endRatio: 1 });

    const twentyFive = computeCoffeeDonutSegments(makeCups(25, ['tag-work']), TAGS);
    expect(twentyFive).toHaveLength(1);
    expect(twentyFive[0]).toMatchObject({
      tagId: 'tag-work',
      count: 25,
      dashLength: COFFEE_DONUT_CIRCUMFERENCE,
      label: 'Deep Work: 25 cups',
    });
  });

  it('falls back to default coffee color for untagged cups and sanitizes invalid tag colors', () => {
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
    const segments = computeCoffeeDonutSegments(makeCups(2, [null, 'bad-color']), tagsWithBadColor);
    expect(segments[0]).toMatchObject({
      tagId: 'bad-color',
      color: '#9E9E9E',
      label: 'Bad: 1 cup',
    });
    expect(segments[1]).toMatchObject({
      tagId: null,
      color: DEFAULT_COFFEE_COLOR,
      label: 'No Tag: 1 cup',
    });
  });

  it('hit-tests polar coordinates on the ring (right side hits newest tied tag; hole and outside return null)', () => {
    const segments = computeCoffeeDonutSegments(makeCups(2, ['tag-work', 'tag-read']), TAGS);
    const rightHit = findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 140, segments });
    expect(rightHit?.tagId).toBe('tag-read');

    const leftHit = findCoffeeDonutSegmentAtPoint({ dx: -122, dy: 0, radiusPx: 140, segments });
    expect(leftHit?.tagId).toBe('tag-work');

    expect(findCoffeeDonutSegmentAtPoint({ dx: 0, dy: 0, radiusPx: 140, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 140, dy: 0, radiusPx: 140, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 0, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 140, segments: [] })).toBeNull();
  });
});

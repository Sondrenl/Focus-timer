import { describe, it, expect } from 'vitest';
import {
  COFFEE_DONUT_CIRCUMFERENCE,
  DEFAULT_COFFEE_COLOR,
  computeCoffeeDonutSegments,
  didContinuingSegmentOrderChange,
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
  {
    id: 'tag-write',
    name: 'Writing',
    color: '#E65100',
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

  it('returns a single continuous full-circle segment for 1 cup with its tag color and name', () => {
    const segments = computeCoffeeDonutSegments(makeCups(1, ['tag-work']), TAGS);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({
      id: 'group-tag-work',
      tagId: 'tag-work',
      name: 'Deep Work',
      color: '#6750A4',
      label: 'Deep Work: 1 cup',
      dashLength: COFFEE_DONUT_CIRCUMFERENCE,
      dashOffset: 0,
      startRatio: 0,
      endRatio: 1,
      isLast: true,
      count: 1,
    });
    expect(Object.is(segments[0].dashOffset, 0)).toBe(true);
  });

  it('groups cups by tag and sorts largest count first starting at 12 o’clock clockwise', () => {
    // 2 existing Deep Work cups followed by 1 new Reading cup
    const cups: CoffeeCup[] = [
      { id: 'c1', date: '2026-12-21', tagId: 'tag-work', createdAt: '2026-12-21T08:00:00.000Z' },
      { id: 'c2', date: '2026-12-21', tagId: 'tag-work', createdAt: '2026-12-21T08:01:00.000Z' },
      { id: 'c3', date: '2026-12-21', tagId: 'tag-read', createdAt: '2026-12-21T08:02:00.000Z' },
    ];
    const segments = computeCoffeeDonutSegments(cups, TAGS);
    expect(segments).toHaveLength(2);
    // Deep Work (2 cups) sits first at startRatio 0 going clockwise down the right side
    expect(segments[0]).toMatchObject({
      tagId: 'tag-work',
      name: 'Deep Work',
      color: '#6750A4',
      count: 2,
      label: 'Deep Work: 2 cups',
      startRatio: 0,
      dashOffset: 0,
      isLast: false,
    });
    expect(Object.is(segments[0].dashOffset, 0)).toBe(true);
    expect(segments[0].endRatio).toBeCloseTo(2 / 3, 5);
    expect(segments[1]).toMatchObject({
      tagId: 'tag-read',
      name: 'Reading',
      color: '#00897B',
      count: 1,
      label: 'Reading: 1 cup',
      isLast: true,
    });
    expect(segments[1].startRatio).toBeCloseTo(2 / 3, 5);
    expect(segments[1].endRatio).toBe(1);
    // Slight 0.4px overlap eliminates subpixel gaps between adjacent slices
    expect(segments[0].dashLength).toBeCloseTo((2 / 3) * COFFEE_DONUT_CIRCUMFERENCE + 0.4, 2);
    expect(segments[1].dashLength).toBeCloseTo((1 / 3) * COFFEE_DONUT_CIRCUMFERENCE + 0.4, 2);
  });

  it('preserves first-seen order on ties and swaps only when a tag overtakes another', () => {
    // Deep Work (2) vs Reading (1) -> [tag-work, tag-read]
    const workAhead: CoffeeCup[] = [
      { id: 'c1', date: '2026-12-21', tagId: 'tag-work', createdAt: '2026-12-21T08:00:00.000Z' },
      { id: 'c2', date: '2026-12-21', tagId: 'tag-work', createdAt: '2026-12-21T08:01:00.000Z' },
      { id: 'c3', date: '2026-12-21', tagId: 'tag-read', createdAt: '2026-12-21T08:02:00.000Z' },
    ];
    expect(computeCoffeeDonutSegments(workAhead, TAGS).map((s) => s.tagId)).toEqual([
      'tag-work',
      'tag-read',
    ]);

    // Tie: Deep Work (2) vs Reading (2) -> preserves first-seen [tag-work, tag-read]
    const tied: CoffeeCup[] = [
      ...workAhead,
      { id: 'c4', date: '2026-12-21', tagId: 'tag-read', createdAt: '2026-12-21T08:03:00.000Z' },
    ];
    expect(computeCoffeeDonutSegments(tied, TAGS).map((s) => s.tagId)).toEqual([
      'tag-work',
      'tag-read',
    ]);

    // Overtake: Reading (3) > Deep Work (2) -> swaps to [tag-read, tag-work]
    const readAhead: CoffeeCup[] = [
      ...tied,
      { id: 'c5', date: '2026-12-21', tagId: 'tag-read', createdAt: '2026-12-21T08:04:00.000Z' },
    ];
    expect(computeCoffeeDonutSegments(readAhead, TAGS).map((s) => s.tagId)).toEqual([
      'tag-read',
      'tag-work',
    ]);

    // New single-cup tag appends after larger tags
    const withWrite: CoffeeCup[] = [
      ...readAhead,
      { id: 'c6', date: '2026-12-21', tagId: 'tag-write', createdAt: '2026-12-21T08:05:00.000Z' },
    ];
    expect(computeCoffeeDonutSegments(withWrite, TAGS).map((s) => s.tagId)).toEqual([
      'tag-read',
      'tag-work',
      'tag-write',
    ]);
  });

  it('groups cups continuously regardless of count (e.g. 5 or 25 cups)', () => {
    const five = computeCoffeeDonutSegments(makeCups(5, ['tag-work', 'tag-read']), TAGS);
    expect(five).toHaveLength(2);
    // Deep Work has 3 cups vs Reading's 2 cups, so Deep Work sits first at startRatio 0
    expect(five[0]).toMatchObject({
      tagId: 'tag-work',
      name: 'Deep Work',
      count: 3,
      startRatio: 0,
      endRatio: 0.6,
    });
    expect(five[1]).toMatchObject({
      tagId: 'tag-read',
      name: 'Reading',
      count: 2,
      startRatio: 0.6,
      endRatio: 1,
    });

    const twentyFive = computeCoffeeDonutSegments(makeCups(25, ['tag-work']), TAGS);
    expect(twentyFive).toHaveLength(1);
    expect(twentyFive[0]).toMatchObject({
      tagId: 'tag-work',
      name: 'Deep Work',
      count: 25,
      dashLength: COFFEE_DONUT_CIRCUMFERENCE,
      label: 'Deep Work: 25 cups',
    });
  });

  it('falls back to default coffee color for untagged cups and sanitizes invalid/unknown tags', () => {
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
    const segments = computeCoffeeDonutSegments(
      makeCups(3, [null, 'bad-color', 'missing-tag']),
      tagsWithBadColor
    );
    // Tied at 1 cup each -> preserves first-seen order [null, 'bad-color', 'missing-tag']
    expect(segments[0]).toMatchObject({
      tagId: null,
      name: 'No Tag',
      color: DEFAULT_COFFEE_COLOR,
      label: 'No Tag: 1 cup',
    });
    expect(segments[1]).toMatchObject({
      tagId: 'bad-color',
      name: 'Bad',
      color: '#9E9E9E',
      label: 'Bad: 1 cup',
    });
    expect(segments[2]).toMatchObject({
      tagId: 'missing-tag',
      name: 'Unknown Tag',
      color: '#9E9E9E',
      label: 'Unknown Tag: 1 cup',
    });
  });

  it('hit-tests polar coordinates on the ring matching sorted slices (hole and outside return null)', () => {
    const cups: CoffeeCup[] = [
      { id: 'c1', date: '2026-12-21', tagId: 'tag-work', createdAt: '2026-12-21T08:00:00.000Z' },
      { id: 'c2', date: '2026-12-21', tagId: 'tag-work', createdAt: '2026-12-21T08:01:00.000Z' },
      { id: 'c3', date: '2026-12-21', tagId: 'tag-read', createdAt: '2026-12-21T08:02:00.000Z' },
    ];
    const segments = computeCoffeeDonutSegments(cups, TAGS);

    // Deep Work spans [0, 2/3) (12 o'clock clockwise to 8 o'clock) -> right side hits Deep Work
    const rightHit = findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 140, segments });
    expect(rightHit?.tagId).toBe('tag-work');

    // Reading spans [2/3, 1] (8 o'clock clockwise to 12 o'clock) -> top-left hits Reading
    const topLeftHit = findCoffeeDonutSegmentAtPoint({
      dx: -86,
      dy: -86,
      radiusPx: 140,
      segments,
    });
    expect(topLeftHit?.tagId).toBe('tag-read');

    expect(findCoffeeDonutSegmentAtPoint({ dx: 0, dy: 0, radiusPx: 140, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 140, dy: 0, radiusPx: 140, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 0, segments })).toBeNull();
    expect(findCoffeeDonutSegmentAtPoint({ dx: 122, dy: 0, radiusPx: 140, segments: [] })).toBeNull();
  });
});

describe('didContinuingSegmentOrderChange', () => {
  it('returns false when order is unchanged or only adds/removes slices', () => {
    expect(didContinuingSegmentOrderChange([], [])).toBe(false);
    expect(didContinuingSegmentOrderChange(['a'], ['a', 'b'])).toBe(false);
    expect(didContinuingSegmentOrderChange(['a', 'b'], ['a', 'b'])).toBe(false);
    expect(didContinuingSegmentOrderChange(['a', 'b'], ['a', 'b', 'c'])).toBe(false);
    expect(didContinuingSegmentOrderChange(['a', 'b', 'c'], ['a', 'c'])).toBe(false);
    expect(didContinuingSegmentOrderChange(['a', 'b'], ['c', 'a'])).toBe(false);
    expect(didContinuingSegmentOrderChange(['a'], ['b'])).toBe(false);
  });

  it('returns true when two continuing slices swap relative order', () => {
    expect(didContinuingSegmentOrderChange(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(didContinuingSegmentOrderChange(['a', 'b', 'c'], ['b', 'a', 'c'])).toBe(true);
    expect(didContinuingSegmentOrderChange(['a', 'b', 'c'], ['c', 'a', 'd'])).toBe(true);
  });
});

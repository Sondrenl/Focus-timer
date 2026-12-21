import { describe, it, expect } from 'vitest';
import {
  COFFEE_DONUT_GROUP_THRESHOLD,
  DEFAULT_COFFEE_COLOR,
  computeCoffeeDonutSegments,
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

  it('returns a single full-circle segment for 1 cup with its tag color', () => {
    const segments = computeCoffeeDonutSegments(makeCups(1, ['tag-work']), TAGS);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({
      tagId: 'tag-work',
      color: '#6750A4',
      label: 'Cup #1: Deep Work',
      isFullCircle: true,
      count: 1,
    });
  });

  it('falls back to default coffee color for untagged cups and grey for unknown tags', () => {
    const segments = computeCoffeeDonutSegments(makeCups(2, [null, 'missing-tag']), TAGS);
    expect(segments).toHaveLength(2);
    expect(segments[0].color).toBe(DEFAULT_COFFEE_COLOR);
    expect(segments[0].label).toBe('Cup #1: No Tag');
    expect(segments[1].color).toBe('#9E9E9E');
    expect(segments[1].label).toBe('Cup #2: Unknown Tag');
  });

  it('creates one arc path per cup up through the grouping threshold (20)', () => {
    const five = computeCoffeeDonutSegments(makeCups(5, ['tag-work', 'tag-read']), TAGS);
    expect(five).toHaveLength(5);
    for (const seg of five) {
      expect(seg.isFullCircle).toBeFalsy();
      expect(seg.path).toMatch(/^M .+ A 122 122 0 [01] 1 .+$/);
      expect(seg.count).toBe(1);
    }

    const twenty = computeCoffeeDonutSegments(
      makeCups(COFFEE_DONUT_GROUP_THRESHOLD, ['tag-work', 'tag-read']),
      TAGS
    );
    expect(twenty).toHaveLength(COFFEE_DONUT_GROUP_THRESHOLD);
    expect(twenty.every((s) => s.path.startsWith('M '))).toBe(true);
  });

  it('switches to proportional tag-grouped arcs above 20 cups', () => {
    const cups = [
      ...makeCups(18, ['tag-work']),
      ...makeCups(12, ['tag-read']).map((c, i) => ({ ...c, id: `read-${i}` })),
    ];
    const segments = computeCoffeeDonutSegments(cups, TAGS);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({
      tagId: 'tag-work',
      color: '#6750A4',
      count: 18,
      label: 'Deep Work: 18 cups',
    });
    expect(segments[1]).toMatchObject({
      tagId: 'tag-read',
      color: '#00897B',
      count: 12,
      label: 'Reading: 12 cups',
    });
    expect(segments[0].path).toContain('A 122 122 0 1 1');
    expect(segments[1].path).toContain('A 122 122 0 0 1');
  });

  it('renders a single full-circle grouped segment when >20 cups share one tag', () => {
    const segments = computeCoffeeDonutSegments(makeCups(25, ['tag-work']), TAGS);
    expect(segments).toHaveLength(1);
    expect(segments[0].isFullCircle).toBe(true);
    expect(segments[0].count).toBe(25);
    expect(segments[0].color).toBe('#6750A4');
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
    });
  });
});

import { describe, expect, it } from 'vitest';
import {
  buildAreaPath,
  buildMonotoneSplinePath,
  computeNiceMax,
  formatAxisCount,
  pickNearestIndex,
} from './chartGeometry';

describe('chartGeometry', () => {
  it('computes clean upper axis bounds', () => {
    expect(computeNiceMax(0)).toBe(4);
    expect(computeNiceMax(-5)).toBe(4);
    expect(computeNiceMax(1)).toBe(1);
    expect(computeNiceMax(7)).toBe(8);
    expect(computeNiceMax(13)).toBe(20);
    expect(computeNiceMax(120)).toBe(200);
    expect(computeNiceMax(1350)).toBe(2000);
    expect(computeNiceMax(10000)).toBe(10000);
  });

  it('formats compact axis labels', () => {
    expect(formatAxisCount(0)).toBe('0');
    expect(formatAxisCount(999)).toBe('999');
    expect(formatAxisCount(1000)).toBe('1k');
    expect(formatAxisCount(1250)).toBe('1.3k');
    expect(formatAxisCount(1_000_000)).toBe('1M');
    expect(formatAxisCount(2_500_000)).toBe('2.5M');
  });

  it('builds monotone spline without overshooting extrema', () => {
    expect(buildMonotoneSplinePath([])).toBe('');
    expect(buildMonotoneSplinePath([{ x: 10, y: 20 }])).toBe('M 10,20');
    expect(
      buildMonotoneSplinePath([
        { x: 10, y: 20 },
        { x: 50, y: 80 },
      ]),
    ).toBe('M 10,20 L 50,80');

    const spike = [
      { x: 0, y: 100 },
      { x: 50, y: 100 },
      { x: 100, y: 10 },
      { x: 150, y: 100 },
      { x: 200, y: 100 },
    ];
    const path = buildMonotoneSplinePath(spike);
    expect(path.startsWith('M 0,100 C ')).toBe(true);

    const coords = Array.from(path.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g));
    expect(coords.length).toBeGreaterThan(spike.length);
    for (const match of coords) {
      const y = Number(match[2]);
      expect(y).toBeGreaterThanOrEqual(10);
      expect(y).toBeLessThanOrEqual(100);
    }
  });

  it('builds closed area paths for single-point and multi-point data', () => {
    expect(buildAreaPath([], 100)).toBe('');
    expect(buildAreaPath([{ x: 50, y: 40 }], 100)).toBe('');
    expect(buildAreaPath([{ x: 50, y: 40 }], 100, [10, 90])).toBe(
      'M 10,40 L 90,40 L 90,100 L 10,100 Z',
    );

    const multi = buildAreaPath(
      [
        { x: 0, y: 80 },
        { x: 40, y: 20 },
        { x: 80, y: 60 },
      ],
      100,
    );
    expect(multi.endsWith('L 80,100 L 0,100 Z')).toBe(true);
  });

  it('picks nearest data index with boundary clamping', () => {
    expect(pickNearestIndex(50, 1, 10, 100)).toBe(0);
    expect(pickNearestIndex(-20, 5, 10, 100)).toBe(0);
    expect(pickNearestIndex(200, 5, 10, 100)).toBe(4);
    expect(pickNearestIndex(60, 5, 10, 100)).toBe(2);
    expect(pickNearestIndex(85, 5, 10, 100)).toBe(3);
  });
});

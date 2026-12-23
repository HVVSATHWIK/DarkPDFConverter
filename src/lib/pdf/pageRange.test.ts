/// <reference types="vitest/globals" />
import { parsePageRange } from './pageRange';
import { readOps } from './content';

describe('parsePageRange', () => {
  it('reads single pages and ranges, in order and without repeats', () => {
    expect(parsePageRange('8, 1, 3-5, 4').pages).toEqual([1, 3, 4, 5, 8]);
    expect(parsePageRange(' 2 – 3 ').pages).toEqual([2, 3]);
  });
  it('explains what is wrong', () => {
    expect(parsePageRange('').error).toBe('Enter at least one page.');
    expect(parsePageRange('5-3').error).toContain('Try 3-5');
    expect(parsePageRange('1, x').error).toContain('"x"');
    expect(parsePageRange('0').error).toContain('start at 1');
    expect(parsePageRange('9', 6).error).toBe('This PDF has 6 pages, so there is no page 9.');
  });
});

describe('readOps', () => {
  it('is not fooled by brackets in text or by raw image data', () => {
    const src = 'q (a \\) rg (b) Q) Tj /GS gs [(x) -20 (y)] TJ BI /W 1 /H 1 ID q Q rg\x00 EI 1 0 0 rg Q';
    expect(readOps(src).map((o) => o.name)).toEqual(['q', 'Tj', 'gs', 'TJ', 'BI', 'rg', 'Q']);
  });
});

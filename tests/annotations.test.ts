import { describe, it, expect } from 'vitest';
import { checkMark, handLoop } from '../src/lib/annotations.js';

describe('checkMark', () => {
  it('基準位置・拡大率1のパスを返す', () => {
    expect(checkMark(0, 0, 1)).toBe('M-15 -1 Q-9 5 -4 15 Q6 -8 25 -27');
  });
});

describe('handLoop', () => {
  it('M で始まり L を含むパスを返す（乱数のため完全一致はしない）', () => {
    const path = handLoop(10, 10, 5, 5);
    expect(path.startsWith('M')).toBe(true);
    expect(path).toContain(' L');
  });
});

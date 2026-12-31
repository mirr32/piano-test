import { describe, it, expect } from 'vitest';
import { bestScoreKey, parseBestScore } from '../src/lib/storage.js';

describe('bestScoreKey', () => {
  it('調号なしはモード名だけ', () => {
    expect(bestScoreKey('treble', { sharpOn: false, flatOn: false })).toBe('onpu-best-treble');
  });

  it('sharp フラグで -sharp', () => {
    expect(bestScoreKey('mix', { sharpOn: true, flatOn: false })).toBe('onpu-best-mix-sharp');
  });

  it('flat フラグで -flat', () => {
    expect(bestScoreKey('bass', { sharpOn: false, flatOn: true })).toBe('onpu-best-bass-flat');
  });

  it('両方オンなら -sharp-flat', () => {
    expect(bestScoreKey('mix', { sharpOn: true, flatOn: true })).toBe('onpu-best-mix-sharp-flat');
  });
});

describe('parseBestScore', () => {
  it('null は null', () => {
    expect(parseBestScore(null)).toBeNull();
  });

  it('数値文字列をパースする', () => {
    expect(parseBestScore('820')).toBe(820);
    expect(parseBestScore('0')).toBe(0);
  });

  it('壊れた保存値は null 扱い', () => {
    expect(parseBestScore('abc')).toBeNull();
    expect(parseBestScore('12abc')).toBeNull();
  });

  it('空文字は現行 Number 仕様どおり 0', () => {
    expect(parseBestScore('')).toBe(0);
  });
});

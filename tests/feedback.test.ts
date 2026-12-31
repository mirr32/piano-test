import { describe, it, expect } from 'vitest';
import { feedbackFor } from '../src/lib/feedback.js';
import type { Question } from '../src/lib/staff2.js';

const question = (noteIndex: number, key: number, accidental: number): Question => ({
  clef: 'treble',
  noteIndex,
  key,
  accidental,
});

describe('feedbackFor', () => {
  it('シ♭問題で白鍵シを選んだときは「おしい」＋♭の補足', () => {
    const result = feedbackFor(question(6, -1, -1), 11);
    expect(result).toEqual({ lead: 'おしい。正しくは', extra: '調号の♭がつく音' });
  });

  it('♭1個の調号で調号が付かないドの隣の黒鍵を選んだときは「調号はつかない音」', () => {
    const result = feedbackFor(question(0, -1, 0), 1);
    expect(result).toEqual({ lead: 'おしい。正しくは', extra: '調号はつかない音' });
  });

  it('高いドと低いドを取り違えたときは「おしい」（両方向）', () => {
    expect(feedbackFor(question(7, 0, 0), 0)).toEqual({ lead: 'おしい。正しくは', extra: '' });
    expect(feedbackFor(question(0, 0, 0), 12)).toEqual({ lead: 'おしい。正しくは', extra: '' });
  });

  it('通常の不正解は「正しくは」だけ', () => {
    expect(feedbackFor(question(0, 0, 0), 2)).toEqual({ lead: '正しくは', extra: '' });
  });

  it('♭付き問題で別の音を選んだときは通常文＋♭の補足', () => {
    const result = feedbackFor(question(6, -1, -1), 0);
    expect(result).toEqual({ lead: '正しくは', extra: '調号の♭がつく音' });
  });
});

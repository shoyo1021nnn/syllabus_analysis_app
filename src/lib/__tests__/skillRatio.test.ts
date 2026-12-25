import { describe, expect, it } from 'vitest';
import { largestSkillDifferences, toSkillRatios } from '@/lib/skillRatio';
import { vec12 } from './helpers';

/** 知識・汎用の値から、画面と同じ並びの24個の構成比を作る */
const ratios = (k: Record<number, number>, g: Record<number, number>) => [
  ...toSkillRatios(vec12(k)),
  ...toSkillRatios(vec12(g)),
];

describe('largestSkillDifferences（レーダー比較の構成比の差）', () => {
  it('知識と汎用を通して、差の大きい順に並べる', () => {
    // 知識：A-1 50% と 20%（差30）、A-2 50% と 80%（差30）／汎用：B-1 100% と 60%（差40）、B-2 0% と 40%（差40）
    const result = largestSkillDifferences(ratios({ 1: 1, 2: 1 }, { 1: 1 }), ratios({ 1: 1, 2: 4 }, { 1: 3, 2: 2 }), 'ja');
    // 同点はスキルの定義順
    expect(result.map((d) => [d.rank, d.code, d.points, d.higher])).toEqual([
      [1, 'B-1', 40, 'primary'],
      [2, 'B-2', 40, 'compare'],
      [3, 'A-1', 30, 'primary'],
      [4, 'A-2', 30, 'compare'],
    ]);
    expect(result[0]).toMatchObject({ primary: 100, compare: 60 });
  });

  it('差は、表示する小数第2位までの値どうしの引き算と一致する', () => {
    // A-1：1/3 = 33.33%、1/7 = 14.29% → 19.04（丸める前の差は 19.0476… で 19.05 になる）
    const result = largestSkillDifferences(ratios({ 1: 1, 2: 2 }, {}), ratios({ 1: 1, 3: 6 }, {}), 'ja');
    expect(result.map((d) => d.code)).toEqual(['A-3', 'A-2', 'A-1']);
    expect(result[2]).toMatchObject({ code: 'A-1', primary: 33.33, compare: 14.29, points: 19.04 });
  });

  it('件数を絞り、差がない項目は含めない', () => {
    const a = ratios({ 1: 1, 2: 1, 3: 1, 4: 1 }, { 1: 1 });
    const b = ratios({ 5: 1, 6: 1, 7: 1, 8: 1 }, { 1: 1 });
    expect(largestSkillDifferences(a, b, 'ja')).toHaveLength(5);
    expect(largestSkillDifferences(a, a, 'ja')).toEqual([]);
  });

  it('スキル名は表示言語にする', () => {
    const [ja] = largestSkillDifferences(ratios({ 8: 1 }, {}), ratios({ 7: 1 }, {}), 'ja');
    const [en] = largestSkillDifferences(ratios({ 8: 1 }, {}), ratios({ 7: 1 }, {}), 'en');
    expect([ja.code, ja.name]).toEqual(['A-7', '情報通信技術(ICT)']);
    expect([en.code, en.name]).toEqual(['A-7', 'ICT']);
  });
});

import { describe, expect, it } from 'vitest';
import { calculateSkillComplementation, type ComplementationApproach } from '@/lib/vectorUtils';
import { BALANCE_MAX, BALANCE_MEAN, BASE, expectClose, FULL, THIN, UNIFORM, unit, vec12 } from './helpers';

// 汎用のベクトルは helpers.ts の表を参照（u = 1/12）。基準の A は軸1・2 が半分ずつ。
// BLOCK_78 = [0×6, 6×2, 0×4]：最大値結合 [2×6, 6×2] は合計 24・二乗和 96、平均値結合 [1×6, 3×2] は合計 12・二乗和 24
const BLOCK_78 = vec12({ 7: 4, 8: 4 });
const target = unit('base', BASE, { vector_A: vec12({ 1: 1, 2: 1 }) });

// 同点の規則の違いが見えるように、uniform を full より先に置く（カバー率はどちらも1）
const candidates = [
  unit('uniform', UNIFORM, { vector_A: vec12({ 1: 3, 2: 3 }) }), // A は基準と同じ向き
  unit('full', FULL, { vector_A: vec12({ 1: 5 }) }), // cos([1, 1], [1, 0]) = 1/√2
  unit('block', BLOCK_78, { vector_A: vec12({ 3: 2 }) }), // A は直交
  unit('thin', THIN, { vector_A: vec12({ 1: 1, 3: 1 }) }), // cos([1, 1, 0], [1, 0, 1]) = 1/2
];

const expected = {
  uniform: {
    sim_A: 1,
    sim_B: 12 / Math.sqrt(24 * 12), // [2×6, 0×6] と [1×12]
    gap_score: 6 / Math.sqrt(6 * 12), // 不足 [0×6, 1×6] と [1×12]
    ideal_attainment_max: BALANCE_MAX.UNIFORM,
    ideal_attainment_mean: BALANCE_MEAN.UNIFORM,
    coverage: 1,
  },
  full: {
    sim_A: 1 / Math.SQRT2,
    sim_B: 0,
    gap_score: 1, // 不足と同じ向き
    ideal_attainment_max: 1,
    ideal_attainment_mean: 1,
    coverage: 1,
  },
  block: {
    sim_A: 0,
    sim_B: 0,
    gap_score: 12 / Math.sqrt(6 * 72),
    ideal_attainment_max: 24 / Math.sqrt(12 * 96),
    ideal_attainment_mean: 12 / Math.sqrt(12 * 24),
    coverage: 2 / 6, // 6軸のうち2軸だけ埋まる
  },
  thin: {
    sim_A: 0.5,
    sim_B: 18 / Math.sqrt(24 * 15), // [2×6, 0×6] と [1.5×6, 0.5×6]
    gap_score: 3 / Math.sqrt(6 * 15),
    ideal_attainment_max: BALANCE_MAX.THIN,
    ideal_attainment_mean: BALANCE_MEAN.THIN,
    coverage: 0.5,
  },
};
type Id = keyof typeof expected;
const run = (approach?: ComplementationApproach) => calculateSkillComplementation(target, candidates, { approach });

describe('calculateSkillComplementation', () => {
  it('各指標が手計算の値と一致する', () => {
    const result = run();
    expect(result).toHaveLength(4);
    for (const item of result) {
      const e = expected[item.id as Id];
      expectClose(item.sim_A, e.sim_A);
      expectClose(item.sim_B, e.sim_B);
      expectClose(item.gap_score, e.gap_score);
      expectClose(item.ideal_attainment_max, e.ideal_attainment_max);
      expectClose(item.ideal_attainment_mean, e.ideal_attainment_mean);
      expectClose(item.coverage, e.coverage);
    }
  });

  it('sim_ALL は知識と汎用を別々に正規化した24次元で計算する', () => {
    // 基準 [1/2, 1/2 | 2u×6]：二乗和 1/2 + 24/144 = 2/3。uniform [1/2, 1/2 | u×12]：二乗和 1/2 + 12/144 = 7/12
    // 内積 1/2 + 12/144 = 7/12 → (7/12) / √(2/3 × 7/12) = √(7/8)
    const uniform = run().find((i) => i.id === 'uniform')!;
    expectClose(uniform.sim_ALL, Math.sqrt(7 / 8));
  });

  it.each<[ComplementationApproach, (e: (typeof expected)[Id]) => number, Id[]]>([
    // (1 + 0.949)/2 = 0.974、(0.707 + 1)/2 = 0.854、(0.5 + 0.857)/2 = 0.679、(0 + 0.707)/2 = 0.354
    ['synergy', (e) => (e.sim_A + e.ideal_attainment_max) / 2, ['uniform', 'full', 'thin', 'block']],
    // 1、0.707、0.577、0.316
    ['gap', (e) => e.gap_score, ['full', 'uniform', 'block', 'thin']],
    // 1、0.949、0.857、0.707
    ['ideal_max', (e) => e.ideal_attainment_max, ['full', 'uniform', 'thin', 'block']],
    // 1、0.894、0.8、0.707
    ['ideal_mean', (e) => e.ideal_attainment_mean, ['full', 'uniform', 'thin', 'block']],
    // 1、1（同点は先に見つけた候補が上）、0.293、0.051
    ['dissimilar_b', (e) => 1 - e.sim_B, ['full', 'block', 'uniform', 'thin']],
    // 1、1（同点はバランス度の高い full が上）、0.5、0.333
    ['coverage', (e) => e.coverage, ['full', 'uniform', 'thin', 'block']],
  ])('%s の並べ替えスコアと順位', (approach, score, order) => {
    const result = run(approach);
    expect(result.map((i) => i.id)).toEqual(order);
    expect(result.map((i) => i.rank)).toEqual([1, 2, 3, 4]);
    for (const item of result) expectClose(item.sort_score, score(expected[item.id as Id]));
  });

  it('既定のアプローチは synergy', () => {
    expect(run()).toEqual(run('synergy'));
  });

  it('同点の規則を使うのは coverage だけで、ほかは先に見つけた候補が上になる', () => {
    const tied = [unit('b', THIN), unit('a', THIN)];
    const order = (approach: ComplementationApproach) =>
      calculateSkillComplementation(target, tied, { approach }).map((i) => i.id);
    expect(order('coverage')).toEqual(['a', 'b']);
    for (const approach of ['synergy', 'gap', 'ideal_max', 'ideal_mean', 'dissimilar_b'] as const) {
      expect(order(approach)).toEqual(['b', 'a']);
    }
  });

  it('基準自身を除き、topN で件数を絞る（既定は 20）', () => {
    expect(calculateSkillComplementation(target, [target, ...candidates]).map((i) => i.id)).not.toContain('base');
    expect(calculateSkillComplementation(target, candidates, { topN: 2 }).map((i) => i.id)).toEqual(['uniform', 'full']);
    const many = Array.from({ length: 25 }, (_, i) => unit(`u${i}`, UNIFORM));
    expect(calculateSkillComplementation(target, many)).toHaveLength(20);
  });
});

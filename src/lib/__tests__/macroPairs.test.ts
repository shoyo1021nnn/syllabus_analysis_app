import { describe, expect, it } from 'vitest';
import { calculateMacroPairs } from '@/lib/vectorUtils';
import {
  BALANCE_MAX,
  BALANCE_MEAN,
  BASE,
  BLOCK_79,
  expectClose,
  FULL,
  permutations,
  SAME,
  SPIKE,
  THIN,
  UNIFORM,
  unit,
  vec12,
} from './helpers';

// ベクトルの中身とカバー率・バランス度の手計算は helpers.ts の表を参照
const target = unit('base', BASE);
const candidates = [
  unit('same', SAME),
  unit('spike', SPIKE),
  unit('block', BLOCK_79),
  unit('thin', THIN),
  unit('uniform', UNIFORM),
  unit('full', FULL),
];
const ids = (items: Array<{ id: string }>) => items.map((i) => i.id);

describe('calculateMacroPairs（カバー率）', () => {
  it('カバー率の高い順に並べ、同点はバランス度の高い順にする', () => {
    const result = calculateMacroPairs(target, candidates);
    // full と uniform は 6/6、thin と block は 3/6 で同点。バランス度は full > uniform、thin > block
    expect(ids(result)).toEqual(['full', 'uniform', 'thin', 'block', 'spike', 'same']);
    expect(result.map((i) => i.rank)).toEqual([1, 2, 3, 4, 5, 6]);
    [1, 1, 1 / 2, 1 / 2, 1 / 6, 0].forEach((v, i) => expectClose(result[i].coverage, v));
  });

  it('結合した後に正規化し直さない', () => {
    // UNIFORM との結合後は [2×6, 1×6]。正規化し直すと軸7〜12が 2/3u に下がり、カバー率は 4/6 になってしまう
    expectClose(calculateMacroPairs(target, [unit('uniform', UNIFORM)])[0].coverage, 1);
  });

  it('バランス度も同じなら表示名の文字コード順。候補の順序を入れ替えても結果は同じ', () => {
    const tied = [
      unit('1', THIN, { label: '【九州大学】 甲学科' }),
      unit('2', THIN, { label: '【中部大学】 甲学科' }), // 中(U+4E2D) < 九(U+4E5D)
      unit('3', THIN, { label: '【中部大学】 乙学科' }), // 乙(U+4E59) < 甲(U+7532)
      unit('4', BLOCK_79, { label: '【あ大学】 甲学科' }), // 名前は先だが、バランス度が低いので後
      unit('5', SPIKE, { label: '【あ大学】 乙学科' }),
    ];
    for (const p of permutations(tied)) {
      expect(ids(calculateMacroPairs(target, p))).toEqual(['3', '2', '1', '4', '5']);
    }
  });

  it('平均値結合を渡しても最大値結合で計算する', () => {
    const mean = calculateMacroPairs(target, candidates, { scoreMetric: 'coverage', combineMethod: 'mean' });
    expect(mean).toEqual(calculateMacroPairs(target, candidates, { scoreMetric: 'coverage', combineMethod: 'max' }));
    // uniform のバランス度は、最大値結合 0.9487、平均値結合 0.8944 で区別できる
    expectClose(mean.find((i) => i.id === 'uniform')!.balance, BALANCE_MAX.UNIFORM);
  });

  it('バランス度の値と、基準単独からの差を返す（負になることもある）', () => {
    const result = calculateMacroPairs(target, candidates);
    const spike = result.find((i) => i.id === 'spike')!;
    expectClose(spike.balance, BALANCE_MAX.SPIKE);
    expectClose(spike.baseline_balance, BALANCE_MAX.SAME); // 基準単独 = [2×6, 0×6]
    expectClose(spike.balance_improvement, BALANCE_MAX.SPIKE - BALANCE_MAX.SAME);
    expect(spike.balance_improvement).toBeLessThan(0);
  });

  it('専門の近さは cos(基準のA, 最大値結合後のA) で、順位には使わない', () => {
    const result = calculateMacroPairs(unit('base', BASE, { vector_A: vec12({ 1: 5 }) }), [
      unit('near', SPIKE, { vector_A: vec12({ 1: 2 }) }),
      unit('far', FULL, { vector_A: vec12({ 2: 3 }) }),
    ]);
    expect(ids(result)).toEqual(['far', 'near']);
    expectClose(result[0].sim_a, 1 / Math.SQRT2); // 結合後のA = [1, 1] → 1/√2
    expectClose(result[1].sim_a, 1); // 結合後のA = [1, 0]
  });

  it('基準自身を除く', () => {
    expect(ids(calculateMacroPairs(target, [target, ...candidates]))).not.toContain('base');
    expect(calculateMacroPairs(target, [target])).toEqual([]);
  });

  it('topN で件数を絞る（既定は 20、0 は全件）', () => {
    const many = Array.from({ length: 25 }, (_, i) => unit(`u${i}`, UNIFORM));
    expect(ids(calculateMacroPairs(target, candidates, { topN: 2 }))).toEqual(['full', 'uniform']);
    expect(calculateMacroPairs(target, many)).toHaveLength(20);
    expect(calculateMacroPairs(target, many, { topN: 0 })).toHaveLength(25);
  });
});

describe('calculateMacroPairs（バランス度）', () => {
  it('最大値結合：バランス度の高い順', () => {
    const result = calculateMacroPairs(target, candidates, { scoreMetric: 'balance' });
    // same 0.7071 > spike 0.6621 なので、カバー率のときと下位の順が入れ替わる
    expect(ids(result)).toEqual(['full', 'uniform', 'thin', 'block', 'same', 'spike']);
  });

  it('平均値結合：バランス度は平均値、カバー率は最大値結合で計算する', () => {
    const result = calculateMacroPairs(target, candidates, { scoreMetric: 'balance', combineMethod: 'mean' });
    // block 0.8165 > thin 0.8 なので、最大値結合のときと順が入れ替わる
    expect(ids(result)).toEqual(['full', 'uniform', 'block', 'thin', 'same', 'spike']);
    const uniform = result[1];
    expectClose(uniform.balance, BALANCE_MEAN.UNIFORM);
    expectClose(uniform.coverage, 1); // 平均値結合なら軸7〜12が 0.5u で 3/6 になる
  });

  it('同点は表示名によらず、先に見つけた候補が上になる', () => {
    const b = unit('b', THIN);
    const a = unit('a', THIN);
    expect(ids(calculateMacroPairs(target, [b, a], { scoreMetric: 'balance' }))).toEqual(['b', 'a']);
    expect(ids(calculateMacroPairs(target, [b, a], { scoreMetric: 'coverage' }))).toEqual(['a', 'b']);
  });
});

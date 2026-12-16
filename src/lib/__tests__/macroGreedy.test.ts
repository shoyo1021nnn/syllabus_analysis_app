import { describe, expect, it } from 'vitest';
import { COVERAGE_COMPLETE, MAX_COVERAGE_GREEDY_STEPS, runMacroGreedyTeamBuild } from '@/lib/vectorUtils';
import {
  BALANCE_MAX,
  balanceFrom,
  BASE,
  BLOCK_1012,
  BLOCK_79,
  expectClose,
  FULL,
  halves,
  permutations,
  SAME,
  SPIKE,
  THIN,
  UNIFORM,
  unit,
  vec12,
} from './helpers';

// ベクトルの中身とカバー率・バランス度の手計算は helpers.ts の表を参照
const base = unit('base', BASE);

// 軸1だけの基準は、残り11軸が 1u ずつ不足する。軸jだけの候補は正規化すると値が1なので、
// その軸の不足をちょうど埋める。よって k 人追加したときのカバー率は k/11。
const axisBase = unit('base', vec12({ 1: 4 }));
const axisUnit = (axis: number) => unit(`axis${String(axis).padStart(2, '0')}`, vec12({ [axis]: 3 }));
const axes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => axisUnit(from + i));
const added = (result: { steps: Array<{ addedMember: { id: string } }> }) => result.steps.map((s) => s.addedMember.id);

describe('runMacroGreedyTeamBuild（カバー率）：追加されるメンバー', () => {
  const pool = [
    unit('thin', THIN),
    unit('block79', BLOCK_79, { label: '【A大学】 学科' }),
    unit('block1012', BLOCK_1012, { label: '【B大学】 学科' }),
    unit('spike', SPIKE),
  ];

  it('カバー率が最も高い候補を1つずつ追加する（同点はバランス度、表示名の順）', () => {
    const result = runMacroGreedyTeamBuild(base, pool);
    // 1人目：thin と block 2つが 3/6 で同点 → バランス度が高い thin（0.8575 > 0.8165）
    // 2人目：結合後 [2×6, 4×3, 0.5×3] で、block はどちらも (3 + 1.5)/6 = 0.75 → 表示名が先の block79
    // 3人目：残りの3軸も埋まり 6/6
    expect(added(result)).toEqual(['thin', 'block79', 'block1012']);
    [0.5, 0.75, 1].forEach((v, i) => expectClose(result.steps[i].coverage, v));
    [0.5, 0.25, 0.25].forEach((v, i) => expectClose(result.steps[i].improvement, v));
    expect(result.steps.map((s) => s.step)).toEqual([1, 2, 3]);
    expect(result.teamMembers.map((m) => m.id)).toEqual(['base', 'thin', 'block79', 'block1012']);
    expectClose(result.baselineCoverage, 0);
    expectClose(result.finalCoverage, 1);
    expectClose(result.finalScore, 1);
  });

  it('各段階のバランス度を返す', () => {
    const result = runMacroGreedyTeamBuild(base, pool);
    expectClose(result.baselineBalance, BALANCE_MAX.SAME);
    expectClose(result.steps[0].balance, BALANCE_MAX.THIN);
    // [2×6, 4×3, 0.5×3]：合計 25.5、二乗和 24 + 48 + 0.75
    expectClose(result.steps[1].balance, balanceFrom(25.5, 72.75));
    // [2×6, 4×6]：合計 36、二乗和 24 + 96
    expectClose(result.finalBalance, balanceFrom(36, 120));
  });

  it('候補の順序を入れ替えても結果が同じ', () => {
    const expected = runMacroGreedyTeamBuild(base, pool);
    for (const p of permutations(pool)) {
      expect(runMacroGreedyTeamBuild(base, p)).toEqual(expected);
    }
  });

  it('平均値結合を渡しても最大値結合で計算する', () => {
    const mean = runMacroGreedyTeamBuild(base, pool, { scoreMetric: 'coverage', combineMethod: 'mean' });
    expect(mean.combineMethod).toBe('max');
    expect(mean).toEqual(runMacroGreedyTeamBuild(base, pool, { scoreMetric: 'coverage', combineMethod: 'max' }));
  });

  it('伸びたスキルは、埋めた不足の増分の上位3つ（増えていないスキルは含めない）', () => {
    const result = runMacroGreedyTeamBuild(base, pool);
    // 2人目の block79 は軸7〜9を 0.5u から 1u まで埋める（増分 0.5/12 ずつ）
    expect(result.steps[1].topReinforcedSkills.map((s) => s.code)).toEqual(['B-7', 'B-8', 'B-9']);
    result.steps[1].topReinforcedSkills.forEach((s) => expectClose(s.delta, 0.5 / 12));
    // 軸5だけを埋める候補なら1つだけ
    const one = runMacroGreedyTeamBuild(axisBase, [axisUnit(5)]);
    expect(one.steps[0].topReinforcedSkills.map((s) => s.code)).toEqual(['B-5']);
    expectClose(one.steps[0].topReinforcedSkills[0].delta, 1 / 12);
  });

  it('専門の近さは、チーム全員の最大値結合後のAとのコサイン類似度', () => {
    const result = runMacroGreedyTeamBuild(base, [
      unit('thin', THIN, { vector_A: vec12({ 2: 1 }) }),
      unit('block79', BLOCK_79, { vector_A: vec12({ 3: 1 }) }),
    ]);
    // 基準のAは軸1だけ。1人目で [1, 1] → 1/√2、2人目で [1, 1, 1] → 1/√3
    expectClose(result.steps[0].sim_a, 1 / Math.sqrt(2));
    expectClose(result.steps[1].sim_a, 1 / Math.sqrt(3));
    expectClose(result.finalSimA, 1 / Math.sqrt(3));
  });
});

describe('runMacroGreedyTeamBuild（カバー率）：終了の理由', () => {
  it('complete：カバー率が 0.999 以上（目標より先に判定する）', () => {
    expect(COVERAGE_COMPLETE).toBe(0.999);
    const result = runMacroGreedyTeamBuild(base, [unit('full', FULL), unit('thin', THIN)]);
    expect(result.stopReason).toBe('complete');
    expect(added(result)).toEqual(['full']);
    expect(result.reachedThreshold).toBe(true);
  });

  it('complete：0.999 を境に判定する', () => {
    // 軸7〜11は 1u 以上、軸12だけ x u の候補（合計 12u）→ カバー率 (5 + x)/6
    const almost = (x: number) => unit('almost', vec12({ 7: (12 - x) / 5, 8: (12 - x) / 5, 9: (12 - x) / 5, 10: (12 - x) / 5, 11: (12 - x) / 5, 12: x }));
    const run = (x: number) => runMacroGreedyTeamBuild(base, [almost(x)], { targetThreshold: 1 });
    expectClose(run(0.997).finalCoverage, 5.997 / 6); // 0.9995
    expect(run(0.997).stopReason).toBe('complete');
    expectClose(run(0.988).finalCoverage, 5.988 / 6); // 0.998
    expect(run(0.988).stopReason).toBe('no_candidate');
  });

  it('complete：起点に不足がなければ、誰も追加せずに終わる', () => {
    const result = runMacroGreedyTeamBuild(unit('base', halves(3, 3)), [unit('full', FULL)]);
    expect(result.stopReason).toBe('complete');
    expect(result.steps).toEqual([]);
    expectClose(result.baselineCoverage, 1);
  });

  it('target：目標に到達したら止まる（既定の目標は 90%）', () => {
    // 9人で 9/11 ≒ 0.818、10人で 10/11 ≒ 0.909
    const byDefault = runMacroGreedyTeamBuild(axisBase, axes(2, 12));
    expect(byDefault.stopReason).toBe('target');
    expect(byDefault.steps).toHaveLength(10);
    expect(byDefault.reachedThreshold).toBe(true);
    // 5人で 5/11 ≒ 0.455、6人で 6/11 ≒ 0.545
    const half = runMacroGreedyTeamBuild(axisBase, axes(2, 12), { targetThreshold: 0.5 });
    expect(half.stopReason).toBe('target');
    expectClose(half.finalCoverage, 6 / 11);
  });

  it('fixed：人数指定モードは、起点を含めて指定の人数になったら止まる', () => {
    const result = runMacroGreedyTeamBuild(axisBase, axes(2, 12), { searchMode: 'team_size', targetTeamSize: 4 });
    expect(result.stopReason).toBe('fixed');
    expect(result.teamMembers).toHaveLength(4);
    expectClose(result.finalCoverage, 3 / 11);
    expect(result.reachedThreshold).toBe(false);
  });

  it('fixed：人数指定モードは、目標に到達しても途中で止まらない', () => {
    const result = runMacroGreedyTeamBuild(axisBase, axes(2, 12), {
      searchMode: 'team_size',
      targetTeamSize: 4,
      targetThreshold: 0.1, // 2人目の 2/11 ≒ 0.18 で超える
    });
    expect(result.stopReason).toBe('fixed');
    expect(result.steps).toHaveLength(3);
    expect(result.reachedThreshold).toBe(true);
  });

  it('max_steps：目標モードの追加は 10 まで', () => {
    expect(MAX_COVERAGE_GREEDY_STEPS).toBe(10);
    // 10人で 10/11 ≒ 0.909 < 0.95。11人目の候補は残っている
    const result = runMacroGreedyTeamBuild(axisBase, axes(2, 12).reverse(), { targetThreshold: 0.95 });
    expect(result.stopReason).toBe('max_steps');
    expect(result.steps).toHaveLength(10);
    expectClose(result.finalCoverage, 10 / 11);
    expect(result.reachedThreshold).toBe(false);
    // 全員が同点なので、入力は逆順でも表示名の順に選ばれ、axis12 だけが残る
    expect(added(result)).toEqual(axes(2, 11).map((u) => u.id));
  });

  it('no_improvement：最良の候補でもカバー率が上がらない', () => {
    const result = runMacroGreedyTeamBuild(base, [unit('thin', THIN), unit('thin2', THIN), unit('same', SAME)]);
    expect(result.stopReason).toBe('no_improvement');
    expect(added(result)).toEqual(['thin']);
    expectClose(result.finalCoverage, 0.5);
  });

  it('no_candidate：追加できる候補がない（起点自身は候補に数えない）', () => {
    const result = runMacroGreedyTeamBuild(base, [base, unit('thin', THIN)]);
    expect(result.stopReason).toBe('no_candidate');
    expect(added(result)).toEqual(['thin']);
    expect(runMacroGreedyTeamBuild(base, [base]).stopReason).toBe('no_candidate');
  });
});

describe('runMacroGreedyTeamBuild（バランス度）', () => {
  it('目標モードの追加の上限は 8', () => {
    // 軸1だけの起点に k 軸を足すと、均等な k+1 軸のベクトルになる → cos = √((k+1)/12)
    const result = runMacroGreedyTeamBuild(axisBase, axes(2, 12), { scoreMetric: 'balance', targetThreshold: 0.95 });
    expect(result.stopReason).toBe('max_steps');
    expect(result.steps).toHaveLength(8);
    expectClose(result.finalScore, Math.sqrt(9 / 12));
    expectClose(result.finalBalance, Math.sqrt(9 / 12));
  });

  it('平均値結合を選べるが、カバー率は最大値結合で計算する', () => {
    const result = runMacroGreedyTeamBuild(base, [unit('uniform', UNIFORM)], { scoreMetric: 'balance', combineMethod: 'mean' });
    expect(result.combineMethod).toBe('mean');
    // 平均値結合後 [1.5×6, 0.5×6]：合計 12、二乗和 15
    expectClose(result.steps[0].balance, balanceFrom(12, 15));
    expectClose(result.steps[0].coverage, 1); // 平均値結合なら 3/6
  });

  it('スコアと終了の理由はバランス度で決まる', () => {
    // spike はカバー率を 1/6 上げるが、バランス度は 0.7071 → 0.6621 に下がる
    const byBalance = runMacroGreedyTeamBuild(base, [unit('spike', SPIKE)], { scoreMetric: 'balance' });
    expect(byBalance.stopReason).toBe('no_improvement');
    expect(byBalance.steps).toEqual([]);
    expectClose(byBalance.baselineScore, BALANCE_MAX.SAME);
    expect(added(runMacroGreedyTeamBuild(base, [unit('spike', SPIKE)]))).toEqual(['spike']);
  });
});

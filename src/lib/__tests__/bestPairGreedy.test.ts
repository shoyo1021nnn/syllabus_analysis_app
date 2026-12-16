import { describe, expect, it } from 'vitest';
import { calculateBestPairs, GENERAL_SKILLS, runGreedyTeamBuild } from '@/lib/vectorUtils';
import {
  BALANCE_MAX,
  BALANCE_MEAN,
  BASE,
  BLOCK_79,
  expectClose,
  expectVectorClose,
  FULL,
  halves,
  SAME,
  single,
  SPIKE,
  THIN,
  UNIFORM,
  vec12,
} from './helpers';

// ベクトルの中身とバランス度（理想ベクトルとのコサイン類似度）の手計算は helpers.ts の表を参照
const base = single('base', BASE);
const all = [
  single('spike', SPIKE),
  single('same', SAME),
  single('thin', THIN),
  single('block', BLOCK_79),
  single('uniform', UNIFORM),
  single('full', FULL),
];

describe('calculateBestPairs', () => {
  it('最大値結合（既定）：理想との近さの高い順', () => {
    const result = calculateBestPairs(base, all);
    expect(result.map((i) => i.id)).toEqual(['full', 'uniform', 'thin', 'block', 'same', 'spike']);
    expect(result.map((i) => i.rank)).toEqual([1, 2, 3, 4, 5, 6]);
    const { FULL: f, UNIFORM: u, THIN: t, BLOCK_79: b, SAME: s, SPIKE: p } = BALANCE_MAX;
    [f, u, t, b, s, p].forEach((v, i) => expectClose(result[i].pair_score, v));
  });

  it('平均値結合：平均した後の近さで並べる', () => {
    const result = calculateBestPairs(base, all, { combineMethod: 'mean' });
    // block 0.8165 > thin 0.8 で、最大値結合のときと入れ替わる
    expect(result.map((i) => i.id)).toEqual(['full', 'uniform', 'block', 'thin', 'same', 'spike']);
    const { FULL: f, UNIFORM: u, THIN: t, BLOCK_79: b, SAME: s, SPIKE: p } = BALANCE_MEAN;
    [f, u, b, t, s, p].forEach((v, i) => expectClose(result[i].pair_score, v));
  });

  it('基準単独のスコアと向上度を返す', () => {
    for (const item of calculateBestPairs(base, all)) {
      expectClose(item.baseline_score, BALANCE_MAX.SAME); // 基準は [2×6, 0×6]
      expectClose(item.improvement, item.pair_score - BALANCE_MAX.SAME);
    }
  });

  it('結合後のベクトルは正規化し直して返す', () => {
    // [2×6, 1×6] の合計は 18 → [1/9×6, 1/18×6]
    const [item] = calculateBestPairs(base, [single('uniform', UNIFORM)]);
    expectVectorClose(item.combined_vector, halves(1 / 9, 1 / 18));
    expectVectorClose(item.candidate_vector, halves(1 / 12, 1 / 12));
  });

  it('同点は先に見つけた候補が上、基準自身は除く、topN で絞る', () => {
    const tied = [single('b', THIN), base, single('a', THIN)];
    expect(calculateBestPairs(base, tied).map((i) => i.id)).toEqual(['b', 'a']);
    expect(calculateBestPairs(base, all, { topN: 2 }).map((i) => i.id)).toEqual(['full', 'uniform']);
    const many = Array.from({ length: 25 }, (_, i) => single(`u${i}`, UNIFORM));
    expect(calculateBestPairs(base, many)).toHaveLength(20);
  });
});

describe('runGreedyTeamBuild', () => {
  // 軸1だけの起点に、別の1軸だけの候補を k 個足すと、均等な k+1 軸のベクトルになる → cos = √((k+1)/12)
  const axisBase = single('base', vec12({ 1: 4 }));
  const axes = Array.from({ length: 11 }, (_, i) => single(`axis${i + 2}`, vec12({ [i + 2]: 3 })));
  const added = (result: ReturnType<typeof runGreedyTeamBuild>) => result.steps.map((s) => s.addedMember.id);

  it('理想に最も近づく候補を1つずつ追加する', () => {
    const result = runGreedyTeamBuild(base, all, { searchMode: 'threshold' });
    expect(added(result)).toEqual(['full']);
    expectClose(result.baselineScore, BALANCE_MAX.SAME);
    expectClose(result.finalScore, 1);
    expectClose(result.steps[0].improvement, 1 - BALANCE_MAX.SAME);
    expect(result.teamMembers.map((m) => m.id)).toEqual(['base', 'full']);
  });

  it('平均値結合は、チーム全員の平均で計算する', () => {
    // 軸1〜3 が 1/3 ずつ → cos = √(3/12)。2人ずつ順に平均すると [1/4, 1/4, 1/2] になり値が変わる
    const result = runGreedyTeamBuild(axisBase, axes.slice(0, 2), { combineMethod: 'mean', targetTeamSize: 3 });
    expectVectorClose(result.finalTeamVector, vec12({ 1: 1 / 3, 2: 1 / 3, 3: 1 / 3 }));
    expectClose(result.finalScore, Math.sqrt(3 / 12));
  });

  it('max_steps：目標モードの追加の上限は 8', () => {
    // 候補は 11 あり、足すたびに √(k+1) で上がり続けるが、8 で止まる
    const result = runGreedyTeamBuild(axisBase, axes, { searchMode: 'threshold', targetThreshold: 0.95 });
    expect(result.stopReason).toBe('max_steps');
    expect(result.steps).toHaveLength(8);
    expectClose(result.finalScore, Math.sqrt(9 / 12));
    expect(result.reachedThreshold).toBe(false);
    // 全員が同点なので、先に見つけた候補から順に選ばれる
    expect(added(result)).toEqual(axes.slice(0, 8).map((c) => c.id));
  });

  it('target：目標に到達したら止まる', () => {
    // 2人で √(3/12) = 0.5、3人で √(4/12) ≒ 0.577
    const result = runGreedyTeamBuild(axisBase, axes, { searchMode: 'threshold', targetThreshold: 0.55 });
    expect(result.stopReason).toBe('target');
    expect(result.steps).toHaveLength(3);
    expect(result.reachedThreshold).toBe(true);
  });

  it('target：起点だけで目標に届いていれば、誰も追加しない', () => {
    const result = runGreedyTeamBuild(single('base', UNIFORM), all, { searchMode: 'threshold' });
    expect(result.stopReason).toBe('target');
    expect(result.steps).toEqual([]);
  });

  it('fixed：人数指定モード（既定は起点を含めて4人）', () => {
    const result = runGreedyTeamBuild(axisBase, axes);
    expect(result.stopReason).toBe('fixed');
    expect(result.teamMembers).toHaveLength(4);
    expectClose(result.finalScore, Math.sqrt(4 / 12));
    expect(runGreedyTeamBuild(axisBase, axes, { targetTeamSize: 6 }).teamMembers).toHaveLength(6);
  });

  it('no_improvement：最良の候補でもスコアが上がらない', () => {
    // spike を足すと 0.7071 → 0.6621 に下がる
    const result = runGreedyTeamBuild(base, [single('spike', SPIKE)]);
    expect(result.stopReason).toBe('no_improvement');
    expect(result.steps).toEqual([]);
    expectClose(result.finalScore, BALANCE_MAX.SAME);
  });

  it('no_candidate：追加できる候補がない（起点自身は候補に数えない）', () => {
    const result = runGreedyTeamBuild(axisBase, [axisBase, axes[0]]);
    expect(result.stopReason).toBe('no_candidate');
    expect(added(result)).toEqual(['axis2']);
  });

  it('目標を省略したときの既定値は 0.95', () => {
    // uniform を足したスコアは 0.9487 で、0.95 にわずかに届かない
    const pool = [single('uniform', UNIFORM)];
    expect(runGreedyTeamBuild(base, pool).reachedThreshold).toBe(false);
    expect(runGreedyTeamBuild(base, pool, { targetThreshold: 0.94 }).reachedThreshold).toBe(true);
  });

  it('伸びたスキルは、結合後ベクトルの増分の大きい順に3つ（スキルコードで返す）', () => {
    // [1, 0, …] → 軸5を足して [0.5, …, 0.5]。軸5が +0.5、軸1は −0.5、ほかは 0 で定義順
    const pool = [single('axis5', vec12({ 5: 2 }))];
    const [step] = runGreedyTeamBuild(axisBase, pool, { skillDefinitions: GENERAL_SKILLS }).steps;
    expect(step.topReinforcedSkills.map((s) => s.code)).toEqual(['B-5', 'B-2', 'B-3']);
    expectClose(step.topReinforcedSkills[0].delta, 0.5);
    expectClose(step.topReinforcedSkills[1].delta, 0);
  });
});

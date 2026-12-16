import { describe, expect, it } from 'vitest';
import { calculateCoverage, COVERAGE_TIE_TOLERANCE, coverageTieOrder } from '@/lib/vectorUtils';
import { expectClose, permutations } from './helpers';

describe('calculateCoverage', () => {
  // 不足 gap = max(0, 理想 − 基準) = [0, 0, 0.10, 0.15]、合計 0.25
  const ideal = [0.25, 0.25, 0.25, 0.25];
  const base = [0.5, 0.25, 0.15, 0.1];

  it('手計算の値と一致する', () => {
    // 追加分 = [0, 0, 0.05, 0.05] → (0.05 + 0.05) / 0.25 = 0.4
    expectClose(calculateCoverage(base, [0.5, 0.25, 0.2, 0.15], ideal), 0.4);
  });

  it('理想を超えた分は数えない', () => {
    // 4軸目の追加分 0.90 は不足の 0.15 まで → 0.15 / 0.25 = 0.6（頭打ちがなければ 3.6）
    expectClose(calculateCoverage(base, [0.5, 0.25, 0.15, 1.0], ideal), 0.6);
  });

  it('不足がない軸に足しても数えない', () => {
    expectClose(calculateCoverage(base, [0.9, 0.8, 0.15, 0.1], ideal), 0);
  });

  it('誰も追加していなければ 0', () => {
    expect(calculateCoverage(base, base, ideal)).toBe(0);
  });

  it('基準を下回る相手は何も足さない（負にもならない）', () => {
    // 3軸目は基準より低いので 0、4軸目だけ 0.05 → 0.05 / 0.25 = 0.2
    expectClose(calculateCoverage(base, [0, 0, 0, 0.15], ideal), 0.2);
    expect(calculateCoverage(base, [0, 0, 0, 0], ideal)).toBe(0);
  });

  it('不足をすべて埋めると 1', () => {
    expectClose(calculateCoverage(base, [0.5, 0.25, 0.25, 0.25], ideal), 1);
  });

  it('不足がなければ 1', () => {
    expect(calculateCoverage(ideal, ideal, ideal)).toBe(1);
    expect(calculateCoverage([0.3, 0.3, 0.3, 0.3], [0.3, 0.3, 0.3, 0.3], ideal)).toBe(1);
  });
});

describe('coverageTieOrder', () => {
  it('許容誤差は 1e-12', () => {
    expect(COVERAGE_TIE_TOLERANCE).toBe(1e-12);
  });

  it('差があればスコアの高い順（バランス度と表示名は見ない）', () => {
    expect(coverageTieOrder([0.2, 0.9, 0.5], [1, 0, 0.5], ['a', 'c', 'b'])).toEqual([1, 2, 0]);
  });

  // ちょうど 1e-12 は浮動小数点の引き算でぶれるので、内側 0.5e-12 と外側 2e-12 で確かめる
  it('スコアの差が許容誤差の内なら同点とし、バランス度の高い順', () => {
    expect(coverageTieOrder([0.5, 0.5 + 0.5e-12], [0.9, 0.8], ['b', 'a'])).toEqual([0, 1]);
  });

  it('スコアの差が許容誤差の外なら、スコアの高い順', () => {
    expect(coverageTieOrder([0.5, 0.5 + 2e-12], [0.9, 0.8], ['a', 'b'])).toEqual([1, 0]);
  });

  it('バランス度の差が許容誤差の内なら、表示名の順', () => {
    expect(coverageTieOrder([0.5, 0.5], [0.8, 0.8 + 0.5e-12], ['a', 'b'])).toEqual([0, 1]);
  });

  it('バランス度の差が許容誤差の外なら、バランス度の高い順', () => {
    expect(coverageTieOrder([0.5, 0.5], [0.8, 0.8 + 2e-12], ['a', 'b'])).toEqual([1, 0]);
  });

  it('表示名は文字コード順で比べる（辞書順ではない）', () => {
    // B(U+0042) < a(U+0061) < あ(U+3042) < 中(U+4E2D) < 九(U+4E5D) < Ａ(U+FF21)
    const names = ['Ａ', '九', 'a', '中', 'B', 'あ'];
    const order = coverageTieOrder(names.map(() => 1), names.map(() => 1), names);
    expect(order.map((i) => names[i])).toEqual(['B', 'a', 'あ', '中', '九', 'Ａ']);
  });

  it('許容誤差以下の差が隣り合って連なるときは、まとめて1つの同点の組にする', () => {
    // 隣どうしの差は 0.8e-12 だが、両端の差は 1.6e-12 で許容誤差を超える
    const scores = [0.5 + 1.6e-12, 0.5 + 0.8e-12, 0.5];
    expect(coverageTieOrder(scores, [0.1, 0.2, 0.3], ['a', 'b', 'c'])).toEqual([2, 1, 0]);
    // バランス度の段でも同じ
    expect(coverageTieOrder([1, 1, 1], scores, ['c', 'b', 'a'])).toEqual([2, 1, 0]);
  });

  it('候補の順序を入れ替えても結果が同じ', () => {
    const items = [
      { name: 'top', score: 0.9, balance: 0.1 },
      { name: 'balanced', score: 0.5, balance: 0.9 }, // 以下4つはスコアが同点
      { name: 'x', score: 0.5 + 0.5e-12, balance: 0.7 }, // x と y はバランス度も同点
      { name: 'y', score: 0.5, balance: 0.7 + 0.5e-12 },
      { name: 'uneven', score: 0.5 + 0.5e-12, balance: 0.2 },
      { name: 'last', score: 0.4, balance: 1 },
    ];
    for (const p of permutations(items)) {
      const order = coverageTieOrder(p.map((i) => i.score), p.map((i) => i.balance), p.map((i) => i.name));
      expect(order.map((i) => p[i].name)).toEqual(['top', 'balanced', 'x', 'y', 'uneven', 'last']);
    }
  });

  it('空の配列には空の配列を返す', () => {
    expect(coverageTieOrder([], [], [])).toEqual([]);
  });
});

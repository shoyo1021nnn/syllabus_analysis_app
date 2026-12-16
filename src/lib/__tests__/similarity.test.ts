import { describe, expect, it } from 'vitest';
import {
  calculateSimilarityRanking,
  computeMetric,
  cosineSimilarity,
  dotProduct,
  euclideanDistance,
  tanimotoCoefficient,
} from '@/lib/vectorUtils';
import { expectClose, vec12 } from './helpers';

// a·b = 2 + 2 + 4 = 8、|a| = |b| = √9 = 3
const a = [1, 2, 2];
const b = [2, 1, 2];
const zero = [0, 0, 0];

describe('類似度4種', () => {
  it('コサイン類似度：8 / (3 × 3)', () => {
    expectClose(cosineSimilarity(a, b), 8 / 9);
  });

  it('コサイン類似度：向きが同じなら長さによらず1、直交なら0', () => {
    expectClose(cosineSimilarity(a, a.map((x) => x * 7)), 1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
  });

  it('コサイン類似度：誤差があっても1を超えない', () => {
    for (let n = 1; n <= 50; n++) {
      const v = [0.1 * n, 0.2 * n, 0.3];
      expect(cosineSimilarity(v, v)).toBeLessThanOrEqual(1);
    }
  });

  it('内積：8', () => {
    expect(dotProduct(a, b)).toBe(8);
  });

  it('ユークリッド距離：√(1 + 1 + 0)', () => {
    expectClose(euclideanDistance(a, b), Math.SQRT2);
  });

  it('谷本係数：8 / (9 + 9 − 8)', () => {
    // 分母に eps = 1e-9 が足されるので、差は 1e-10 程度。9桁で比べる
    expect(tanimotoCoefficient(a, b)).toBeCloseTo(0.8, 9);
    expectClose(tanimotoCoefficient(a, b, 0), 0.8);
    expect(tanimotoCoefficient(a, a)).toBeCloseTo(1, 9);
  });

  it('片方が0ベクトル：コサイン・内積・谷本は0、ユークリッドはもう一方の長さ', () => {
    expect(cosineSimilarity(a, zero)).toBe(0);
    expect(cosineSimilarity(zero, a)).toBe(0);
    expect(dotProduct(a, zero)).toBe(0);
    expect(tanimotoCoefficient(a, zero)).toBe(0);
    expectClose(euclideanDistance(a, zero), 3);
  });

  it('両方が0ベクトル：NaN にならず0', () => {
    expect(cosineSimilarity(zero, zero)).toBe(0);
    expect(tanimotoCoefficient(zero, zero)).toBe(0);
    expect(euclideanDistance(zero, zero)).toBe(0);
  });

  it('computeMetric は指標名に応じた関数を呼ぶ（既定はコサイン）', () => {
    expectClose(computeMetric(a, b), 8 / 9);
    expectClose(computeMetric(a, b, 'cosine'), 8 / 9);
    expect(computeMetric(a, b, 'dot')).toBe(8);
    expectClose(computeMetric(a, b, 'euclidean'), Math.SQRT2);
    expect(computeMetric(a, b, 'tanimoto')).toBeCloseTo(0.8, 9);
  });
});

describe('calculateSimilarityRanking', () => {
  // 基準 [3, 4]（長さ 5）に対して：
  //   指標          double [6, 8]        near [4, 3]        axis [0, 1]
  //   コサイン      1                    24/25 = 0.96       4/5 = 0.8
  //   内積          50                   24                 4
  //   ユークリッド  5                    √2 ≒ 1.41          √18 ≒ 4.24
  //   谷本          50/(25+100−50)=2/3   24/26 ≒ 0.92       4/(25+1−4) ≒ 0.18
  const target = [3, 4];
  const item = (id: string, vector: number[]) => ({ id, label: `label-${id}`, university_name: '架空大学', vector });
  const candidates = [item('axis', [0, 1]), item('double', [6, 8]), item('near', [4, 3])];

  it.each([
    ['cosine', ['double', 'near', 'axis'], [1, 0.96, 0.8]],
    ['dot', ['double', 'near', 'axis'], [50, 24, 4]],
    ['euclidean', ['near', 'axis', 'double'], [Math.SQRT2, Math.sqrt(18), 5]],
    ['tanimoto', ['near', 'double', 'axis'], [24 / 26, 2 / 3, 4 / 22]],
  ] as const)('%s の並び順と値（ユークリッドだけ小さい順）', (metric, order, scores) => {
    const result = calculateSimilarityRanking(target, candidates, metric);
    expect(result.map((r) => r.id)).toEqual(order);
    expect(result.map((r) => r.rank)).toEqual([1, 2, 3]);
    result.forEach((r, i) => expect(r.score).toBeCloseTo(scores[i], 9));
  });

  it('既定の指標はコサイン', () => {
    expect(calculateSimilarityRanking(target, candidates)).toEqual(calculateSimilarityRanking(target, candidates, 'cosine'));
  });

  it('excludeSelfId の候補を除き、順位は詰める', () => {
    const result = calculateSimilarityRanking(target, candidates, 'cosine', { excludeSelfId: 'double' });
    expect(result.map((r) => [r.id, r.rank])).toEqual([['near', 1], ['axis', 2]]);
  });

  it('topN は並べ替えた後の上位を返す（省略時は全件）', () => {
    expect(calculateSimilarityRanking(target, candidates, 'euclidean', { topN: 1 }).map((r) => r.id)).toEqual(['near']);
    expect(calculateSimilarityRanking(target, candidates, 'cosine', { topN: 10 })).toHaveLength(3);
    expect(calculateSimilarityRanking(target, candidates)).toHaveLength(3);
  });

  it('24次元は知識と汎用を別々に L1 正規化してから比べる', () => {
    // 基準：知識 軸1、汎用 軸1。候補：知識 軸1（10）、汎用 軸2（1）
    // 群ごとなら [1 | 1] と [1 | 0, 1] → 1/(√2 × √2) = 0.5
    // まとめて正規化すると、知識の大きさに引かれて 10/(√2 × √101) ≒ 0.70 になる
    const [result] = calculateSimilarityRanking(
      [...vec12({ 1: 1 }), ...vec12({ 1: 1 })],
      [item('c', [...vec12({ 1: 10 }), ...vec12({ 2: 1 })])],
      'cosine',
      { normalization: 'l1' }
    );
    expectClose(result.score, 0.5);
  });

  it('入力の候補の配列と値を書き換えない', () => {
    const before = structuredClone(candidates);
    calculateSimilarityRanking(target, candidates, 'cosine', { normalization: 'l1' });
    expect(candidates).toEqual(before);
  });
});

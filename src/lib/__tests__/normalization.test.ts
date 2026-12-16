import { describe, expect, it } from 'vitest';
import {
  applyNormalization,
  createIdealVector,
  normalizeByGroup,
  normalizeL1,
  normalizeL2,
} from '@/lib/vectorUtils';
import { expectClose, expectVectorClose, sum, vec12 } from './helpers';

// 知識は 1 と 3（合計 4）、汎用は 2 と 6（合計 8）。群ごとに割ると、どちらも 0.25 と 0.75 になる。
// 24軸をまとめて割ると（合計 12）1/12, 3/12, 2/12, 6/12 になるので、方式の違いが値に出る。
const K = vec12({ 1: 1, 2: 3 });
const G = vec12({ 1: 2, 12: 6 });

describe('normalizeL1', () => {
  it('合計で割る', () => {
    // 合計 10
    expectVectorClose(normalizeL1([1, 2, 3, 4]), [0.1, 0.2, 0.3, 0.4]);
  });

  it('絶対値の合計で割る', () => {
    // |-1| + 3 = 4
    expectVectorClose(normalizeL1([-1, 3]), [-0.25, 0.75]);
  });

  it('0ベクトルは0のまま返す（NaN にしない）', () => {
    expect(normalizeL1([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe('normalizeL2', () => {
  it('長さで割る', () => {
    // √(3² + 4²) = 5
    expectVectorClose(normalizeL2([3, 4]), [0.6, 0.8]);
  });

  it('0ベクトルは0のまま返す（NaN にしない）', () => {
    expect(normalizeL2([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe('normalizeByGroup', () => {
  it('24次元の L1：知識12軸と汎用12軸を別々に正規化して連結する', () => {
    const result = normalizeByGroup([...K, ...G], 'l1');
    expectVectorClose(result, [...vec12({ 1: 0.25, 2: 0.75 }), ...vec12({ 1: 0.25, 12: 0.75 })]);
    // 仕様：知識・汎用の合計はそれぞれ 1、24軸の合計は 2
    expectClose(sum(result.slice(0, 12)), 1);
    expectClose(sum(result.slice(12)), 1);
    expectClose(sum(result), 2);
  });

  it('24次元の L2：知識12軸と汎用12軸の長さがそれぞれ1になる', () => {
    // 知識の長さ √(3²+4²) = 5、汎用の長さ √(5²+12²) = 13
    const result = normalizeByGroup([...vec12({ 1: 3, 2: 4 }), ...vec12({ 1: 5, 2: 12 })], 'l2');
    expectVectorClose(result, [...vec12({ 1: 0.6, 2: 0.8 }), ...vec12({ 1: 5 / 13, 2: 12 / 13 })]);
  });

  it('12次元はそのまま正規化する', () => {
    expectVectorClose(normalizeByGroup(G, 'l1'), vec12({ 1: 0.25, 12: 0.75 }));
    expectVectorClose(normalizeByGroup(vec12({ 1: 3, 2: 4 }), 'l2'), vec12({ 1: 0.6, 2: 0.8 }));
  });

  it.each(['l1', 'l2'] as const)('%s：合計が0の群は0のまま、もう一方の群だけ正規化する', (type) => {
    const axis = vec12({ 5: 7 });
    expectVectorClose(normalizeByGroup([...vec12(), ...axis], type), [...vec12(), ...vec12({ 5: 1 })]);
    expectVectorClose(normalizeByGroup([...axis, ...vec12()], type), [...vec12({ 5: 1 }), ...vec12()]);
  });
});

describe('applyNormalization', () => {
  it('l1 / l2 は群ごとの正規化を通す', () => {
    expectVectorClose(
      applyNormalization([...K, ...G], 'l1'),
      [...vec12({ 1: 0.25, 2: 0.75 }), ...vec12({ 1: 0.25, 12: 0.75 })]
    );
    expectVectorClose(
      applyNormalization([...vec12({ 1: 3, 2: 4 }), ...vec12({ 1: 5, 2: 12 })], 'l2'),
      [...vec12({ 1: 0.6, 2: 0.8 }), ...vec12({ 1: 5 / 13, 2: 12 / 13 })]
    );
  });

  it('none は値を変えず、別の配列で返す', () => {
    const input = [...K, ...G];
    const result = applyNormalization(input, 'none');
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it.each(['none', 'l1', 'l2'] as const)('%s：元の配列を書き換えない（0ベクトルも別の配列で返す）', (type) => {
    for (const input of [[...K, ...G], [...G], vec12()]) {
      const before = [...input];
      const result = applyNormalization(input, type);
      expect(result).not.toBe(input);
      result[0] = 999;
      expect(input).toEqual(before);
    }
  });
});

describe('createIdealVector', () => {
  it.each([12, 24])('%i次元の理想ベクトルは、L1 正規化すると各軸 1/12', (dim) => {
    // 仕様：全次元 3.0 の一様ベクトルを群ごとに L1 正規化したもの。24次元でも各軸 1/12
    expectVectorClose(createIdealVector(dim, 3.0, 'l1'), new Array(dim).fill(1 / 12));
  });

  it('既定は正規化なしの 3.0', () => {
    expect(createIdealVector(12)).toEqual(new Array(12).fill(3));
  });
});

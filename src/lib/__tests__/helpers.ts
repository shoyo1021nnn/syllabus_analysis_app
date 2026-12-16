import { expect } from 'vitest';
import type { CourseSkillVector } from '@/types/database';

// テスト用の共通データ。すべて架空の値で、実データは使わない。

/** 小数を比べるときの桁数（差が 5e-11 未満なら等しいとみなす） */
export const DIGITS = 10;

export function expectClose(actual: number, expected: number) {
  expect(actual).toBeCloseTo(expected, DIGITS);
}

export function expectVectorClose(actual: number[], expected: number[]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((v, i) => expect(v, `index ${i}`).toBeCloseTo(expected[i], DIGITS));
}

export const sum = (v: number[]) => v.reduce((acc, x) => acc + x, 0);

/** 指定した軸（1〜12）だけに値を持つ12次元ベクトル。例：vec12({ 1: 3 }) は先頭の軸だけが 3 */
export function vec12(values: Record<number, number> = {}): number[] {
  return Array.from({ length: 12 }, (_, i) => values[i + 1] ?? 0);
}

/** 軸1〜6 が first、軸7〜12 が second の12次元ベクトル */
export function halves(first: number, second: number): number[] {
  return [...new Array(6).fill(first), ...new Array(6).fill(second)];
}

/** 配列のすべての並べ替え */
export function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])
  );
}

/** マクロ支援の候補。label は画面と同じ「【大学名】 学科名」形式 */
export function unit(id: string, vector_B: number[], options: { vector_A?: number[]; label?: string } = {}) {
  return {
    id,
    label: options.label ?? `【架空大学】 ${id}`,
    university_name: '架空大学',
    vector_A: options.vector_A ?? vec12({ 1: 1 }),
    vector_B,
  };
}

/** 汎用12軸だけを使う関数（calculateBestPairs / runGreedyTeamBuild）の候補 */
export function single(id: string, vector: number[]) {
  return { id, label: `【架空大学】 ${id}`, university_name: '架空大学', vector };
}

/**
 * 架空の科目。k / g は軸の番号（1〜12）と値で、列（a_1_…）と配列（knowledge_vector など）の両方に入れる。
 */
export function course(
  id: string,
  skills: { k?: Record<number, number>; g?: Record<number, number> } = {},
  overrides: Partial<CourseSkillVector> = {}
): CourseSkillVector {
  const k = vec12(skills.k);
  const g = vec12(skills.g);
  return {
    id,
    university_name: '架空大学',
    faculty_name: '架空学部',
    course_code: `CODE-${id}`,
    course_name: `科目${id}`,
    credits: 2,
    academic_year: 2025,
    semester: '前期',
    a_1_education: k[0],
    a_2_humanities: k[1],
    a_3_arts: k[2],
    a_4_social_sciences: k[3],
    a_5_business: k[4],
    a_6_natural_sciences: k[5],
    a_7_ict: k[6],
    a_8_engineering: k[7],
    a_9_hardware_operation: k[8],
    a_10_agriculture_forestry: k[9],
    a_11_health_welfare: k[10],
    a_12_services: k[11],
    b_1_teamwork: g[0],
    b_2_critical: g[1],
    b_3_language: g[2],
    b_4_ethics: g[3],
    b_5_self_management: g[4],
    b_6_problem_solving: g[5],
    b_7_adaptability: g[6],
    b_8_creativity: g[7],
    b_9_expressiveness: g[8],
    b_10_info_processing: g[9],
    b_11_computer_skills: g[10],
    b_12_leadership: g[11],
    knowledge_vector: k,
    general_vector: g,
    extraction_count: 3,
    is_zero_vector: false,
    ...overrides,
  };
}

/**
 * マクロ支援で共通に使う汎用12軸のベクトル。関数の中で L1 正規化されるので、合計はわざとばらばらにしてある。
 * 以下、u = 1/12（理想ベクトルの1軸の値）。[ ] は L1 正規化した後の値を u の倍数で書いたもの。
 *
 * 基準 BASE = [2×6, 0×6]。軸1〜6は理想を超え、軸7〜12が1軸あたり 1u ずつ不足する（不足の合計 6u）。
 *
 * 基準と最大値結合した後の値（結合後は正規化し直さない）：
 *   カバー率   = 軸7〜12で埋めた量（1軸 1u まで）の合計 / 6u
 *   バランス度 = cos(結合後, 理想) = 合計 / √(12 × 二乗和)
 *
 *   候補       正規化後                最大値結合後             カバー率  バランス度
 *   FULL       [0×6, 2×6]             [2×12]                  6/6      24/√(12×48)  = 1
 *   UNIFORM    [1×12]                 [2×6, 1×6]              6/6      18/√(12×30)  ≒ 0.9487
 *   THIN       [1.5×6, 0.5×6]         [2×6, 0.5×6]            3/6      15/√(12×25.5)≒ 0.8575
 *   BLOCK_79   [0×6, 4×3, 0×3]        [2×6, 4×3, 0×3]         3/6      24/√(12×72)  ≒ 0.8165
 *   BLOCK_1012 [0×6, 0×3, 4×3]        [2×6, 0×3, 4×3]         3/6      同上
 *   SPIKE      [6, 0×5, 6, 0×5]       [6, 2×5, 6, 0×5]        1/6      22/√(12×92)  ≒ 0.6621
 *   SAME       [2×6, 0×6]             [2×6, 0×6]              0        12/√(12×24)  ≒ 0.7071
 */
export const BASE = halves(1, 0);
export const FULL = halves(0, 5);
export const UNIFORM = halves(2, 2);
export const THIN = halves(3, 1);
export const BLOCK_79 = vec12({ 7: 2, 8: 2, 9: 2 });
export const BLOCK_1012 = vec12({ 10: 7, 11: 7, 12: 7 });
export const SPIKE = vec12({ 1: 1, 7: 1 });
export const SAME = halves(4, 0);

/** 合計と二乗和（u の倍数）から、12軸の理想ベクトルとのコサイン類似度を求める */
export const balanceFrom = (total: number, squareSum: number) => total / Math.sqrt(12 * squareSum);

/** 上の表のバランス度（最大値結合） */
export const BALANCE_MAX = {
  FULL: 1,
  UNIFORM: balanceFrom(18, 30),
  THIN: balanceFrom(15, 25.5),
  BLOCK_79: balanceFrom(24, 72),
  SPIKE: balanceFrom(22, 92),
  SAME: balanceFrom(12, 24),
};

/**
 * 平均値結合のバランス度（合計はどれも 12u）。
 * FULL [1×12]、UNIFORM [1.5×6, 0.5×6]、THIN [1.75×6, 0.25×6]、BLOCK_79 [1×6, 2×3, 0×3]、
 * SPIKE [4, 1×5, 3, 0×5]、SAME [2×6, 0×6]
 */
export const BALANCE_MEAN = {
  FULL: 1,
  UNIFORM: balanceFrom(12, 15), // ≒ 0.8944
  THIN: balanceFrom(12, 18.75), // = 0.8
  BLOCK_79: balanceFrom(12, 18), // ≒ 0.8165
  SPIKE: balanceFrom(12, 30), // ≒ 0.6325
  SAME: balanceFrom(12, 24), // ≒ 0.7071
};

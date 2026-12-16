import { describe, expect, it } from 'vitest';
import { calculatePersonalSkillProfile } from '@/lib/vectorUtils';
import type { CourseSkillVector } from '@/types/database';
import { course, vec12 } from './helpers';

const profileOf = (...courses: CourseSkillVector[]) =>
  calculatePersonalSkillProfile(courses.map((c) => ({ course: c, enrolledAt: '2025-04-01T00:00:00.000Z' })));

/** 12軸すべてに同じ値を入れ、一部だけ上書きする */
const filled = (value: number, overrides: Record<number, number> = {}) => ({
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, value])),
  ...overrides,
});

describe('calculatePersonalSkillProfile', () => {
  it('履修科目のベクトルを単純に合計する（平均や単位数の重みづけはしない）', () => {
    const profile = profileOf(
      course('1', { k: { 1: 3, 2: 1 }, g: { 12: 9 } }, { credits: 1 }),
      course('2', { k: { 1: 6 }, g: { 1: 2, 12: 9 } }, { credits: 4 })
    );
    expect(profile.cumulativeKnowledgeVector).toEqual(vec12({ 1: 9, 2: 1 }));
    expect(profile.cumulativeGeneralVector).toEqual(vec12({ 1: 2, 12: 18 }));
    expect(profile.courseCount).toBe(2);
    expect(profile.totalCredits).toBe(5);
  });

  it('ベクトルの配列が12次元でなければ、列の値を使う', () => {
    const skills = { k: filled(1, { 4: 7 }), g: filled(2, { 9: 5 }) };
    const profile = profileOf(course('1', skills, { knowledge_vector: [], general_vector: [1, 2, 3] }));
    expect(profile.cumulativeKnowledgeVector).toEqual(vec12(skills.k));
    expect(profile.cumulativeGeneralVector).toEqual(vec12(skills.g));
  });

  it('12次元の配列があれば、列より優先する', () => {
    const profile = profileOf(course('1', { k: { 1: 3 } }, { knowledge_vector: vec12({ 2: 8 }) }));
    expect(profile.cumulativeKnowledgeVector).toEqual(vec12({ 2: 8 }));
  });

  it('単位数がなければ 2.0 とみなす。0 は 0 のまま', () => {
    const creditsOf = (credits: number | null) => profileOf(course('1', {}, { credits })).totalCredits;
    expect(creditsOf(null)).toBe(2);
    expect(creditsOf(undefined as unknown as null)).toBe(2); // 型にはないが、取得漏れを想定
    expect(creditsOf(NaN)).toBe(2);
    expect(creditsOf(0)).toBe(0);
    expect(creditsOf(1.5)).toBe(1.5);
  });

  it('単位数の合計は小数第1位に丸める', () => {
    // 丸めなければ 0.1 + 0.2 = 0.30000000000000004
    expect(profileOf(course('1', {}, { credits: 0.1 }), course('2', {}, { credits: 0.2 })).totalCredits).toBe(0.3);
  });

  it('強みは上位4件。同点はスキルの定義順（A-1 → B-12）', () => {
    const { strengths } = profileOf(course('1', { k: filled(1, { 3: 4 }), g: filled(1, { 7: 9 }) }));
    // 9、4 の後は 1 が22件並ぶので、定義順で先頭の2つ
    expect(strengths.map((s) => [s.code, s.score])).toEqual([['B-7', 9], ['A-3', 4], ['A-1', 1], ['A-2', 1]]);
  });

  it('強みにスコア 0 のスキルは入れない', () => {
    const { strengths } = profileOf(course('1', { k: { 5: 2 }, g: { 1: 3 } }));
    expect(strengths.map((s) => s.code)).toEqual(['B-1', 'A-5']);
  });

  it('弱みは下位4件。同点はスキルの定義順（A-1 → B-12）', () => {
    const { weaknesses } = profileOf(course('1', { k: filled(3, { 5: 1, 9: 0 }), g: filled(3, { 2: 1 }) }));
    // 0、1、1 の後は 3 が並ぶので、定義順で先頭の A-1
    expect(weaknesses.map((s) => [s.code, s.score])).toEqual([['A-9', 0], ['A-5', 1], ['B-2', 1], ['A-1', 3]]);
  });

  it('履修 0 件なら合計はすべて 0、強みはなし、弱みは定義順の先頭4件', () => {
    const profile = profileOf();
    expect(profile.cumulativeKnowledgeVector).toEqual(vec12());
    expect(profile.cumulativeGeneralVector).toEqual(vec12());
    expect(profile.totalCredits).toBe(0);
    expect(profile.courseCount).toBe(0);
    expect(profile.strengths).toEqual([]);
    expect(profile.weaknesses.map((s) => s.code)).toEqual(['A-1', 'A-2', 'A-3', 'A-4']);
  });
});

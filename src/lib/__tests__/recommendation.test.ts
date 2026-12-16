import { describe, expect, it } from 'vitest';
import { ALL_SKILLS, recommendCoursesForPersonalGaps, simulateCourseAddition } from '@/lib/vectorUtils';
import type { CourseSkillVector, PersonalSkillProfile } from '@/types/database';
import { course, vec12 } from './helpers';

/** 弱みが A-1、A-2、B-1、B-2 のプロファイル */
const weakCodes = ['A-1', 'A-2', 'B-1', 'B-2'];
const profile: PersonalSkillProfile = {
  cumulativeKnowledgeVector: vec12({ 3: 5 }),
  cumulativeGeneralVector: vec12({ 3: 5 }),
  totalCredits: 2,
  courseCount: 1,
  strengths: [],
  weaknesses: ALL_SKILLS.filter((s) => weakCodes.includes(s.code)).map((s) => ({ ...s, score: 0 })),
};

type Options = Parameters<typeof recommendCoursesForPersonalGaps>[3];
const recommend = (courses: CourseSkillVector[], options: Options = {}, enrolled: string[] = []) =>
  recommendCoursesForPersonalGaps(profile, courses, new Set(enrolled), options);
const ids = (items: Array<{ course: CourseSkillVector }>) => items.map((i) => i.course.id);
const scoreOf = (skills: Parameters<typeof course>[1]) => recommend([course('x', skills)])[0]?.matchScore;

// matchScore の実際の計算（vectorUtils.ts のコメントの 80%・20%、36点・216点とは異なる）：
//   補填度 = min(100, round(弱みの合計 / 18 × 100))、全体 = min(100, round(24スキルの合計 / 36 × 100))
//   弱みの合計 > 0 なら round(補填度 × 0.75 + 全体 × 0.25)、0 なら round(全体 × 0.3)
describe('recommendCoursesForPersonalGaps：matchScore', () => {
  it('弱みを補う科目：補填度 75% と全体 25% の重み', () => {
    // 弱み 9/18 = 50、全体 9/36 = 25 → 37.5 + 6.25 = 43.75 → 44（80%・20% なら 45）
    const [item] = recommend([course('x', { k: { 1: 9 } })]);
    expect(item.matchScore).toBe(44);
    expect(item.gapCoverageScore).toBe(50);
  });

  it('補填度と全体は、それぞれ整数に丸めてから重みをかける', () => {
    // 弱み 6/18 → 33、全体 6/36 → 17 → 24.75 + 4.25 = 29
    expect(scoreOf({ g: { 2: 6 } })).toBe(29);
  });

  it('補填度は弱みの合計 18 点で頭打ち', () => {
    // 弱み 18 → 100、全体 18/36 = 50 → 75 + 12.5 = 87.5 → 88
    expect(scoreOf({ k: { 1: 9, 2: 9 } })).toBe(88);
    // 弱み 27 → 100 のまま（頭打ちがなければ 150）、全体 27/36 = 75 → 75 + 18.75 = 93.75 → 94
    const [item] = recommend([course('x', { k: { 1: 9, 2: 9 }, g: { 1: 9 } })]);
    expect(item.gapCoverageScore).toBe(100);
    expect(item.matchScore).toBe(94);
  });

  it('全体は合計 36 点で頭打ち', () => {
    // 弱み 9 → 50。全体は 36 点も 54 点も 100 → 37.5 + 25 = 62.5 → 63
    expect(scoreOf({ k: { 1: 9, 5: 9, 6: 9, 7: 9 } })).toBe(63);
    expect(scoreOf({ k: { 1: 9, 5: 9, 6: 9, 7: 9, 8: 9, 9: 9 } })).toBe(63);
  });

  it('弱みを補わない科目：全体の 30%', () => {
    // 全体 36/36 = 100 → 30、18/36 = 50 → 15
    const [item] = recommend([course('x', { k: { 5: 9, 6: 9, 7: 9, 8: 9 } })]);
    expect(item.matchScore).toBe(30);
    expect(item.gapCoverageScore).toBe(0);
    expect(scoreOf({ k: { 5: 9, 6: 9 } })).toBe(15);
  });

  it('matchScore が 10 以下の科目は除く', () => {
    // 全体 12/36 → 33 × 0.3 = 9.9 → 10（除く）、13/36 → 36 × 0.3 = 10.8 → 11（残す）
    const result = recommend([course('ten', { k: { 5: 9, 6: 3 } }), course('eleven', { k: { 5: 9, 6: 4 } })]);
    expect(result.map((r) => [r.course.id, r.matchScore])).toEqual([['eleven', 11]]);
  });

  it('ベクトルの配列が12次元でなければ、列の値を使う', () => {
    const c = course('x', { k: { 1: 9 }, g: { 1: 9 } }, { knowledge_vector: [], general_vector: [] });
    expect(recommend([c])[0].matchScore).toBe(88); // 弱み 18、全体 18
  });
});

describe('recommendCoursesForPersonalGaps：候補の絞り込みと並び順', () => {
  const strong = { k: { 1: 9 } }; // 44 点

  it('履修済みの科目と is_zero_vector の科目を除く', () => {
    const courses = [course('taken', strong), course('zero', strong, { is_zero_vector: true }), course('ok', strong)];
    expect(ids(recommend(courses, {}, ['taken']))).toEqual(['ok']);
  });

  it('学部は完全一致で絞る（all と省略は絞らない）', () => {
    const courses = [
      course('eng', strong, { faculty_name: '工学部' }),
      course('eng2', strong, { faculty_name: '工学部二部' }),
      course('lit', strong, { faculty_name: '文学部' }),
    ];
    expect(ids(recommend(courses, { facultyFilter: '工学部' }))).toEqual(['eng']);
    expect(recommend(courses, { facultyFilter: 'all' })).toHaveLength(3);
    expect(recommend(courses)).toHaveLength(3);
  });

  it('学期は部分一致で絞り、学期のない科目は除く（all は絞らない）', () => {
    const courses = [
      course('first', strong, { semester: '前期' }),
      course('intensive', strong, { semester: '前期集中' }),
      course('second', strong, { semester: '後期' }),
      course('none', strong, { semester: null }),
    ];
    expect(ids(recommend(courses, { semesterFilter: '前期' }))).toEqual(['first', 'intensive']);
    expect(recommend(courses, { semesterFilter: 'all' })).toHaveLength(4);
  });

  it('targetCategory は、補填とみなす弱みを知識か汎用だけに絞る', () => {
    const courses = [course('k', { k: { 1: 9 } }), course('g', { g: { 1: 9 } })];
    expect(ids(recommend(courses, { targetCategory: 'all' }))).toEqual(['k', 'g']);
    // 対象外になった側は補填 0 なので 25 × 0.3 = 7.5 → 8 点で除かれる
    expect(ids(recommend(courses, { targetCategory: 'knowledge' }))).toEqual(['k']);
    expect(ids(recommend(courses, { targetCategory: 'general' }))).toEqual(['g']);
  });

  it('matchScore の高い順。同点は候補の順序を保つ', () => {
    const courses = [
      course('low', { g: { 2: 6 } }), // 29
      course('tie2', strong), // 44
      course('tie1', strong), // 44
      course('high', { k: { 1: 9, 2: 9 } }), // 88
    ];
    expect(ids(recommend(courses))).toEqual(['high', 'tie2', 'tie1', 'low']);
  });

  it('topN で件数を絞る（既定は 10）', () => {
    const many = Array.from({ length: 12 }, (_, i) => course(`c${i}`, strong));
    expect(recommend(many)).toHaveLength(10);
    expect(recommend(many, { topN: 3 })).toHaveLength(3);
    expect(recommend(many, { topN: 100 })).toHaveLength(12);
  });

  it('targetedSkills：補う弱みと、5 以上の強いスキル上位2つを、値の大きい順に返す', () => {
    // 弱み A-1 = 3。強いスキルは A-7 = 9、A-8 = 8 の2つまで（A-5 = 5 は3番目なので入らない）
    const [item] = recommend([course('x', { k: { 1: 3, 5: 5, 7: 9, 8: 8 } })]);
    expect(item.targetedSkills.map((s) => [s.code, s.gain])).toEqual([['A-7', 9], ['A-8', 8], ['A-1', 3]]);
    // 5 は強いスキルに入り、4 は入らない
    const [edge] = recommend([course('x', { k: { 1: 6, 5: 5, 6: 4 } })]);
    expect(edge.targetedSkills.map((s) => s.code)).toEqual(['A-1', 'A-5']);
  });

  it('targetedSkills は最大4件', () => {
    // 弱み4つ（1〜4）と強いスキル2つ（9, 8）のうち、値の大きい4件
    const [item] = recommend([course('x', { k: { 1: 1, 2: 2, 7: 9, 8: 8 }, g: { 1: 3, 2: 4 } })]);
    expect(item.targetedSkills.map((s) => s.code)).toEqual(['A-7', 'A-8', 'B-2', 'B-1']);
  });
});

describe('simulateCourseAddition', () => {
  const current: PersonalSkillProfile = {
    ...profile,
    cumulativeKnowledgeVector: vec12({ 1: 2, 3: 5 }),
    cumulativeGeneralVector: vec12({ 4: 1 }),
  };

  it('今の合計に科目の値を足し、増えたスキルだけを増分の大きい順に返す', () => {
    const result = simulateCourseAddition(current, course('x', { k: { 1: 3 }, g: { 4: 6, 12: 1 } }));
    expect(result.simulatedKnowledge).toEqual(vec12({ 1: 5, 3: 5 }));
    expect(result.simulatedGeneral).toEqual(vec12({ 4: 7, 12: 1 }));
    expect(result.gains.map(({ code, before, after, diff }) => [code, before, after, diff])).toEqual([
      ['B-4', 1, 7, 6],
      ['A-1', 2, 5, 3],
      ['B-12', 0, 1, 1],
    ]);
  });

  it('増分が同じなら、スキルの定義順', () => {
    const { gains } = simulateCourseAddition(current, course('x', { k: { 8: 2 }, g: { 1: 2 } }));
    expect(gains.map((g) => g.code)).toEqual(['A-8', 'B-1']);
  });

  it('今のプロファイルを書き換えない', () => {
    const before = structuredClone(current);
    simulateCourseAddition(current, course('x', { k: { 1: 9 }, g: { 1: 9 } }));
    expect(current).toEqual(before);
  });

  it('ベクトルの配列が12次元でなければ、列の値を使う', () => {
    const c = course('x', { k: { 1: 3 }, g: { 4: 6 } }, { knowledge_vector: [], general_vector: [] });
    const result = simulateCourseAddition(current, c);
    expect(result.simulatedKnowledge).toEqual(vec12({ 1: 5, 3: 5 }));
    expect(result.simulatedGeneral).toEqual(vec12({ 4: 7 }));
  });
});

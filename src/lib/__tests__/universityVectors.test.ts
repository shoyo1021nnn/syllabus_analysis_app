import { describe, expect, it } from 'vitest';
import { buildUniversityVectors } from '@/lib/universityVectors';
import type { SkillVectorFaculty, SkillVectorUniversity } from '@/types/database';
import { expectVectorClose, vec12 } from './helpers';

// 大学名と除く学部名は excludedUnits.ts の実際の名前、数値はすべて架空の値
const faculty = (university_name: string, faculty_name: string, subject_count: number, a: number, b: number): SkillVectorFaculty => ({
  id: `${university_name}-${faculty_name}`,
  university_name,
  faculty_name,
  subject_count,
  knowledge_vector: vec12({ 1: a }),
  general_vector: vec12({ 12: b }),
});
const university = (university_name: string): SkillVectorUniversity => ({
  id: `id-${university_name}`,
  university_name,
  subject_count: 999,
  knowledge_vector: vec12({ 5: 9 }),
  general_vector: vec12({ 5: 9 }),
  website_url: 'https://example.com/',
});

describe('buildUniversityVectors（大学の値を学部から計算し直す）', () => {
  it('科目数で重みを付けない単純平均にし、科目数は合計する。id と URL は変えない', () => {
    const [u] = buildUniversityVectors([university('架空大学')], [
      faculty('架空大学', '甲学部', 100, 1, 2),
      faculty('架空大学', '乙学部', 300, 2, 5),
      faculty('別の大学', '丙学部', 50, 9, 9),
    ]);
    expectVectorClose(u.knowledge_vector, vec12({ 1: 1.5 }));
    expectVectorClose(u.general_vector, vec12({ 12: 3.5 }));
    expect(u.subject_count).toBe(400);
    expect(u.id).toBe('id-架空大学');
    expect(u.website_url).toBe('https://example.com/');
  });

  it('分析の対象にしない学部を除く。同じ名前でも、一覧にない大学の学部は残す', () => {
    const [chubu, other] = buildUniversityVectors([university('中部大学'), university('架空大学')], [
      faculty('中部大学', '工学部', 10, 1, 1),
      faculty('中部大学', '理工学部', 20, 3, 5),
      ...['人間力創成総合教育センター', '教職課程', '学芸員課程', '司書課程'].map((n) => faculty('中部大学', n, 1000, 9, 9)),
      faculty('架空大学', '教職課程', 7, 4, 4),
    ]);
    expectVectorClose(chubu.knowledge_vector, vec12({ 1: 2 }));
    expectVectorClose(chubu.general_vector, vec12({ 12: 3 }));
    expect(chubu.subject_count).toBe(30);
    expect(other.subject_count).toBe(7);
  });

  it('計算に使う学部が1つもない大学があれば、DB の値で代用せずエラーにする', () => {
    expect(() => buildUniversityVectors([university('中部大学')], [faculty('中部大学', '司書課程', 7, 1, 1)])).toThrow('中部大学');
  });
});

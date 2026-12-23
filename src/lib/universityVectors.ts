import type { SkillVectorFaculty, SkillVectorUniversity } from "@/types/database";
import { dropExcludedUnits } from "@/lib/excludedUnits";

const meanVector = (vectors: number[][]): number[] =>
  vectors[0].map((_, i) => vectors.reduce((acc, v) => acc + v[i], 0) / vectors.length);

/** 大学の値の計算に使う学部（EXCLUDED_FACULTIES を除いた、その大学の学部） */
export function facultiesForUniversity(universityName: string, faculties: SkillVectorFaculty[]): SkillVectorFaculty[] {
  return dropExcludedUnits(faculties, "faculty").filter((f) => f.university_name === universityName);
}

/**
 * 大学の値を、分析の対象の学部から計算し直す（ベクトルは正規化前の値の単純平均、科目数は合計）。
 * DB の skill_vector_university は資格課程などを含む平均なので、卒論の大学の分析（分析用リポジトリ
 * thesis_analysis/university_configuration.py）と同じ値にするためにここで計算する。id と website_url は DB のまま。
 * 学部が1つもない大学があるときは、定義の違う値を混ぜないようにエラーにする。
 */
export function buildUniversityVectors(
  universities: SkillVectorUniversity[],
  faculties: SkillVectorFaculty[]
): SkillVectorUniversity[] {
  return universities.map((univ) => {
    const used = facultiesForUniversity(univ.university_name, faculties);
    if (used.length === 0) throw new Error(`skill_vector_faculty has no rows for ${univ.university_name}`);
    return {
      ...univ,
      subject_count: used.reduce((acc, f) => acc + f.subject_count, 0),
      knowledge_vector: meanVector(used.map((f) => f.knowledge_vector)),
      general_vector: meanVector(used.map((f) => f.general_vector)),
    };
  });
}

import type { HierarchyLevel, SkillVectorFaculty, SkillVectorRecord, SkillVectorUniversity } from "@/types/database";
import { supabase } from "@/lib/supabase";
import { buildUniversityVectors } from "@/lib/universityVectors";

const selectAll = (level: HierarchyLevel) =>
  supabase.from(`skill_vector_${level}`).select("*").order("university_name", { ascending: true });

/**
 * 分析画面（類似度・レーダー・マクロ支援）で使うスキルベクトルを、階層ごとに読み込む。
 * 大学の単位では、ベクトルと科目数を学部の表から計算し直す（buildUniversityVectors）。
 */
export async function fetchSkillVectors(
  level: HierarchyLevel
): Promise<{ data: SkillVectorRecord[] | null; error: { message: string } | null }> {
  if (level !== "university") return selectAll(level);

  const [univ, faculty] = await Promise.all([selectAll("university"), selectAll("faculty")]);
  const error = univ.error ?? faculty.error;
  if (error) return { data: null, error };
  // 実験用レコード（gpt- を含む大学名）は計算の対象にしない
  const universities = (univ.data as SkillVectorUniversity[]).filter((u) => !u.university_name.includes("gpt-"));
  try {
    return { data: buildUniversityVectors(universities, faculty.data as SkillVectorFaculty[]), error: null };
  } catch (err) {
    return { data: null, error: err as Error };
  }
}

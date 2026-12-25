import { ALL_SKILLS, applyNormalization, getSkillName } from "@/lib/vectorUtils";

/** スキルベクトルを、画面に表示する構成比（%、小数第2位まで）にする。知識・汎用はそれぞれ合計100% */
export function toSkillRatios(vector: number[]): number[] {
  return applyNormalization(vector, "l1").map((v) => Number((v * 100).toFixed(2)));
}

export interface SkillDifference {
  rank: number;
  code: string;
  name: string;
  primary: number;
  compare: number;
  /** 差の大きさ（ポイント。小数第2位まで） */
  points: number;
  higher: "primary" | "compare";
}

/**
 * 2つの対象の構成比（toSkillRatios の値を、知識12・汎用12の順に並べた24個）を比べ、差の大きい順に返す。
 * 画面に表示する値どうしの差にして、読む人が引き算した結果と一致させる。同点はスキルの定義順、差がない項目は含めない。
 */
export function largestSkillDifferences(
  primary: number[],
  compare: number[],
  language: "ja" | "en",
  topN = 5
): SkillDifference[] {
  return ALL_SKILLS.map((skill, i) => ({
    code: skill.code,
    name: getSkillName(skill.code, language),
    primary: primary[i] ?? 0,
    compare: compare[i] ?? 0,
    points: Number(Math.abs((primary[i] ?? 0) - (compare[i] ?? 0)).toFixed(2)),
    higher: (primary[i] ?? 0) > (compare[i] ?? 0) ? ("primary" as const) : ("compare" as const),
  }))
    .filter((d) => d.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, topN)
    .map((d, i) => ({ rank: i + 1, ...d }));
}

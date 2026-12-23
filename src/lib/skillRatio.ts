import { applyNormalization } from "@/lib/vectorUtils";

/** スキルベクトルを、画面に表示する構成比（%、小数第2位まで）にする。知識・汎用はそれぞれ合計100% */
export function toSkillRatios(vector: number[]): number[] {
  return applyNormalization(vector, "l1").map((v) => Number((v * 100).toFixed(2)));
}

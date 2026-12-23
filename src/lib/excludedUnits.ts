import { HierarchyLevel } from "@/types/database";
import { getDepartmentName, getFacultyName } from "@/lib/recordFields";

/**
 * 学部の単位の分析から除く科目群（大学名 → 学部名）。
 * 抽出が一部だけなので学部として比べない。分析用リポジトリ config.EXCLUDED_FACULTIES と同じ。
 */
export const EXCLUDED_FACULTIES: Readonly<Record<string, readonly string[]>> = {
  "青山学院大学": ["青山スタンダード科目"],
};

/**
 * 学科の単位の分析から除く単位（大学名 → 学科名）。除いた残りは133学科。
 * 分析用リポジトリ analysis_settings.EXCLUDED_CLUSTERING_DEPARTMENTS（クラスタリングの対象外）と同じで、
 * 名前は DB の department_name と完全に一致させる。
 */
export const EXCLUDED_DEPARTMENTS: Readonly<Record<string, readonly string[]>> = {
  // 所属する学生がいない科目の集まり（全学・学部共通の科目、教育センター、資格課程）
  "名古屋大学": ["全学教育科目"],
  "中部大学": [
    "AA 人間力創成総合教育センター",
    "AE 理工系教育圏科目",
    "HX 人文学部共通科目",
    "LX 生命健康科学部共通科目",
    "PX 現代教育学部共通科目",
    "ZA 課程科目", // 教職課程
    "ZB 課程科目", // 学芸員課程
    "ZC 課程科目", // 司書課程
  ],
  // 今の組織にない旧学科（4科目とも2019年度以前の入学者の卒業研究）
  "九州大学": ["芸術情報設計"],
};

/**
 * 学科の表に、比べられる学科が1つもない学部（大学名 → 学部名）。
 * 分析画面へのリンクは学科を探して開くので、これらの学部からは開けない。
 */
const FACULTIES_WITHOUT_DEPARTMENTS: Readonly<Record<string, readonly string[]>> = {
  "名古屋大学": ["全学教育科目"],
  "中部大学": ["人間力創成総合教育センター", "教職課程", "学芸員課程", "司書課程"],
  "青山学院大学": ["教職課程", "青山スタンダード科目"],
};

/** 分析の対象にしない単位を除く（学科は EXCLUDED_DEPARTMENTS、学部は EXCLUDED_FACULTIES。大学はそのまま返す） */
export function dropExcludedUnits<T extends { university_name: string }>(
  records: T[],
  level: HierarchyLevel
): T[] {
  if (level === "university") return records;
  const [excluded, getName] =
    level === "faculty" ? [EXCLUDED_FACULTIES, getFacultyName] : [EXCLUDED_DEPARTMENTS, getDepartmentName];
  return records.filter((rec) => {
    const name = getName(rec);
    return !(name && excluded[rec.university_name]?.includes(name));
  });
}

/** 分析画面（類似度・レーダー・マクロ支援）を、この学科・学部を基準にして開けるか */
export function canOpenInAnalysis(universityName: string, facultyName?: string, departmentName?: string): boolean {
  if (departmentName) return !EXCLUDED_DEPARTMENTS[universityName]?.includes(departmentName);
  if (facultyName) return !FACULTIES_WITHOUT_DEPARTMENTS[universityName]?.includes(facultyName);
  return true;
}

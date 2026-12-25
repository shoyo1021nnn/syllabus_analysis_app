import { DbErrorInfo, errorDetail } from "@/lib/dbError";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { buildUnitIndex, UnitIndexEntry } from "@/lib/unitResolver";

interface UnitIndexResult {
  index: UnitIndexEntry[];
  dbError: DbErrorInfo | null;
}

const failed = (dbError: DbErrorInfo): UnitIndexResult => ({ index: [], dbError });

const COLUMNS = {
  department: "id,university_name,faculty_name,department_name",
  faculty: "id,university_name,faculty_name",
  university: "id,university_name",
} as const;

async function load(): Promise<UnitIndexResult> {
  if (!isSupabaseConfigured) return failed({ key: "notConfigured" });
  try {
    const [department, faculty, university] = await Promise.all([
      supabase.from("skill_vector_department").select(COLUMNS.department),
      supabase.from("skill_vector_faculty").select(COLUMNS.faculty),
      supabase.from("skill_vector_university").select(COLUMNS.university),
    ]);
    const index: UnitIndexEntry[] = [];
    for (const [level, { data, error }] of [
      ["department", department],
      ["faculty", faculty],
      ["university", university],
    ] as const) {
      if (error) return failed({ key: "fetchFailed", params: { detail: error.message } });
      if (!data?.length) return failed({ key: "tableEmpty", params: { table: `skill_vector_${level}` } });
      index.push(...buildUnitIndex(data, level));
    }
    return { index, dbError: null };
  } catch (err) {
    return failed({ key: "networkError", params: { detail: errorDetail(err) } });
  }
}

let cache: Promise<UnitIndexResult> | null = null;

/** URL の指定を照合するための、学科・学部・大学の名前の一覧。1回だけ読み込む（失敗したときは次に読み直す） */
export function fetchUnitIndex(): Promise<UnitIndexResult> {
  cache ??= load().then((result) => {
    if (result.dbError) {
      console.error("Failed to load unit names:", result.dbError);
      cache = null;
    }
    return result;
  });
  return cache;
}

import type { HierarchyLevel } from "@/types/database";
import { dropExcludedUnits } from "@/lib/excludedUnits";

/**
 * リンク・AI のボタンの URL クエリから、分析画面で開く対象（単位と ID）を決める。
 * 別の対象を黙って開かないように、1つに決まらないときは必ず「見つからない」にする。
 */

/** 対象の名前の一覧の1件（学科・学部・大学のどれか） */
export interface UnitIndexEntry {
  level: HierarchyLevel;
  id: string;
  university: string;
  faculty?: string;
  department?: string;
}

export interface UnitQuery {
  id?: string;
  dept?: string;
  univ?: string;
}

/** 画面が URL から受け取る指定の全体 */
export interface UnitRequest {
  level?: HierarchyLevel;
  primary: UnitQuery;
  /** 比較対象を持つ画面（レーダー）だけが使う */
  compare: UnitQuery;
}

export interface ResolvedRequest {
  /** 開く単位。指定がなければ null（今の単位のまま） */
  level: HierarchyLevel | null;
  primaryId: string | null;
  compareId: string | null;
  /** 指定されたが見つからなかった対象の名前（画面の注意に使う） */
  missing: { primary?: string; compare?: string };
}

interface NameRow {
  id: string;
  university_name: string;
  faculty_name?: string;
  department_name?: string;
}

const LEVELS: readonly HierarchyLevel[] = ["department", "faculty", "university"];

/** 実験用レコードと、分析の対象にしない学科・学部を除いた一覧を作る */
export function buildUnitIndex(rows: NameRow[], level: HierarchyLevel): UnitIndexEntry[] {
  const targets = rows.filter((r) => !r.university_name.includes("gpt-"));
  return dropExcludedUnits(targets, level).map((r) => ({
    level,
    id: r.id,
    university: r.university_name,
    faculty: r.faculty_name,
    department: r.department_name,
  }));
}

/** 学科名の接頭辞（「情報工学部_」のような学部名、「EP 」のような2文字の記号）を除く */
export function stripDepartmentPrefix(department: string, faculty?: string): string {
  if (faculty && department.startsWith(`${faculty}_`)) return department.slice(faculty.length + 1);
  return department.replace(/^[A-Z]{2} /, "");
}

const shortName = (e: UnitIndexEntry) => (e.department ? stripDepartmentPrefix(e.department, e.faculty) : undefined);
const hasName = (e: UnitIndexEntry, name: string) =>
  e.university === name || e.faculty === name || e.department === name || shortName(e) === name;

const isSpecified = (q: UnitQuery) => Boolean(q.id || q.dept || q.univ);

/** 照合に名前の一覧が必要か（対象の指定があるか） */
export function needsUnitIndex(request: UnitRequest): boolean {
  return isSpecified(request.primary) || isSpecified(request.compare);
}

function findByName(index: UnitIndexEntry[], query: UnitQuery, level?: HierarchyLevel): UnitIndexEntry | null {
  const universities = new Set(index.map((e) => e.university));
  let { dept, univ } = query;
  // 学科名の欄に大学名が入っているときは、大学名だけの指定とみなす
  if (dept && universities.has(dept) && (!univ || univ === dept)) {
    univ = dept;
    dept = undefined;
  }
  if (univ && !universities.has(univ)) return null;

  if (!dept) {
    if (!univ || (level && level !== "university")) return null;
    return index.find((e) => e.level === "university" && e.university === univ) ?? null;
  }
  if (level === "university") return null;

  // 学科名の完全一致 → 接頭辞を除いた学科名 → 学部名 の順に探す
  const stages = [
    index.filter((e) => e.level === "department" && e.department === dept),
    index.filter((e) => e.level === "department" && shortName(e) === dept),
    index.filter((e) => e.level === "faculty" && e.faculty === dept),
  ].map((stage) => stage.filter((e) => (!level || e.level === level) && (!univ || e.university === univ)));

  // 大学名がないときは、どの段階でも一致する大学が1つだけのときに限る
  // （先に完全一致した大学の対象を、接頭辞の付くほかの大学の対象と取り違えないため）
  if (new Set(stages.flat().map((e) => e.university)).size !== 1) return null;
  const first = stages.find((stage) => stage.length > 0);
  return first?.length === 1 ? first[0] : null;
}

/** 1つの対象を探す。level を渡すと、その単位の中だけで探す */
export function resolveUnit(index: UnitIndexEntry[], query: UnitQuery, level?: HierarchyLevel): UnitIndexEntry | null {
  const byId = query.id ? index.find((e) => e.id === query.id && (!level || e.level === level)) : undefined;
  if (!byId) return findByName(index, query, level);

  // ID と一緒に、別の対象の名前が渡されたときは、どちらが正しいか決められない。
  // 一覧にない名前（英訳など）は無視して ID を採用する
  const conflicts = [query.dept, query.univ].some(
    (name) => name && !hasName(byId, name) && index.some((e) => hasName(e, name))
  );
  return conflicts ? null : byId;
}

const describe = (q: UnitQuery) => [q.univ, q.dept].filter(Boolean).join(" ") || `ID: ${q.id}`;

/** 基準と比較の対象を決める。比較は、基準の単位の中だけで探す */
export function resolveRequest(index: UnitIndexEntry[], request: UnitRequest): ResolvedRequest {
  const { primary, compare } = request;
  if (!needsUnitIndex(request)) {
    return { level: request.level ?? null, primaryId: null, compareId: null, missing: {} };
  }
  const missing: ResolvedRequest["missing"] = {};

  const primaryUnit = isSpecified(primary) ? resolveUnit(index, primary, request.level) : null;
  if (isSpecified(primary) && !primaryUnit) missing.primary = describe(primary);

  const level = primaryUnit?.level ?? request.level ?? "department";
  const compareUnit = isSpecified(compare) ? resolveUnit(index, compare, level) : null;
  if (isSpecified(compare) && !compareUnit) missing.compare = describe(compare);

  return { level, primaryId: primaryUnit?.id ?? null, compareId: compareUnit?.id ?? null, missing };
}

/** URL クエリを読む。どの画面でも同じ名前のクエリを受け付ける */
export function parseUnitRequest(
  params: { get(name: string): string | null },
  options: { withCompare?: boolean } = {}
): UnitRequest {
  const read = (...names: string[]) => names.map((n) => params.get(n)?.trim()).find(Boolean) || undefined;
  const level = LEVELS.find((l) => l === params.get("level"));
  return {
    level,
    primary: {
      id: read("primaryId", "id", "targetId"),
      dept: read("primaryDept", "dept"),
      univ: read("primaryUniv", "univ"),
    },
    compare: options.withCompare
      ? { id: read("compareId"), dept: read("compareDept"), univ: read("compareUniv") }
      : {},
  };
}

/** アプリ自身のリンクに付けるクエリ。同じ名前の学科と学部を区別するため、単位を必ず入れる */
export function unitLinkQuery(universityName: string, facultyName?: string, departmentName?: string): string {
  const level: HierarchyLevel = departmentName ? "department" : facultyName ? "faculty" : "university";
  const params = new URLSearchParams({ level, primaryUniv: universityName });
  const dept = departmentName || facultyName;
  if (dept) params.set("primaryDept", dept);
  return params.toString();
}

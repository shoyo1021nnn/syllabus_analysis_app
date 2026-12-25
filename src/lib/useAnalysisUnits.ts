import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { HierarchyLevel, SkillVectorDepartment, SkillVectorRecord } from "@/types/database";
import { DbErrorInfo, errorDetail } from "@/lib/dbError";
import { dropExcludedUnits } from "@/lib/excludedUnits";
import { fetchSkillVectors } from "@/lib/fetchSkillVectors";
import { fetchUnitIndex } from "@/lib/fetchUnitIndex";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  buildUnitIndex,
  needsUnitIndex,
  parseUnitRequest,
  ResolvedRequest,
  resolveRequest,
  UnitRequest,
} from "@/lib/unitResolver";
import { ALL_UNIVERSITIES, UnivFilterValue, filterByUniversity, filterForTarget, keepOrFirstId } from "@/lib/univFilter";

/** 画面の1つの選択欄（基準または比較）の状態と操作 */
export interface UnitSelection {
  id: string;
  setId: (id: string) => void;
  /** 大学フィルター。値は ALL_UNIVERSITIES か大学名（表示ラベルは持たない） */
  univFilter: UnivFilterValue;
  setUnivFilter: (next: UnivFilterValue) => void;
  /** 大学フィルターを適用した選択肢 */
  options: SkillVectorRecord[];
}

interface UseAnalysisUnitsOptions {
  /** DB を読めないときに表示するサンプル。毎回同じ配列を渡す（モジュールの定数にする） */
  mockData: SkillVectorDepartment[];
  searchParams: { get(name: string): string | null };
  /** 比較対象を持つ画面（レーダー）だけ true にする */
  withCompare?: boolean;
}

/** 読み込んだデータ。どの単位のデータかを一緒に持ち、別の単位のデータを今の単位のものとして使わないようにする */
interface LoadedUnits {
  level: HierarchyLevel;
  list: SkillVectorRecord[];
  dbError: DbErrorInfo | null;
}

/**
 * URL の指定の処理の状態。
 * resolving：名前の一覧を待っている ／ ready：対象が決まり、データに適用するのを待っている ／ done：適用した（または利用者が操作した）
 */
interface RequestState {
  key: string;
  request: UnitRequest;
  status: "resolving" | "ready" | "done";
  resolved: ResolvedRequest;
  dbError: DbErrorInfo | null;
}

const NO_UNITS: SkillVectorRecord[] = [];
const NOTHING_SPECIFIED: ResolvedRequest = { level: null, primaryId: null, compareId: null, missing: {} };

const startRequest = (key: string, request: UnitRequest): RequestState =>
  needsUnitIndex(request)
    ? { key, request, status: "resolving", resolved: NOTHING_SPECIFIED, dbError: null }
    : { key, request, status: "ready", resolved: resolveRequest([], request), dbError: null };

/**
 * URL の指定を適用するかを決める。
 * apply：（もう一度）適用する ／ keepSelection：URL は変わったが、選んでいた単位と対象を残す ／ none：何もしない
 *
 * 離れた画面も裏に残り、ほかの画面の URL が見える（Next.js の Activity）。自分の画面でない間は URL を読まない。
 */
export function decideUrlAction(state: {
  /** 今のパスが自分の画面か */
  isOwnPage: boolean;
  /** ほかの画面から戻ったところか */
  hasReturned: boolean;
  /** URL に対象か単位の指定があるか */
  isSpecified: boolean;
  /** URL の指定が、前に読んだものと同じか */
  isSameRequest: boolean;
  /** 前に読んだ指定の適用が終わっているか */
  isDone: boolean;
}): "apply" | "keepSelection" | "none" {
  if (!state.isOwnPage) return "none";
  if (state.hasReturned && state.isSpecified) return "apply";
  if (state.isSameRequest) return "none";
  // 適用が終わる前に離れたときは、残す選択がまだないので、今の URL で始め直す
  return state.hasReturned && state.isDone ? "keepSelection" : "apply";
}

async function loadUnits(level: HierarchyLevel, mockData: SkillVectorDepartment[]): Promise<LoadedUnits> {
  const mock = (dbError: DbErrorInfo): LoadedUnits => ({ level, list: mockData, dbError });
  if (!isSupabaseConfigured) return mock({ key: "notConfigured" });

  try {
    const tableName = `skill_vector_${level}`;
    const { data, error } = await fetchSkillVectors(level);
    if (error) {
      console.error(`Failed to fetch from ${tableName}:`, error);
      return mock({ key: "fetchFailed", params: { detail: error.message } });
    }
    if (!data || data.length === 0) return mock({ key: "tableEmpty", params: { table: tableName } });
    // 実験用レコード（gpt-5.6-terra等）と、分析の対象にしない学科・学部を除外
    const validData = dropExcludedUnits(
      data.filter((d) => !d.university_name.includes("gpt-")),
      level
    );
    return { level, list: validData.length > 0 ? validData : data, dbError: null };
  } catch (err) {
    console.error("Error in fetching skill vectors:", err);
    return mock({ key: "networkError", params: { detail: errorDetail(err) } });
  }
}

/**
 * 分析5画面（類似度・レーダー・マクロ支援）に共通の、単位（学科・学部・大学）の切り替え、
 * データの読み込み、初期の対象の選択、大学フィルターをまとめた hook。
 *
 * URL の指定は、URL が変わったときと、ほかの画面から戻ったときに1回だけ適用する（decideUrlAction）。
 * 先に名前の一覧で単位と対象を決め（unitResolver.ts）、その単位のデータが届いてから選ぶ。
 * 適用する前に利用者が単位を変えたときは、利用者の操作を優先する。
 */
export function useAnalysisUnits({ mockData, searchParams, withCompare = false }: UseAnalysisUnitsOptions) {
  const unitRequest = parseUnitRequest(searchParams, { withCompare });
  const requestKey = JSON.stringify(unitRequest);

  const pathname = usePathname();
  const [ownPath] = useState(pathname);
  const isOwnPage = pathname === ownPath;
  const [isAway, setIsAway] = useState(false);

  const [level, setLevel] = useState<HierarchyLevel>("department");
  const [loaded, setLoaded] = useState<LoadedUnits | null>(null);
  const [selectedFor, setSelectedFor] = useState<LoadedUnits | null>(null);
  const [request, setRequest] = useState<RequestState>(() => startRequest(requestKey, unitRequest));

  const [primaryId, setPrimaryId] = useState<string>("");
  const [compareId, setCompareId] = useState<string>("");
  const [isCompareEnabled, setIsCompareEnabled] = useState<boolean>(true);
  const [primaryFilter, setPrimaryFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);
  const [compareFilter, setCompareFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);
  /** URL で指定されたが見つからなかった対象の名前 */
  const [notFound, setNotFound] = useState<ResolvedRequest["missing"]>({});

  // 1. URL の指定を、名前の一覧と照合する
  const isResolving = request.status === "resolving";
  useEffect(() => {
    if (!isResolving) return;
    let cancelled = false;
    fetchUnitIndex().then(({ index, dbError }) => {
      if (cancelled) return;
      setRequest((prev) => ({
        ...prev,
        status: "ready",
        resolved: dbError ? NOTHING_SPECIFIED : resolveRequest(index, prev.request),
        dbError,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [isResolving, request.key]);

  // 2. データ取得（URL の指定を照合している間は待つ。単位が変わったら、前の単位の応答は捨てる）
  const needsLoad = !isResolving && loaded?.level !== level;
  useEffect(() => {
    if (!needsLoad) return;
    let cancelled = false;
    loadUnits(level, mockData).then((result) => {
      if (!cancelled) setLoaded(result);
    });
    return () => {
      cancelled = true;
    };
  }, [needsLoad, level, mockData]);

  const resetFilters = () => {
    setPrimaryFilter(ALL_UNIVERSITIES);
    setCompareFilter(ALL_UNIVERSITIES);
  };

  /** 対象を選ぶ。指定がない（見つからない）ときは先頭の対象にする */
  const applySelection = (units: LoadedUnits, target: ResolvedRequest) => {
    const { list } = units;
    const primaryRecord = list.find((d) => d.id === target.primaryId) ?? list[0];
    setPrimaryId(primaryRecord.id);
    // 選択された対象の大学に合わせて大学フィルターを同期（リスト外リセットを防止）
    setPrimaryFilter(filterForTarget(primaryFilter, primaryRecord));

    if (withCompare) {
      // 比較対象の指定がないときは、基準と異なる大学のものを優先して初期選択
      const compareRecord =
        list.find((d) => d.id === target.compareId) ??
        list.find((d) => d.university_name !== primaryRecord.university_name) ??
        list[1] ??
        list[0];
      setCompareId(compareRecord.id);
      setCompareFilter(filterForTarget(compareFilter, compareRecord));
      if (target.compareId || target.missing.compare) setIsCompareEnabled(true);
    }
    // DB を読めずサンプルを表示しているときは、見つからないのが当然なので注意を出さない
    setNotFound(units.dbError ? {} : target.missing);
    setSelectedFor(units);
  };

  // 3. 対象の選択。URL またはデータが変わったときに1度だけ、レンダー中に state を調整する
  // （effect 内の setState による連鎖レンダーを避ける React 推奨のパターン）
  const current = loaded?.level === level ? loaded : null;
  const urlAction = decideUrlAction({
    isOwnPage,
    hasReturned: isAway,
    isSpecified: needsUnitIndex(unitRequest) || Boolean(unitRequest.level),
    isSameRequest: request.key === requestKey,
    isDone: request.status === "done",
  });
  if (isAway === isOwnPage) setIsAway(!isOwnPage);
  if (urlAction === "apply") {
    setRequest(startRequest(requestKey, unitRequest));
  } else if (urlAction === "keepSelection") {
    setRequest({ ...startRequest(requestKey, unitRequest), status: "done" });
    setNotFound({});
  } else if (request.status === "ready") {
    if (request.dbError && loaded?.dbError !== request.dbError) {
      // 名前の一覧を読めないときは、データを読めないときと同じくサンプルを表示する
      setLoaded({ level, list: mockData, dbError: request.dbError });
    } else if (request.resolved.level && request.resolved.level !== level) {
      setLevel(request.resolved.level);
      resetFilters();
    } else if (current && current.list.length > 0) {
      const target = current.dbError ? resolveRequest(buildUnitIndex(mockData, "department"), request.request) : request.resolved;
      applySelection(current, target);
      setRequest({ ...request, status: "done" });
    }
  } else if (request.status === "done" && current && current.list.length > 0 && selectedFor !== current) {
    applySelection(current, NOTHING_SPECIFIED);
  }

  /** 利用者が操作したら、まだ適用していない URL の指定は使わない */
  const finishRequest = () => setRequest((prev) => ({ ...prev, status: "done" }));

  // 単位の変更：大学フィルターも全大学に戻す
  const changeLevel = (next: HierarchyLevel) => {
    finishRequest();
    setNotFound({});
    setLevel(next);
    resetFilters();
  };

  const dataList = loaded?.list ?? NO_UNITS;

  // 大学一覧（フィルターの選択肢。先頭の「全ての大学」は univSelectProps が付ける）
  const universityNames = useMemo(
    () => Array.from(new Set(dataList.map((d) => d.university_name).filter(Boolean))),
    [dataList]
  );

  const primaryOptions = useMemo(
    () => filterByUniversity(dataList, primaryFilter, level),
    [dataList, primaryFilter, level]
  );
  const compareOptions = useMemo(
    () => filterByUniversity(dataList, compareFilter, level),
    [dataList, compareFilter, level]
  );

  const primary: UnitSelection = {
    id: primaryId,
    setId: (id) => {
      setPrimaryId(id);
      setNotFound((prev) => ({ ...prev, primary: undefined }));
    },
    univFilter: primaryFilter,
    // フィルター変更：選択中の対象が一覧から外れる場合は先頭を選ぶ
    setUnivFilter: (next) => {
      setPrimaryFilter(next);
      setPrimaryId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
      setNotFound((prev) => ({ ...prev, primary: undefined }));
    },
    options: primaryOptions,
  };
  const compare: UnitSelection = {
    id: compareId,
    setId: (id) => {
      setCompareId(id);
      setNotFound((prev) => ({ ...prev, compare: undefined }));
    },
    univFilter: compareFilter,
    setUnivFilter: (next) => {
      setCompareFilter(next);
      setCompareId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
      setNotFound((prev) => ({ ...prev, compare: undefined }));
    },
    options: compareOptions,
  };

  return {
    level,
    changeLevel,
    dataList,
    /** 照合中と、今の単位のデータを待っている間は true（対象と大学フィルターの選択欄を無効にする） */
    isLoading: isResolving || !current,
    dbError: loaded?.dbError ?? null,
    universityNames,
    primary,
    compare,
    isCompareEnabled,
    setIsCompareEnabled,
    notFound,
  };
}

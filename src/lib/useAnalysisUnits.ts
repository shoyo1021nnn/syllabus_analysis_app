import { useEffect, useMemo, useState } from "react";
import type { HierarchyLevel, SkillVectorDepartment, SkillVectorRecord } from "@/types/database";
import { DbErrorInfo, errorDetail } from "@/lib/dbError";
import { dropExcludedUnits } from "@/lib/excludedUnits";
import { fetchSkillVectors } from "@/lib/fetchSkillVectors";
import { getDepartmentName, getFacultyName } from "@/lib/recordFields";
import { isSupabaseConfigured } from "@/lib/supabase";
import { ALL_UNIVERSITIES, UnivFilterValue, filterByUniversity, filterForTarget, keepOrFirstId } from "@/lib/univFilter";

/** URL クエリで指定された対象 */
export interface UnitQuery {
  id?: string | null;
  dept?: string | null;
  univ?: string | null;
}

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
  primary: UnitQuery;
  /** 比較対象を持つ画面（レーダー）だけが渡す */
  compare?: UnitQuery;
}

function findByQuery(list: SkillVectorRecord[], query: UnitQuery): string {
  if (query.id && list.some((d) => d.id === query.id)) return query.id;
  if (!query.dept) return "";
  const found = list.find((item) => {
    const matches =
      getDepartmentName(item) === query.dept || getFacultyName(item) === query.dept || item.university_name === query.dept;
    return matches && (!query.univ || item.university_name === query.univ);
  });
  return found?.id ?? "";
}

/**
 * 分析5画面（類似度・レーダー・マクロ支援）に共通の、単位（学科・学部・大学）の切り替え、
 * データの読み込み、初期の対象の選択、大学フィルターをまとめた hook。
 */
export function useAnalysisUnits({ mockData, primary, compare }: UseAnalysisUnitsOptions) {
  const [level, setLevel] = useState<HierarchyLevel>("department");
  const [dataList, setDataList] = useState<SkillVectorRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dbError, setDbError] = useState<DbErrorInfo | null>(null);

  const [primaryId, setPrimaryId] = useState<string>("");
  const [compareId, setCompareId] = useState<string>("");
  const [isCompareEnabled, setIsCompareEnabled] = useState<boolean>(true);
  const [primaryFilter, setPrimaryFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);
  const [compareFilter, setCompareFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);

  // 1. データ取得
  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      if (!isSupabaseConfigured) {
        setDbError({ key: "notConfigured" });
        setDataList(mockData);
        setIsLoading(false);
        return;
      }

      try {
        const tableName = `skill_vector_${level}`;
        const { data, error } = await fetchSkillVectors(level);

        if (error) {
          console.error(`Failed to fetch from ${tableName}:`, error);
          setDbError({ key: "fetchFailed", params: { detail: error.message } });
          setDataList(mockData);
        } else if (!data || data.length === 0) {
          setDbError({ key: "tableEmpty", params: { table: tableName } });
          setDataList(mockData);
        } else {
          setDbError(null);
          // 実験用レコード（gpt-5.6-terra等）と、分析の対象にしない学科・学部を除外
          const validData = dropExcludedUnits(
            data.filter((d) => !d.university_name.includes("gpt-")),
            level
          );
          setDataList(validData.length > 0 ? validData : data);
        }
      } catch (err) {
        console.error("Error in fetching skill vectors:", err);
        setDbError({ key: "networkError", params: { detail: errorDetail(err) } });
        setDataList(mockData);
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, [level, mockData]);

  // 2. 初期の対象の設定（URL クエリ優先、または先頭要素）
  // データまたは URL クエリが変わったときに 1 度だけ、レンダー中に state を調整する
  // （effect 内の setState による連鎖レンダーを避ける React 推奨のパターン）
  const initKey = JSON.stringify([primary, compare]);
  const [appliedInit, setAppliedInit] = useState<{ data: SkillVectorRecord[]; key: string } | null>(null);
  if (dataList.length > 0 && (appliedInit?.data !== dataList || appliedInit.key !== initKey)) {
    setAppliedInit({ data: dataList, key: initKey });

    const nextPrimaryId = findByQuery(dataList, primary) || dataList[0].id;
    const primaryRecord = dataList.find((d) => d.id === nextPrimaryId);
    setPrimaryId(nextPrimaryId);
    // 選択された対象の大学に合わせて大学フィルターを同期（リスト外リセットを防止）
    setPrimaryFilter(filterForTarget(primaryFilter, primaryRecord));

    if (compare) {
      let nextCompareId = findByQuery(dataList, compare);
      if (nextCompareId) {
        setIsCompareEnabled(true);
      } else {
        // 比較対象がクエリにない場合は、基準と異なる大学のものを優先して初期選択
        const diffUniv = dataList.find((d) => d.university_name !== primaryRecord?.university_name);
        nextCompareId = diffUniv ? diffUniv.id : dataList[1]?.id || dataList[0].id;
      }
      setCompareId(nextCompareId);
      setCompareFilter(filterForTarget(compareFilter, dataList.find((d) => d.id === nextCompareId)));
    }
  }

  // 単位の変更：大学フィルターも全大学に戻す
  const changeLevel = (next: HierarchyLevel) => {
    setLevel(next);
    setPrimaryFilter(ALL_UNIVERSITIES);
    setCompareFilter(ALL_UNIVERSITIES);
  };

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

  const primarySelection: UnitSelection = {
    id: primaryId,
    setId: setPrimaryId,
    univFilter: primaryFilter,
    // フィルター変更：選択中の対象が一覧から外れる場合は先頭を選ぶ
    setUnivFilter: (next) => {
      setPrimaryFilter(next);
      setPrimaryId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
    },
    options: primaryOptions,
  };
  const compareSelection: UnitSelection = {
    id: compareId,
    setId: setCompareId,
    univFilter: compareFilter,
    setUnivFilter: (next) => {
      setCompareFilter(next);
      setCompareId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
    },
    options: compareOptions,
  };

  return {
    level,
    changeLevel,
    dataList,
    isLoading,
    dbError,
    universityNames,
    primary: primarySelection,
    compare: compareSelection,
    isCompareEnabled,
    setIsCompareEnabled,
  };
}

"use client";

import { useEffect, useState, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase';
import { fetchSkillVectors } from '@/lib/fetchSkillVectors';
import { 
  HierarchyLevel, 
  SkillVectorDepartment, 
  SkillVectorRecord
} from '@/types/database';
import { 
  getRadarIndicators, 
  KNOWLEDGE_SKILLS, 
  GENERAL_SKILLS, 
  combineVectors,
  getSkillName
} from '@/lib/vectorUtils';
import RadarChart, { RadarSeriesItem } from '@/components/charts/RadarChart';
import DualChartExportButton from '@/components/charts/DualChartExportButton';
import RadarLegend, { RadarLegendItem } from '@/components/charts/RadarLegend';
import BackButton from '@/components/BackButton';
import DatabaseErrorBanner from '@/components/DatabaseErrorBanner';
import { DbErrorInfo, errorDetail } from '@/lib/dbError';
import { useAnalyticsContext } from '@/context/AnalyticsContext';
import { useLanguage } from '@/context/LanguageContext';
import { 
  Radar as RadarIcon, 
  CheckSquare, 
  TrendingUp, 
  BookOpen,
} from 'lucide-react';
import { SearchableSelect } from '@/components/SearchableSelect';
import { ALL_UNIVERSITIES, UnivFilterValue, filterByUniversity, filterForTarget, keepOrFirstId, univSelectProps } from '@/lib/univFilter';
import AcademicUnitInfoButton from '@/components/AcademicUnitInfoButton';
import { getDepartmentName, getFacultyName } from '@/lib/recordFields';
import { dropExcludedUnits } from '@/lib/excludedUnits';
import { largestSkillDifferences, toSkillRatios } from '@/lib/skillRatio';

// Supabaseデータ未投入時のリアルなフォールバックサンプルデータ
const MOCK_DEPARTMENTS: SkillVectorDepartment[] = [
  {
    id: 'd1',
    university_name: '九州大学',
    faculty_name: '工学部',
    department_name: '電気情報工学科',
    subject_count: 199,
    knowledge_vector: [2.1, 0.8, 1.2, 3.4, 4.1, 15.2, 28.5, 24.3, 8.1, 1.0, 0.5, 0.8],
    general_vector:   [14.2, 22.5, 8.3, 4.1, 9.5, 18.2, 7.4, 11.3, 9.8, 19.1, 21.4, 8.2],
  },
  {
    id: 'd2',
    university_name: '九州大学',
    faculty_name: '文学部',
    department_name: '人文学科',
    subject_count: 145,
    knowledge_vector: [8.5, 32.1, 14.2, 18.4, 5.2, 1.1, 3.2, 0.5, 0.2, 0.8, 4.2, 2.1],
    general_vector:   [11.2, 18.4, 24.2, 16.5, 12.1, 9.3, 8.4, 12.1, 21.5, 6.2, 5.1, 6.4],
  },
  {
    id: 'd3',
    university_name: '九州大学',
    faculty_name: '法学部',
    department_name: '法学科',
    subject_count: 138,
    knowledge_vector: [3.2, 6.1, 1.2, 28.4, 34.2, 1.8, 2.5, 0.4, 0.1, 0.5, 5.2, 4.1],
    general_vector:   [12.1, 26.4, 11.2, 22.1, 14.2, 15.4, 9.1, 5.2, 18.4, 7.1, 6.2, 11.5],
  },
  {
    id: 'd4',
    university_name: '中部大学',
    faculty_name: '工学部',
    department_name: '情報工学科',
    subject_count: 93,
    knowledge_vector: [1.5, 0.5, 1.1, 2.8, 3.2, 12.4, 31.2, 21.8, 9.2, 0.5, 0.2, 0.5],
    general_vector:   [12.8, 20.4, 6.5, 3.2, 8.4, 16.5, 6.8, 10.5, 8.4, 22.1, 24.2, 7.1],
  },
  {
    id: 'd5',
    university_name: '中部大学',
    faculty_name: '人文学部',
    department_name: '日本語日本文化学科',
    subject_count: 102,
    knowledge_vector: [7.2, 35.4, 11.8, 15.2, 4.1, 0.8, 2.1, 0.2, 0.1, 0.4, 3.5, 1.8],
    general_vector:   [10.5, 16.2, 21.4, 14.8, 11.2, 8.1, 7.5, 11.8, 19.4, 5.8, 4.2, 5.5],
  },
  {
    id: 'd6',
    university_name: '中部大学',
    faculty_name: '経営情報学部',
    department_name: '経営総合学科',
    subject_count: 248,
    knowledge_vector: [2.5, 3.1, 1.8, 22.4, 38.5, 4.2, 14.5, 2.1, 0.8, 1.2, 3.8, 8.4],
    general_vector:   [16.2, 18.5, 9.4, 8.5, 12.4, 14.2, 11.8, 8.4, 15.2, 14.8, 12.1, 18.2],
  },
];

type ViewMode = 'split' | 'combined' | 'knowledge' | 'general';

/** 構成比の高い順の上位スキル（名前は表示言語） */
const getTopSkills = (vec: number[], skills: typeof KNOWLEDGE_SKILLS, language: 'ja' | 'en', count = 3) =>
  vec
    .map((val, idx) => ({ name: getSkillName(skills[idx]?.code || '', language), val }))
    .sort((a, b) => b.val - a.val)
    .slice(0, count);

function RadarChartContent() {
  const searchParams = useSearchParams();
  const queryPrimaryId = searchParams.get('primaryId');
  const queryCompareId = searchParams.get('compareId');
  const queryDept = searchParams.get('dept');
  const queryUniv = searchParams.get('univ');
  const queryPrimaryDept = searchParams.get('primaryDept');
  const queryPrimaryUniv = searchParams.get('primaryUniv');
  const queryCompareDept = searchParams.get('compareDept');
  const queryCompareUniv = searchParams.get('compareUniv');
  const { setAnalyticsContext } = useAnalyticsContext();
  const { language, t } = useLanguage();
  const allUnivLabel = t('common.allUniversities', '全ての大学');

  const [level, setLevel] = useState<HierarchyLevel>('department');
  const [dataList, setDataList] = useState<SkillVectorRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [, setIsUsingMock] = useState<boolean>(false);
  const [dbError, setDbError] = useState<DbErrorInfo | null>(null);

  // 対象1 (基準) & 対象2 (比較) の選択ID
  const [primaryId, setPrimaryId] = useState<string>('');
  const [isCompareEnabled, setIsCompareEnabled] = useState<boolean>(true);
  const [compareId, setCompareId] = useState<string>('');

  // 大学フィルター (基準・比較それぞれ)。値は ALL_UNIVERSITIES か大学名（表示ラベルは持たない）
  const [primaryUnivFilter, setPrimaryUnivFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);
  const [compareUnivFilter, setCompareUnivFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);

  // 表示モード & 正規化
  const [viewMode, setViewMode] = useState<ViewMode>('split');

  // スケール上限（ズーム倍率: auto | 100 | 50 | 35 | 25）
  const [scaleMode, setScaleMode] = useState<'auto' | '100' | '50' | '35' | '25'>('auto');

  // 1. データ取得
  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      if (!isSupabaseConfigured) {
        setDbError({ key: 'notConfigured' });
        setDataList(MOCK_DEPARTMENTS);
        setIsUsingMock(true);
        setIsLoading(false);
        return;
      }

      try {
        const tableName = `skill_vector_${level}`;
        const { data, error } = await fetchSkillVectors(level);

        if (error) {
          console.error(`Failed to fetch from ${tableName}:`, error);
          setDbError({ key: 'fetchFailed', params: { detail: error.message } });
          setDataList(MOCK_DEPARTMENTS);
          setIsUsingMock(true);
        } else if (!data || data.length === 0) {
          setDbError({ key: 'tableEmpty', params: { table: tableName } });
          setDataList(MOCK_DEPARTMENTS);
          setIsUsingMock(true);
        } else {
          setDbError(null);
          // 実験用レコード（gpt-5.6-terra等）と、分析の対象にしない学科・学部を除外
          const validData = dropExcludedUnits(
            (data as SkillVectorRecord[]).filter((d) => !d.university_name.includes('gpt-')),
            level
          );
          setDataList(validData.length > 0 ? validData : data);
          setIsUsingMock(false);
        }
      } catch (err) {
        console.error('Error in fetching skill vector:', err);
        setDbError({ key: 'networkError', params: { detail: errorDetail(err) } });
        setDataList(MOCK_DEPARTMENTS);
        setIsUsingMock(true);
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, [level]);

  // 2. 初期IDの設定（URLクエリ優先、または先頭要素）
  // データまたは URL クエリが変わったときに 1 度だけ、レンダー中に state を調整する
  // （effect 内の setState による連鎖レンダーを避ける React 推奨のパターン）
  const initKey = JSON.stringify([
    queryPrimaryId, queryCompareId, queryDept, queryUniv,
    queryPrimaryDept, queryPrimaryUniv, queryCompareDept, queryCompareUniv,
  ]);
  const [appliedInit, setAppliedInit] = useState<{ data: SkillVectorRecord[]; key: string } | null>(null);
  if (dataList.length > 0 && (appliedInit?.data !== dataList || appliedInit.key !== initKey)) {
    setAppliedInit({ data: dataList, key: initKey });

    // 1. 基準対象 (primary) の決定
    let targetPrimaryId = '';
    if (queryPrimaryId && dataList.some((d) => d.id === queryPrimaryId)) {
      targetPrimaryId = queryPrimaryId;
    } else {
      const pDept = queryPrimaryDept || queryDept;
      const pUniv = queryPrimaryUniv || queryUniv;
      if (pDept) {
        const found = dataList.find((item) => {
          const matchDept = getDepartmentName(item) === pDept || getFacultyName(item) === pDept || item.university_name === pDept;
          if (pUniv) return matchDept && item.university_name === pUniv;
          return matchDept;
        });
        if (found) targetPrimaryId = found.id;
      }
    }
    const finalPrimaryId = targetPrimaryId || dataList[0].id;
    setPrimaryId(finalPrimaryId);

    // 選択された基準対象の大学に合わせて大学フィルターを同期（リスト外リセットを防止）
    const pRecord = dataList.find((d) => d.id === finalPrimaryId);
    setPrimaryUnivFilter(filterForTarget(primaryUnivFilter, pRecord));

    // 2. 比較対象 (compare) の決定
    let targetCompareId = '';
    if (queryCompareId && dataList.some((d) => d.id === queryCompareId)) {
      targetCompareId = queryCompareId;
      setIsCompareEnabled(true);
    } else if (queryCompareDept) {
      const found = dataList.find((item) => {
        const matchDept = getDepartmentName(item) === queryCompareDept || getFacultyName(item) === queryCompareDept || item.university_name === queryCompareDept;
        if (queryCompareUniv) return matchDept && item.university_name === queryCompareUniv;
        return matchDept;
      });
      if (found) {
        targetCompareId = found.id;
        setIsCompareEnabled(true);
      }
    }

    if (!targetCompareId) {
      // 比較対象がクエリにない場合は、基準と異なる大学のものを優先して初期選択
      const diffUniv = dataList.find((d) => d.university_name !== pRecord?.university_name);
      targetCompareId = diffUniv ? diffUniv.id : dataList[1]?.id || dataList[0].id;
    }
    setCompareId(targetCompareId);

    // 選択された比較対象の大学に合わせて大学フィルターを同期
    setCompareUnivFilter(filterForTarget(compareUnivFilter, dataList.find((d) => d.id === targetCompareId)));
  }

  // レベル変更：大学フィルターも全大学に戻す（以前は effect で行っていた）
  const handleLevelChange = (next: HierarchyLevel) => {
    setLevel(next);
    setPrimaryUnivFilter(ALL_UNIVERSITIES);
    setCompareUnivFilter(ALL_UNIVERSITIES);
  };

  // 大学一覧（フィルターの選択肢。先頭の「全ての大学」は univSelectProps が付ける）
  const universityNames = useMemo(() => {
    const set = new Set<string>();
    dataList.forEach((d) => {
      if (d.university_name) set.add(d.university_name);
    });
    return Array.from(set);
  }, [dataList]);

  // 基準対象用の大学絞り込みリスト
  const filteredPrimaryList = useMemo(
    () => filterByUniversity(dataList, primaryUnivFilter, level),
    [dataList, level, primaryUnivFilter]
  );

  // 比較対象用の大学絞り込みリスト
  const filteredCompareList = useMemo(
    () => filterByUniversity(dataList, compareUnivFilter, level),
    [dataList, level, compareUnivFilter]
  );

  // 大学フィルター変更：選択中 ID がリスト外になる場合は先頭を選ぶ（以前は effect で行っていた）
  const handlePrimaryUnivFilterChange = (next: UnivFilterValue) => {
    setPrimaryUnivFilter(next);
    setPrimaryId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
  };
  const handleCompareUnivFilterChange = (next: UnivFilterValue) => {
    setCompareUnivFilter(next);
    setCompareId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
  };

  // 現在選択されているレコード
  const primaryRecord = useMemo(() => {
    return filteredPrimaryList.find((d) => d.id === primaryId) || dataList.find((d) => d.id === primaryId) || dataList[0];
  }, [filteredPrimaryList, dataList, primaryId]);

  const compareRecord = useMemo(() => {
    return filteredCompareList.find((d) => d.id === compareId) || dataList.find((d) => d.id === compareId) || dataList[1] || dataList[0];
  }, [filteredCompareList, dataList, compareId]);

  // レコード表示名フォーマッタ
  const formatLabel = (rec?: SkillVectorRecord) => {
    if (!rec) return '';
    const dept = getDepartmentName(rec);
    const fac = getFacultyName(rec);
    if (dept) return `【${rec.university_name}】 ${dept}`;
    if (fac) return `【${rec.university_name}】 ${fac}`;
    return `【${rec.university_name}】`;
  };

  // L1正規化を必ず適用するヘルパー (24次元は知識・汎用それぞれ総和100%)
  const toPercent = (vec: number[] = []) =>
    toSkillRatios(vec);

  // シリーズデータの生成
  // 分割表示: 知識12次元・汎用12次元をそれぞれL1正規化 (各総和100%)
  // 統合表示: 分割表示と同じ値を24軸に並べる (知識・汎用それぞれ総和100%)
  const primaryKVec = useMemo(() => toPercent(primaryRecord?.knowledge_vector), [primaryRecord]);
  const primaryGVec = useMemo(() => toPercent(primaryRecord?.general_vector), [primaryRecord]);
  const primaryAllVec = useMemo(
    () => toPercent(combineVectors(primaryRecord?.knowledge_vector || [], primaryRecord?.general_vector || [])),
    [primaryRecord]
  );

  const compareKVec = useMemo(() => toPercent(compareRecord?.knowledge_vector), [compareRecord]);
  const compareGVec = useMemo(() => toPercent(compareRecord?.general_vector), [compareRecord]);
  const compareAllVec = useMemo(
    () => toPercent(combineVectors(compareRecord?.knowledge_vector || [], compareRecord?.general_vector || [])),
    [compareRecord]
  );

  // スケール上限 (最大値) の自動計算 (Auto Fit)
  const computedMax = useMemo(() => {
    if (scaleMode !== 'auto') {
      return Number(scaleMode);
    }
    let values: number[] = [];
    if (viewMode === 'knowledge') {
      values = [...primaryKVec, ...(isCompareEnabled ? compareKVec : [])];
    } else if (viewMode === 'general') {
      values = [...primaryGVec, ...(isCompareEnabled ? compareGVec : [])];
    } else if (viewMode === 'combined') {
      values = [...primaryAllVec, ...(isCompareEnabled ? compareAllVec : [])];
    } else {
      // split: 知識・汎用両方の最大値
      values = [
        ...primaryKVec,
        ...primaryGVec,
        ...(isCompareEnabled ? [...compareKVec, ...compareGVec] : []),
      ];
    }
    const maxVal = values.length > 0 ? Math.max(...values, 5) : 30;
    if (maxVal <= 16) return 20;
    if (maxVal <= 22) return 25;
    if (maxVal <= 30) return 35;
    if (maxVal <= 42) return 50;
    if (maxVal <= 65) return 75;
    return 100;
  }, [scaleMode, viewMode, primaryKVec, primaryGVec, primaryAllVec, compareKVec, compareGVec, compareAllVec, isCompareEnabled]);

  // 各種インジケーター (軸) - スケール上限を動的適用
  const knowledgeIndicators = useMemo(() => getRadarIndicators('knowledge', { max: computedMax, language }), [computedMax, language]);
  const generalIndicators = useMemo(() => getRadarIndicators('general', { max: computedMax, language }), [computedMax, language]);
  const combinedIndicators = useMemo(() => getRadarIndicators('all', { max: computedMax, language }), [computedMax, language]);

  // EChartsへ渡すシリーズ配列
  const knowledgeSeries: RadarSeriesItem[] = useMemo(() => {
    const list: RadarSeriesItem[] = [
      {
        name: formatLabel(primaryRecord),
        value: primaryKVec,
        color: '#009688', // teal
      },
    ];
    if (isCompareEnabled && compareRecord && compareRecord.id !== primaryRecord?.id) {
      list.push({
        name: formatLabel(compareRecord),
        value: compareKVec,
        color: '#e0532b', // terracotta orange
      });
    }
    return list;
  }, [primaryRecord, compareRecord, primaryKVec, compareKVec, isCompareEnabled]);

  const generalSeries: RadarSeriesItem[] = useMemo(() => {
    const list: RadarSeriesItem[] = [
      {
        name: formatLabel(primaryRecord),
        value: primaryGVec,
        color: '#009688',
      },
    ];
    if (isCompareEnabled && compareRecord && compareRecord.id !== primaryRecord?.id) {
      list.push({
        name: formatLabel(compareRecord),
        value: compareGVec,
        color: '#e0532b',
      });
    }
    return list;
  }, [primaryRecord, compareRecord, primaryGVec, compareGVec, isCompareEnabled]);

  const combinedSeries: RadarSeriesItem[] = useMemo(() => {
    const list: RadarSeriesItem[] = [
      {
        name: formatLabel(primaryRecord),
        value: primaryAllVec,
        color: '#009688',
      },
    ];
    if (isCompareEnabled && compareRecord && compareRecord.id !== primaryRecord?.id) {
      list.push({
        name: formatLabel(compareRecord),
        value: compareAllVec,
        color: '#e0532b',
      });
    }
    return list;
  }, [primaryRecord, compareRecord, primaryAllVec, compareAllVec, isCompareEnabled]);

  // グラフ共通の凡例アイテム
  const legendItems: RadarLegendItem[] = useMemo(() => {
    if (!primaryRecord) return [];
    const list: RadarLegendItem[] = [
      {
        name: formatLabel(primaryRecord),
        color: '#009688',
        subLabel: t('charts.radar.baseTarget'),
      },
    ];
    if (isCompareEnabled && compareRecord && compareRecord.id !== primaryRecord.id) {
      list.push({
        name: formatLabel(compareRecord),
        color: '#e0532b',
        subLabel: t('charts.radar.compareTarget'),
      });
    }
    return list;
  }, [primaryRecord, compareRecord, isCompareEnabled, t]);

  // Topスキル算出ヘルパー
  const primaryTopK = useMemo(() => getTopSkills(primaryKVec, KNOWLEDGE_SKILLS, language, 3), [primaryKVec, language]);
  const primaryTopG = useMemo(() => getTopSkills(primaryGVec, GENERAL_SKILLS, language, 3), [primaryGVec, language]);
  const compareTopK = useMemo(() => getTopSkills(compareKVec, KNOWLEDGE_SKILLS, language, 3), [compareKVec, language]);
  const compareTopG = useMemo(() => getTopSkills(compareGVec, GENERAL_SKILLS, language, 3), [compareGVec, language]);

  // AIエージェントへのコンテキスト用（より多面的な特徴分析のためTop 5を提供）
  const primaryTopK5 = useMemo(() => getTopSkills(primaryKVec, KNOWLEDGE_SKILLS, language, 5), [primaryKVec, language]);
  const primaryTopG5 = useMemo(() => getTopSkills(primaryGVec, GENERAL_SKILLS, language, 5), [primaryGVec, language]);
  const compareTopK5 = useMemo(() => getTopSkills(compareKVec, KNOWLEDGE_SKILLS, language, 5), [compareKVec, language]);
  const compareTopG5 = useMemo(() => getTopSkills(compareGVec, GENERAL_SKILLS, language, 5), [compareGVec, language]);

  // 24スキルすべての構成比の差（上位5件）。AI が上位スキルの一覧から差を計算して誤らないように、計算済みの値を渡す
  const largestDifferences = useMemo(
    () => largestSkillDifferences([...primaryKVec, ...primaryGVec], [...compareKVec, ...compareGVec], language),
    [primaryKVec, primaryGVec, compareKVec, compareGVec, language]
  );

  // AIエージェントへの画面コンテキスト共有
  useEffect(() => {
    if (!primaryRecord) return;
    const isEn = language === 'en';

    const primaryName = formatLabel(primaryRecord);
    const compareName = isCompareEnabled && compareRecord && compareRecord.id !== primaryRecord.id
      ? formatLabel(compareRecord)
      : null;

    const presets: string[] = [];
    if (compareName) {
      if (isEn) {
        presets.push(`What is the greatest curricular difference between "${primaryName}" and "${compareName}"?`);
        presets.push(`Analyze the common strengths shared between these two departments.`);
      } else {
        presets.push(`「${primaryName}」と「${compareName}」の最大の違いは何ですか？`);
        presets.push(`2つの学科で共通している強みスキルを分析して`);
      }
    } else {
      if (isEn) {
        presets.push(`Summarize the characteristics and key strengths of skill balance for "${primaryName}".`);
        presets.push(`Suggest courses that would help supplement weak skill domains for "${primaryName}".`);
      } else {
        presets.push(`「${primaryName}」のスキルバランスの特徴と強みを要約して`);
        presets.push(`「${primaryName}」で不足しているスキル領域を補う科目の提案をして`);
      }
    }
    if (isEn) {
      presets.push(`What is the educational assessment regarding the balance between Knowledge (A) and Generic (B) skills?`);
      presets.push(`What concrete action plans can you recommend for curriculum reform?`);
    } else {
      presets.push(`知識スキル(A群)と汎用スキル(B群)のバランスについての教育的評価は？`);
      presets.push(`カリキュラム改善のための具体的なアクションプランは？`);
    }

    setAnalyticsContext({
      pageTitle: t('analytics.radar.pageTitle', 'スキルレーダーチャート'),
      pagePath: '/analytics/radar_chart',
      primaryTarget: primaryName,
      compareTarget: compareName || undefined,
      summaryText: isEn
        ? `${primaryName} syllabus skill analysis (${compareName ? `vs ${compareName}` : 'Solo view'})`
        : `${primaryName} のシラバススキル分析（${compareName ? `vs ${compareName}` : '単体表示'}）`,
      details: {
        viewMode,
        normalization: isEn ? 'L1 Normalization (Knowledge and Generic each total 100%)' : 'L1正規化（知識・汎用それぞれ合計100%の構成比率）',
        primary: {
          name: primaryName,
          subjectCount: primaryRecord.subject_count,
          topKnowledge: primaryTopK5.map((s) => `${s.name}: ${s.val}%`),
          topGeneral: primaryTopG5.map((s) => `${s.name}: ${s.val}%`),
        },
        ...(compareName && compareRecord
          ? {
              compare: {
                name: compareName,
                subjectCount: compareRecord.subject_count,
                topKnowledge: compareTopK5.map((s) => `${s.name}: ${s.val}%`),
                topGeneral: compareTopG5.map((s) => `${s.name}: ${s.val}%`),
              },
              // 全24スキルを比べて、差が大きい順に並べたもの（rank 1 が最大の差）
              largestDifferences: largestDifferences.map((d) => ({
                rank: d.rank,
                skill: `${d.code} ${d.name}`,
                primary: `${d.primary}%`,
                compare: `${d.compare}%`,
                differencePoints: d.points,
                higher: d.higher === 'primary' ? primaryName : compareName,
              })),
            }
          : {}),
      },
      presetQuestions: presets,
    });
  }, [
    primaryRecord,
    compareRecord,
    isCompareEnabled,
    viewMode,
    primaryTopK5,
    primaryTopG5,
    compareTopK5,
    compareTopG5,
    largestDifferences,
    setAnalyticsContext,
    language,
    t,
  ]);

  return (
    <div className="w-full h-full flex flex-col p-6 space-y-5 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      {/* ナビゲーション戻るボタン */}
      <div className="flex items-center">
        <BackButton label={t('common.backToMenu', '分析メニューに戻る')} fallbackHref="/analytics" />
      </div>

      {/* ページタイトル & 概要 */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 rounded-lg">
            <RadarIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">
              {t('analytics.radar.heading', 'スキルレーダーチャート分析')}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('analytics.radar.subtitle', 'シラバスから抽出した知識関連スキル(12項目)と汎用スキル(12項目)のバランスを比較・可視化します')}
            </p>
          </div>
        </div>
      </div>

      {/* データベース接続エラー時の警告バナー */}
      {dbError && (
        <DatabaseErrorBanner error={dbError} />
      )}

      {/* コントロールパネル */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
        {/* レベル・表示モードの切り替え */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            {/* 階層レベル切り替え */}
            <div className="flex items-center space-x-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('analytics.radar.levelLabel', '階層:')}</span>
              <select
                value={level}
                onChange={(e) => handleLevelChange(e.target.value as HierarchyLevel)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value="department">{t('common.departmentLevel', '学科レベル')}</option>
                <option value="faculty">{t('common.facultyLevel', '学部レベル')}</option>
                <option value="university">{t('common.universityLevel', '大学レベル')}</option>
              </select>
            </div>

            {/* 表示モード */}
            <div className="flex items-center space-x-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('analytics.radar.viewModeLabel', '表示形式:')}</span>
              <select
                value={viewMode}
                onChange={(e) => setViewMode(e.target.value as ViewMode)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value="split">{t('analytics.radar.split', '知識・汎用 2分割 (12角形×2)')}</option>
                <option value="combined">{t('analytics.radar.combined', '統合表示 (24角形)')}</option>
                <option value="knowledge">{t('analytics.radar.knowledgeOnly', '知識関連スキルのみ (12角形)')}</option>
                <option value="general">{t('analytics.radar.generalOnly', '汎用スキルのみ (12角形)')}</option>
              </select>
            </div>

            {/* スケール上限 (ズーム) */}
            <div className="flex items-center space-x-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('analytics.radar.scaleLabel', 'スケール:')}</span>
              <select
                value={scaleMode}
                onChange={(e) => setScaleMode(e.target.value as typeof scaleMode)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value="auto">{t('analytics.radar.scaleAuto', '自動最適化 (フィット)')}</option>
                <option value="100">{t('analytics.radar.scale100', '100% (全体比率)')}</option>
                <option value="50">{t('analytics.radar.scale50', '50% (中倍率 2x)')}</option>
                <option value="35">{t('analytics.radar.scale35', '35% (高倍率 2.8x)')}</option>
                <option value="25">{t('analytics.radar.scale25', '25% (超高倍率 4x)')}</option>
              </select>
            </div>

            {/* 比較ON/OFF（比較OFFのときもここから戻せるよう、常に表示する） */}
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer select-none text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-full border border-orange-200 dark:border-orange-800 hover:bg-orange-50 dark:hover:bg-orange-950/60 transition shadow-2xs">
              <input
                type="checkbox"
                checked={isCompareEnabled}
                onChange={(e) => setIsCompareEnabled(e.target.checked)}
                className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 rounded border-orange-300 dark:border-orange-800 focus:ring-orange-500 cursor-pointer"
              />
              <span>{isCompareEnabled ? t('analytics.radar.compareModeOn', '比較ON') : t('analytics.radar.compareModeOff', '比較OFF')}</span>
            </label>
          </div>
        </div>

        {/* 対象選択 (基準 vs 比較)
            見出し行が片方だけ折り返しても左右の選択欄の高さが揃うよう、比較ONのときは選択欄をカードの下端に寄せる。
            比較OFFのときは右のカードのほうが高くなり、基準対象カードの見出しと選択欄の間が空くため寄せない。 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 対象 1 (基準: 青緑/ティール) */}
          <div className="p-3.5 rounded-lg bg-teal-50/40 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 flex flex-col space-y-2.5">
            {/* 基準対象用 大学フィルター (学部・学科時) */}
            {level !== 'university' && universityNames.length > 0 && (
              <div className="pb-2 border-b border-teal-200/60 dark:border-teal-800">
                <SearchableSelect
                  label={t('analytics.radar.univFilterPrimary', '大学絞り込み (基準):')}
                  {...univSelectProps(universityNames, primaryUnivFilter, allUnivLabel, handlePrimaryUnivFilterChange)}
                  placeholder={t('analytics.radar.searchUniv', '大学名を検索・選択...')}
                  colorScheme="teal"
                />
              </div>
            )}

            <div className="flex-1 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
                <span className="text-xs font-bold text-teal-800 dark:text-teal-200 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span>
                  {t('analytics.radar.primaryTarget', '基準対象 (青緑)')}
                </span>
                {primaryRecord && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-teal-700 dark:text-teal-300 font-medium flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5" /> {t('common.subjectCount', '科目数')}: {primaryRecord.subject_count}
                    </span>
                    <AcademicUnitInfoButton
                      target={{
                        id: primaryRecord.id,
                        universityName: primaryRecord.university_name,
                        facultyName: getFacultyName(primaryRecord),
                        departmentName: getDepartmentName(primaryRecord),
                        subjectCount: primaryRecord.subject_count,
                        websiteUrl: primaryRecord.website_url,
                        level,
                        knowledgeVector: primaryRecord.knowledge_vector,
                        generalVector: primaryRecord.general_vector,
                      }}
                      variant="badge"
                      size="2xs"
                    />
                  </div>
                )}
              </div>
              <select
                value={primaryId}
                onChange={(e) => setPrimaryId(e.target.value)}
                disabled={isLoading || filteredPrimaryList.length === 0}
                className={`w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none shadow-sm ${isCompareEnabled ? 'mt-auto' : ''}`}
              >
                {filteredPrimaryList.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatLabel(item)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 対象 2 (比較: 橙/テラコッタオレンジ)。比較ONのときは基準対象カードと同じ配置にする */}
          <div className={`p-3.5 rounded-lg border transition flex flex-col space-y-2.5 ${isCompareEnabled ? 'bg-orange-50/40 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800' : 'bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'}`}>
            {isCompareEnabled ? (
              <>
                {/* 比較対象用 大学フィルター (学部・学科時) */}
                {level !== 'university' && universityNames.length > 0 && (
                  <div className="pb-2 border-b border-orange-200/60 dark:border-orange-800">
                    <SearchableSelect
                      label={t('analytics.radar.univFilterCompare', '大学絞り込み (比較):')}
                      {...univSelectProps(universityNames, compareUnivFilter, allUnivLabel, handleCompareUnivFilterChange)}
                      placeholder={t('analytics.radar.searchUniv', '大学名を検索・選択...')}
                      colorScheme="orange"
                    />
                  </div>
                )}

                <div className="flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
                    <span className="text-xs font-bold text-orange-800 dark:text-orange-200 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-orange-500"></span>
                      {t('analytics.radar.compareTarget', '比較対象 (橙)')}
                    </span>
                    {compareRecord && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-orange-700 dark:text-orange-300 font-medium flex items-center gap-1">
                          <BookOpen className="w-3.5 h-3.5" /> {t('common.subjectCount', '科目数')}: {compareRecord.subject_count}
                        </span>
                        <AcademicUnitInfoButton
                          target={{
                            id: compareRecord.id,
                            universityName: compareRecord.university_name,
                            facultyName: getFacultyName(compareRecord),
                            departmentName: getDepartmentName(compareRecord),
                            subjectCount: compareRecord.subject_count,
                            websiteUrl: compareRecord.website_url,
                            level,
                            knowledgeVector: compareRecord.knowledge_vector,
                            generalVector: compareRecord.general_vector,
                          }}
                          variant="badge"
                          size="2xs"
                        />
                      </div>
                    )}
                  </div>
                  <select
                    value={compareId}
                    onChange={(e) => setCompareId(e.target.value)}
                    disabled={isLoading || filteredCompareList.length === 0}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none shadow-sm mt-auto disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400"
                  >
                    {filteredCompareList.map((item) => (
                      <option key={item.id} value={item.id}>
                        {formatLabel(item)}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs font-bold text-orange-800 dark:text-orange-200 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-500"></span>
                  {t('analytics.radar.compareTarget', '比較対象 (橙)')}
                </span>

                {/* 比較無効時のガイダンス */}
                <div className="py-4 px-3 text-center rounded-lg border border-dashed border-orange-300/80 dark:border-orange-800 bg-white/80 dark:bg-slate-900/80 flex flex-col items-center justify-center gap-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                    {t('analytics.radar.compareDisabledNotice', '現在は基準対象のみの「単体表示」です')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsCompareEnabled(true)}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    {t('analytics.radar.enableCompareBtn', '比較対象を追加して比較する')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* レーダーチャート描画エリア */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm grow shrink-0 basis-auto min-h-[550px] flex flex-col">
        {isLoading ? (
          <div className="flex-1 flex items-center justify-center text-slate-400">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600 mr-2" />
            {t('common.loading', 'データを読み込み中...')}
          </div>
        ) : (
          <>
            {viewMode === 'split' && (
              <>
                <div className="flex justify-end mb-2">
                  <DualChartExportButton
                    chart1={{
                      title: t('charts.radar.knowledgeTitle'),
                      indicators: knowledgeIndicators,
                      seriesData: knowledgeSeries,
                    }}
                    chart2={{
                      title: t('charts.radar.generalTitle'),
                      indicators: generalIndicators,
                      seriesData: generalSeries,
                    }}
                    mainTitle={`${primaryRecord ? formatLabel(primaryRecord) : ''}${isCompareEnabled && compareRecord ? ` vs ${formatLabel(compareRecord)}` : ''} ${t('analytics.radar.exportTitle', 'レーダーチャート分析')}`}
                    filename={`radar_chart_${primaryRecord ? formatLabel(primaryRecord) : ''}${isCompareEnabled && compareRecord ? `_vs_${formatLabel(compareRecord)}` : ''}.png`}
                  />
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 min-h-[480px]">
                {/* 知識関連スキル (左) */}
                <div className="flex flex-col border border-slate-100 dark:border-slate-800 rounded-xl p-3 bg-slate-50/20 dark:bg-slate-800/40 shadow-2xs">
                  <RadarChart
                    title={t('charts.radar.knowledgeTitle')}
                    indicators={knowledgeIndicators}
                    seriesData={knowledgeSeries}
                    height={460}
                    showLegend={false}
                  />
                </div>
                {/* 汎用スキル (右) */}
                <div className="flex flex-col border border-slate-100 dark:border-slate-800 rounded-xl p-3 bg-slate-50/20 dark:bg-slate-800/40 shadow-2xs">
                  <RadarChart
                    title={t('charts.radar.generalTitle')}
                    indicators={generalIndicators}
                    seriesData={generalSeries}
                    height={460}
                    showLegend={false}
                  />
                </div>
              </div>
            </>
          )}

            {viewMode === 'combined' && (
              <div className="flex-1 min-h-[520px] flex flex-col justify-center">
                <RadarChart
                  title={t('charts.radar.combinedTitle')}
                  indicators={combinedIndicators}
                  seriesData={combinedSeries}
                  height={520}
                  showLegend={false}
                />
              </div>
            )}

            {viewMode === 'knowledge' && (
              <div className="flex-1 min-h-[500px]">
                <RadarChart
                  title={t('charts.radar.knowledgeTitle')}
                  indicators={knowledgeIndicators}
                  seriesData={knowledgeSeries}
                  height={500}
                  showLegend={false}
                />
              </div>
            )}

            {viewMode === 'general' && (
              <div className="flex-1 min-h-[500px]">
                <RadarChart
                  title={t('charts.radar.generalTitle')}
                  indicators={generalIndicators}
                  seriesData={generalSeries}
                  height={500}
                  showLegend={false}
                />
              </div>
            )}

            {/* グラフ共通の凡例（中央に1つだけ大きめに表示） */}
            <div className="pt-3 pb-1 border-t border-slate-100 dark:border-slate-800">
              <RadarLegend items={legendItems} />
            </div>
          </>
        )}
      </div>

      {/* スキルサマリーカード */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 基準対象 Topスキル */}
        {primaryRecord && (
          <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-teal-200 dark:border-teal-800 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold text-teal-800 dark:text-teal-200 mb-2">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span>
                <span>{formatLabel(primaryRecord)} {t('analytics.radar.strengthsOf', 'の強み・特徴')}</span>
              </div>
              <AcademicUnitInfoButton
                target={{
                  id: primaryRecord.id,
                  universityName: primaryRecord.university_name,
                  facultyName: getFacultyName(primaryRecord),
                  departmentName: getDepartmentName(primaryRecord),
                  subjectCount: primaryRecord.subject_count,
                  websiteUrl: primaryRecord.website_url,
                  level,
                  knowledgeVector: primaryRecord.knowledge_vector,
                  generalVector: primaryRecord.general_vector,
                }}
                variant="icon"
                size="xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" /> {t('analytics.radar.knowledgeTop3', '知識スキル Top 3')}
                </div>
                {primaryTopK.map((s, i) => (
                  <div key={i} className="flex justify-between text-slate-700 dark:text-slate-200 py-0.5">
                    <span>{i + 1}. {s.name}</span>
                    <span className="font-semibold text-teal-600 dark:text-teal-400">{s.val.toFixed(1)}%</span>
                  </div>
                ))}
              </div>

              <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" /> {t('analytics.radar.generalTop3', '汎用スキル Top 3')}
                </div>
                {primaryTopG.map((s, i) => (
                  <div key={i} className="flex justify-between text-slate-700 dark:text-slate-200 py-0.5">
                    <span>{i + 1}. {s.name}</span>
                    <span className="font-semibold text-teal-600 dark:text-teal-400">{s.val.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 比較対象 Topスキル */}
        {isCompareEnabled && compareRecord && (
          <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-orange-200 dark:border-orange-800 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold text-orange-800 dark:text-orange-200 mb-2">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-600"></span>
                <span>{formatLabel(compareRecord)} {t('analytics.radar.strengthsOf', 'の強み・特徴')}</span>
              </div>
              <AcademicUnitInfoButton
                target={{
                  id: compareRecord.id,
                  universityName: compareRecord.university_name,
                  facultyName: getFacultyName(compareRecord),
                  departmentName: getDepartmentName(compareRecord),
                  subjectCount: compareRecord.subject_count,
                  websiteUrl: compareRecord.website_url,
                  level,
                  knowledgeVector: compareRecord.knowledge_vector,
                  generalVector: compareRecord.general_vector,
                }}
                variant="icon"
                size="xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" /> {t('analytics.radar.knowledgeTop3', '知識スキル Top 3')}
                </div>
                {compareTopK.map((s, i) => (
                  <div key={i} className="flex justify-between text-slate-700 dark:text-slate-200 py-0.5">
                    <span>{i + 1}. {s.name}</span>
                    <span className="font-semibold text-orange-600 dark:text-orange-400">{s.val.toFixed(1)}%</span>
                  </div>
                ))}
              </div>

              <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" /> {t('analytics.radar.generalTop3', '汎用スキル Top 3')}
                </div>
                {compareTopG.map((s, i) => (
                  <div key={i} className="flex justify-between text-slate-700 dark:text-slate-200 py-0.5">
                    <span>{i + 1}. {s.name}</span>
                    <span className="font-semibold text-orange-600 dark:text-orange-400">{s.val.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function RadarChartPage() {
  return (
    <Suspense fallback={
      <div className="w-full h-full flex items-center justify-center bg-slate-50 dark:bg-slate-800">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    }>
      <RadarChartContent />
    </Suspense>
  );
}

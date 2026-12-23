"use client";

import { useEffect, useState, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { 
  HierarchyLevel, 
  MetricType, 
  NormalizationType, 
  SkillVectorDepartment, 
  SkillVectorRecord 
} from '@/types/database';
import { 
  calculateSkillComplementation, 
  ComplementationApproach, 
  elementwiseMax, 
  getRadarIndicators, 
  normalizeL1, 
  SkillComplementationItem 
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
  Compass, 
  CheckCircle2, 
  BarChart2, 
  Filter, 
  GraduationCap, 
  Sparkles, 
  Layers,
  Radar,
} from 'lucide-react';
import { SearchableSelect } from '@/components/SearchableSelect';
import { ALL_UNIVERSITIES, UnivFilterValue, filterByUniversity, filterForTarget, keepOrFirstId, univSelectProps } from '@/lib/univFilter';
import AcademicUnitInfoButton from '@/components/AcademicUnitInfoButton';
import { getDepartmentName, getFacultyName } from '@/lib/recordFields';
import { dropExcludedFaculties } from '@/lib/excludedUnits';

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
    faculty_name: '工学部',
    department_name: '機械航空工学科',
    subject_count: 113,
    knowledge_vector: [1.8, 0.5, 0.8, 2.5, 3.8, 18.4, 15.2, 32.1, 12.4, 0.8, 0.2, 0.4],
    general_vector:   [15.1, 24.2, 7.1, 3.8, 8.4, 19.5, 8.1, 12.4, 8.2, 16.5, 18.2, 9.1],
  },
  {
    id: 'd3',
    university_name: '九州大学',
    faculty_name: '文学部',
    department_name: '人文学科',
    subject_count: 145,
    knowledge_vector: [8.5, 32.1, 14.2, 18.4, 5.2, 1.1, 3.2, 0.5, 0.2, 0.8, 4.2, 2.1],
    general_vector:   [11.2, 18.4, 24.2, 16.5, 12.1, 9.3, 8.4, 12.1, 21.5, 6.2, 5.1, 6.4],
  },
  {
    id: 'd4',
    university_name: '九州大学',
    faculty_name: '法学部',
    department_name: '法学科',
    subject_count: 138,
    knowledge_vector: [3.2, 6.1, 1.2, 28.4, 34.2, 1.8, 2.5, 0.4, 0.1, 0.5, 5.2, 4.1],
    general_vector:   [12.1, 26.4, 11.2, 22.1, 14.2, 15.4, 9.1, 5.2, 18.4, 7.1, 6.2, 11.5],
  },
  {
    id: 'd5',
    university_name: '中部大学',
    faculty_name: '工学部',
    department_name: '情報工学科',
    subject_count: 93,
    knowledge_vector: [1.5, 0.5, 1.1, 2.8, 3.2, 12.4, 31.2, 21.8, 9.2, 0.5, 0.2, 0.5],
    general_vector:   [12.8, 20.4, 6.5, 3.2, 8.4, 16.5, 6.8, 10.5, 8.4, 22.1, 24.2, 7.1],
  },
  {
    id: 'd6',
    university_name: '中部大学',
    faculty_name: '工学部',
    department_name: '機械工学科',
    subject_count: 93,
    knowledge_vector: [1.2, 0.4, 0.5, 2.1, 2.8, 16.8, 14.2, 34.5, 14.1, 0.4, 0.1, 0.2],
    general_vector:   [14.5, 21.8, 5.8, 3.5, 7.8, 18.1, 7.5, 11.2, 7.9, 15.2, 17.5, 8.4],
  },
  {
    id: 'd7',
    university_name: '中部大学',
    faculty_name: '人文学部',
    department_name: '日本語日本文化学科',
    subject_count: 102,
    knowledge_vector: [7.2, 35.4, 11.8, 15.2, 4.1, 0.8, 2.1, 0.2, 0.1, 0.4, 3.5, 1.8],
    general_vector:   [10.5, 16.2, 21.4, 14.8, 11.2, 8.1, 7.5, 11.8, 19.4, 5.8, 4.2, 5.5],
  },
  {
    id: 'd8',
    university_name: '中部大学',
    faculty_name: '経営情報学部',
    department_name: '経営総合学科',
    subject_count: 248,
    knowledge_vector: [2.5, 3.1, 1.8, 22.4, 38.5, 4.2, 14.5, 2.1, 0.8, 1.2, 3.8, 8.4],
    general_vector:   [16.2, 18.5, 9.4, 8.5, 12.4, 14.2, 11.8, 8.4, 15.2, 14.8, 12.1, 18.2],
  },
  {
    id: 'd9',
    university_name: '九州大学',
    faculty_name: '経済学部',
    department_name: '経済工学科',
    subject_count: 156,
    knowledge_vector: [1.8, 2.4, 1.1, 25.1, 32.4, 14.2, 18.5, 1.5, 0.4, 0.8, 2.1, 6.2],
    general_vector:   [15.1, 25.1, 10.2, 9.2, 11.8, 17.5, 10.2, 9.1, 14.1, 18.2, 15.4, 14.2],
  },
  {
    id: 'd10',
    university_name: '中部大学',
    faculty_name: '応用生物学部',
    department_name: '応用生物化学科',
    subject_count: 87,
    knowledge_vector: [1.1, 0.8, 0.5, 2.1, 1.8, 28.5, 4.5, 6.8, 5.2, 26.4, 8.5, 1.2],
    general_vector:   [13.8, 19.5, 7.4, 6.2, 9.1, 17.2, 8.4, 14.1, 9.2, 12.4, 11.5, 8.1],
  },
];

type TargetFilter = 'all' | 'same' | 'diff';

function SkillComplementationContent() {
  const searchParams = useSearchParams();
  const queryId = searchParams.get('id') || searchParams.get('primaryId') || searchParams.get('targetId');
  const queryDept = searchParams.get('dept') || searchParams.get('primaryDept');
  const queryUniv = searchParams.get('univ') || searchParams.get('primaryUniv');
  const { setAnalyticsContext } = useAnalyticsContext();
  const { language, t } = useLanguage();

  const [level, setLevel] = useState<HierarchyLevel>('department');
  const [dataList, setDataList] = useState<SkillVectorRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [, setIsUsingMock] = useState<boolean>(false);
  const [dbError, setDbError] = useState<DbErrorInfo | null>(null);

  // 基準対象
  const [targetId, setTargetId] = useState<string>('');

  // 選択中の比較パートナー（初期値はランキング1位）
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');

  // 探索パラメータ
  const [approach, setApproach] = useState<ComplementationApproach>('synergy');
  const [metric, setMetric] = useState<MetricType>('cosine');
  const [normalization] = useState<NormalizationType>('l1');
  const [filterUniversity, setFilterUniversity] = useState<TargetFilter>('all');

  // データ取得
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
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .order('university_name', { ascending: true });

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
          // 実験用レコード（gpt-5.6-terra等）と、学部の単位で比べない科目群を除外
          const validData = dropExcludedFaculties(
            (data as SkillVectorRecord[]).filter((d) => !d.university_name.includes('gpt-')),
            level
          );
          setDataList(validData.length > 0 ? validData : data);
          setIsUsingMock(false);
        }
      } catch (err) {
        console.error('Error fetching data:', err);
        setDbError({ key: 'networkError', params: { detail: errorDetail(err) } });
        setDataList(MOCK_DEPARTMENTS);
        setIsUsingMock(true);
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, [level]);

  // 初期ターゲット設定
  const allUnivLabel = t('common.allUniversities', '全ての大学');

  // 大学フィルター (学部・学科レベル時)。値は ALL_UNIVERSITIES か大学名（表示ラベルは持たない）
  const [selectedUnivFilter, setSelectedUnivFilter] = useState<UnivFilterValue>(ALL_UNIVERSITIES);

  // 初期の基準対象（URL クエリ優先、または先頭要素）
  // データまたは URL クエリが変わったときに 1 度だけ、レンダー中に state を調整する
  // （effect 内の setState による連鎖レンダーを避ける React 推奨のパターン）
  const initKey = JSON.stringify([queryId, queryDept, queryUniv]);
  const [appliedInit, setAppliedInit] = useState<{ data: SkillVectorRecord[]; key: string } | null>(null);
  if (dataList.length > 0 && (appliedInit?.data !== dataList || appliedInit.key !== initKey)) {
    setAppliedInit({ data: dataList, key: initKey });
    let matchedId = '';
    if (queryId && dataList.some((d) => d.id === queryId)) {
      matchedId = queryId;
    } else if (queryDept) {
      const found = dataList.find((item) => {
        const mDept = getDepartmentName(item) === queryDept || getFacultyName(item) === queryDept || item.university_name === queryDept;
        if (queryUniv) return mDept && item.university_name === queryUniv;
        return mDept;
      });
      if (found) matchedId = found.id;
    }
    const finalId = matchedId || dataList[0].id;
    setTargetId(finalId);

    // 選択された基準対象の大学に合わせて大学フィルターを同期
    setSelectedUnivFilter(filterForTarget(selectedUnivFilter, dataList.find((d) => d.id === finalId)));
  }

  // レベル変更：大学フィルターも全大学に戻す（以前は effect で行っていた）
  const handleLevelChange = (next: HierarchyLevel) => {
    setLevel(next);
    setSelectedUnivFilter(ALL_UNIVERSITIES);
  };

  // 大学一覧（フィルターの選択肢。先頭の「全ての大学」は univSelectProps が付ける）
  const universityNames = useMemo(() => {
    const set = new Set<string>();
    dataList.forEach((d) => {
      if (d.university_name) set.add(d.university_name);
    });
    return Array.from(set);
  }, [dataList]);

  // 大学フィルター適用後の基準選択肢
  const filteredDataList = useMemo(
    () => filterByUniversity(dataList, selectedUnivFilter, level),
    [dataList, level, selectedUnivFilter]
  );

  // 大学フィルター変更：選択中の基準が一覧から外れる場合は先頭を選ぶ（以前は effect で行っていた）
  const handleUnivFilterChange = (next: UnivFilterValue) => {
    setSelectedUnivFilter(next);
    setTargetId((prev) => keepOrFirstId(filterByUniversity(dataList, next, level), prev));
  };

  const targetRecord = useMemo(() => {
    return filteredDataList.find((d) => d.id === targetId) || filteredDataList[0] || dataList[0];
  }, [filteredDataList, dataList, targetId]);

  const formatLabel = (rec?: SkillVectorRecord) => {
    if (!rec) return '';
    const dept = getDepartmentName(rec);
    const fac = getFacultyName(rec);
    if (dept) return `【${rec.university_name}】 ${dept}`;
    if (fac) return `【${rec.university_name}】 ${fac}`;
    return `【${rec.university_name}】`;
  };

  // 候補リスト
  const candidates = useMemo(() => {
    if (!targetRecord) return [];
    let filtered = dataList.filter((d) => d.id !== targetRecord.id);
    if (filterUniversity === 'same') {
      filtered = filtered.filter((d) => d.university_name === targetRecord.university_name);
    } else if (filterUniversity === 'diff') {
      filtered = filtered.filter((d) => d.university_name !== targetRecord.university_name);
    }
    return filtered.map((d) => ({
      id: d.id,
      label: formatLabel(d),
      university_name: d.university_name,
      faculty_name: getFacultyName(d),
      department_name: getDepartmentName(d),
      vector_A: d.knowledge_vector || [],
      vector_B: d.general_vector || [],
      subject_count: d.subject_count,
      website_url: d.website_url,
    }));
  }, [dataList, targetRecord, filterUniversity]);

  // スキル補完計算
  const rankingResults: SkillComplementationItem[] = useMemo(() => {
    if (!targetRecord || candidates.length === 0) return [];
    return calculateSkillComplementation(
      {
        id: targetRecord.id,
        vector_A: targetRecord.knowledge_vector || [],
        vector_B: targetRecord.general_vector || [],
      },
      candidates,
      {
        metric,
        normalization,
        approach,
        topN: 20,
      }
    );
  }, [targetRecord, candidates, metric, normalization, approach]);

  // ランキング算出後に選択パートナーを更新
  // ランキングが変わり選択中のパートナーが含まれなくなったら 1 位を選ぶ（レンダー中に調整。以前は effect で行っていた）
  if (rankingResults.length > 0 && !rankingResults.some((r) => r.id === selectedPartnerId)) {
    setSelectedPartnerId(rankingResults[0].id);
  }

  const partnerRecord = useMemo(() => {
    return dataList.find((d) => d.id === selectedPartnerId) || (rankingResults[0] ? dataList.find(d => d.id === rankingResults[0].id) : null);
  }, [dataList, selectedPartnerId, rankingResults]);

  // レーダーチャート用データ
  const knowledgeIndicators = useMemo(() => getRadarIndicators('knowledge', { max: 100, language }), [language]);
  const generalIndicators = useMemo(() => getRadarIndicators('general', { max: 100, language }), [language]);

  const toPercent = (vec: number[] = []) => normalizeL1(vec).map((v) => Number((v * 100).toFixed(2)));

  const targetKVec = useMemo(() => toPercent(targetRecord?.knowledge_vector), [targetRecord]);
  const targetGVec = useMemo(() => toPercent(targetRecord?.general_vector), [targetRecord]);
  const partnerKVec = useMemo(() => toPercent(partnerRecord?.knowledge_vector), [partnerRecord]);
  const partnerGVec = useMemo(() => toPercent(partnerRecord?.general_vector), [partnerRecord]);

  // 合成ベクトル (最大値結合)。カバー率のときは計算と同じく正規化し直さない値を描く
  const combinedGVec = useMemo(() => {
    if (!targetGVec.length || !partnerGVec.length) return [];
    const combined = elementwiseMax(targetGVec, partnerGVec);
    return approach === 'coverage' ? combined : toPercent(combined);
  }, [targetGVec, partnerGVec, approach]);

  const knowledgeSeries: RadarSeriesItem[] = useMemo(() => {
    if (!targetRecord) return [];
    const list: RadarSeriesItem[] = [
      { name: formatLabel(targetRecord), value: targetKVec, color: '#009688' }, // teal
    ];
    if (partnerRecord) {
      list.push({ name: formatLabel(partnerRecord), value: partnerKVec, color: '#e0532b' }); // orange
    }
    return list;
  }, [targetRecord, partnerRecord, targetKVec, partnerKVec]);

  const generalSeries: RadarSeriesItem[] = useMemo(() => {
    if (!targetRecord) return [];
    const list: RadarSeriesItem[] = [
      { name: formatLabel(targetRecord), value: targetGVec, color: '#009688' },
    ];
    if (partnerRecord) {
      list.push({ name: formatLabel(partnerRecord), value: partnerGVec, color: '#e0532b' });
      list.push({ name: t('charts.radar.afterComplement'), value: combinedGVec, color: '#059669' });
    }
    return list;
  }, [targetRecord, partnerRecord, targetGVec, partnerGVec, combinedGVec, t]);

  // 2つのチャート共通の凡例アイテム
  const legendItems: RadarLegendItem[] = useMemo(() => {
    if (!targetRecord) return [];
    const list: RadarLegendItem[] = [
      {
        name: `${t('charts.radar.baseTarget')}: ${formatLabel(targetRecord)}`,
        color: '#009688',
        subLabel: t('charts.radar.baseOrg'),
      },
    ];
    if (partnerRecord) {
      list.push({
        name: `${t('charts.radar.candidateTarget')}: ${formatLabel(partnerRecord)}`,
        color: '#e0532b',
        subLabel: t('charts.radar.basePartner'),
      });
      list.push({
        name: t('charts.radar.afterComplement'),
        color: '#059669',
        subLabel: t('charts.radar.synergy'),
      });
    }
    return list;
  }, [targetRecord, partnerRecord, t]);

  const approachName = t(`macro.complementation.approachNames.${approach}`,
    approach === 'synergy' ? '専門一致・汎用相補 (バランス型)' :
    approach === 'gap' ? '理想ギャップ補填特化' :
    approach === 'ideal_max' ? '最大値結合 理想達成度' :
    approach === 'ideal_mean' ? '平均値結合 理想達成度' :
    approach === 'coverage' ? 'カバー率 (不足をどれだけ埋めたか)' : '汎用スキル相補 (非類似度重視)'
  );
  const unitName = t(`macro.metric.units.${level}`, level === 'faculty' ? '学部' : level === 'university' ? '大学' : '学科');
  const coverageDesc = t('macro.metric.coverageDesc', '理想までの不足のうち、追加した{unit}が埋めた割合').replace('{unit}', unitName);

  // AIエージェントコンテキスト供給
  useEffect(() => {
    if (!targetRecord) return;
    const isEn = language === 'en';
    const targetLabel = formatLabel(targetRecord);
    const top1 = rankingResults[0];
    const selected = rankingResults.find((r) => r.id === selectedPartnerId) || top1;

    const presets: string[] = [];
    if (top1) {
      if (isEn) {
        presets.push(`How does the #1 partner "${top1.label}" complement the weak skills of "${targetLabel}"?`);
        presets.push(`Explain the educational significance and evaluation criteria of "${approachName}".`);
        if (partnerRecord) {
          presets.push(`What are the key curricular benefits if "${targetLabel}" and "${formatLabel(partnerRecord)}" form a joint curriculum?`);
        }
      } else {
        presets.push(`「${targetLabel}」の不足スキルを第1位の「${top1.label}」はどう補完していますか？`);
        presets.push(`補完アプローチ（${approachName}）の評価ポイントと教育的意義を解説して`);
        if (partnerRecord) {
          presets.push(`「${targetLabel}」と「${formatLabel(partnerRecord)}」が共同カリキュラムを組むメリットは？`);
        }
      }
    }
    if (isEn) {
      presets.push(`What precautions and governance factors should universities consider when supplementing skill gaps through collaboration?`);
    } else {
      presets.push(`弱点スキルを補強するために、大学間連携で配慮すべき注意点は何ですか？`);
    }

    setAnalyticsContext({
      pageTitle: t('macro.complementation.title', 'スキル補完検索'),
      pagePath: '/macro/skill_complementation',
      primaryTarget: targetLabel,
      compareTarget: partnerRecord ? formatLabel(partnerRecord) : undefined,
      summaryText: isEn
        ? `Base: ${targetLabel} skill complementation search (Approach: ${approachName})`
        : `基準対象: ${targetLabel} のスキル補完検索（アプローチ: ${approachName}）`,
      details: {
        target: targetLabel,
        approach: approachName,
        evaluationMetric: approachName,
        // sort_score の計算に使う結合方法（表のカバー率と max の達成度は常に最大値結合）
        combineMethod: approach === 'ideal_mean'
          ? (isEn ? 'Mean Pooling' : '平均値結合')
          : approach === 'gap' || approach === 'dissimilar_b'
          ? (isEn ? 'No pooling' : '結合なし')
          : (isEn ? 'Max Pooling' : '最大値結合'),
        targetSkills: approach === 'synergy'
          ? (isEn ? 'Generic skills (12 axes) plus Knowledge skills (12 axes) similarity' : '汎用スキル（12軸）＋知識スキル（12軸）の類似度')
          : (isEn ? 'Generic skills (12 axes)' : '汎用スキル（12軸）'),
        metric,
        partner: partnerRecord ? formatLabel(partnerRecord) : (isEn ? 'Not selected' : '未選択'),
        selectedPair: selected ? {
          label: selected.label,
          coverage: Number(selected.coverage.toFixed(4)),
          balance: Number(selected.ideal_attainment_max.toFixed(4)),
        } : undefined,
        topRankings: rankingResults.slice(0, 5).map((r) => ({
          rank: r.rank,
          label: r.label,
          sim_A: Number(r.sim_A.toFixed(3)),
          sim_B: Number(r.sim_B.toFixed(3)),
          gap_score: Number(r.gap_score.toFixed(3)),
          ideal_max: Number(r.ideal_attainment_max.toFixed(3)),
          coverage: Number(r.coverage.toFixed(4)),
          balance: Number(r.ideal_attainment_max.toFixed(4)),
        })),
      },
      presetQuestions: presets,
    });
  }, [targetRecord, partnerRecord, rankingResults, selectedPartnerId, approach, approachName, metric, setAnalyticsContext, language, t]);

  return (
    <div className="w-full h-full flex flex-col p-6 space-y-5 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      {/* 戻るボタン */}
      <div className="flex items-center">
        <BackButton label={t('common.backToMacro', '学習支援メニューに戻る')} fallbackHref="/macro" />
      </div>

      {/* ヘッダーカード */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 rounded-lg">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">
                {t('macro.complementation.title', 'スキル補完検索')}
              </h1>
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
                <CheckCircle2 className="w-3.5 h-3.5 text-orange-500" />
                <span>{t('macro.complementation.badge', '相補パートナー探索')}</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {t('macro.complementation.subtitle', '基準組織の不足スキル（特に汎用スキル等）を効果的に補完できる連携相手を多角的アプローチでランキング')}
            </p>
          </div>
        </div>
      </div>

      {/* データベース接続エラー時の警告バナー */}
      {dbError && (
        <DatabaseErrorBanner error={dbError} />
      )}

      {/* コントロールパネル */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
        {/* 基準対象選択 */}
        <div className="p-4 rounded-lg bg-orange-50/50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 space-y-3">
          {/* 大学フィルター (学部・学科レベル時) */}
          {level !== 'university' && universityNames.length > 0 && (
            <div className="pb-2 border-b border-orange-200/60 dark:border-orange-800">
              <SearchableSelect
                label={t('macro.bestPair.filterUniv', '大学で絞り込み:')}
                {...univSelectProps(universityNames, selectedUnivFilter, allUnivLabel, handleUnivFilterChange)}
                placeholder={t('macro.complementation.searchPlaceholder', '大学名を検索・選択...')}
                colorScheme="orange"
              />
            </div>
          )}

          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-orange-900 dark:text-orange-200 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                {t('macro.complementation.selectBaseOrg', '基準組織を選択:')}
              </span>
              {targetRecord && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-orange-700 dark:text-orange-300 font-medium">
                    {targetRecord.subject_count} {t('common.subjectCount', '科目')}
                  </span>
                  <AcademicUnitInfoButton
                    target={{
                      id: targetRecord.id,
                      universityName: targetRecord.university_name,
                      facultyName: getFacultyName(targetRecord),
                      departmentName: getDepartmentName(targetRecord),
                      subjectCount: targetRecord.subject_count,
                      websiteUrl: targetRecord.website_url,
                      level,
                      knowledgeVector: targetRecord.knowledge_vector,
                      generalVector: targetRecord.general_vector,
                    }}
                    variant="badge"
                  />
                </div>
              )}
            </div>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              disabled={isLoading || filteredDataList.length === 0}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none shadow-xs"
            >
              {filteredDataList.map((item) => (
                <option key={item.id} value={item.id}>
                  {formatLabel(item)} ({item.subject_count} {t('common.subjectCount', '科目')})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* パラメータ条件 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {/* 補完アプローチ */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" /> {t('macro.complementation.approach', '補完アプローチ:')}
            </label>
            <select
              value={approach}
              onChange={(e) => setApproach(e.target.value as ComplementationApproach)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none"
            >
              <option value="synergy">{t('macro.complementation.approachSynergy', '専門一致・汎用相補 (推奨)')}</option>
              <option value="gap">{t('macro.complementation.approachGap', '理想ギャップ補填特化')}</option>
              <option value="ideal_max">{t('macro.complementation.approachMax', '最大値結合 理想達成度')}</option>
              <option value="ideal_mean">{t('macro.complementation.approachMean', '平均値結合 理想達成度')}</option>
              <option value="dissimilar_b">{t('macro.complementation.approachDissimilar', '汎用スキル相補 (非類似度重視)')}</option>
              <option value="coverage">{t('macro.complementation.approachCoverage', 'カバー率 (不足をどれだけ埋めたか)')}</option>
            </select>
          </div>

          {/* 計算指標 */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <BarChart2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> {t('analytics.similarity.metricLabel', '類似度指標:')}
            </label>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as MetricType)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none"
            >
              <option value="cosine">{t('analytics.similarity.metricCosine', 'コサイン類似度 (標準)')}</option>
              <option value="tanimoto">{t('analytics.similarity.metricTanimoto', '谷本係数 (Tanimoto)')}</option>
            </select>
          </div>

          {/* 大学絞り込み */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> {t('macro.bestPair.filterUniv', '大学絞り込み:')}
            </label>
            <select
              value={filterUniversity}
              onChange={(e) => setFilterUniversity(e.target.value as TargetFilter)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none"
            >
              <option value="all">{t('macro.bestPair.filterAll', 'すべての大学')}</option>
              <option value="diff">{t('macro.bestPair.filterDiff', '他大学のみ (同一大学除く)')}</option>
              <option value="same">{t('macro.bestPair.filterSame', '同一大学のみ')}</option>
            </select>
          </div>

          {/* 階層レベル */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> {t('macro.bestPair.hierarchy', '階層レベル:')}
            </label>
            <select
              value={level}
              onChange={(e) => handleLevelChange(e.target.value as HierarchyLevel)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none"
            >
              <option value="department">{t('common.departmentLevel', '学科レベル')}</option>
              <option value="faculty">{t('common.facultyLevel', '学部レベル')}</option>
              <option value="university">{t('common.universityLevel', '大学レベル')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* レーダーチャート対比エリア */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Radar className="w-5 h-5 text-orange-600 dark:text-orange-400" />
              {t('macro.complementation.chartTitle', 'スキル相補シミュレーション（基準 vs 選択パートナー vs 補完後）')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span>{t('charts.radar.baseOrg', '基準')}:</span>
              <span className="font-semibold text-teal-700 dark:text-teal-300">{formatLabel(targetRecord)}</span>
              {targetRecord && (
                <AcademicUnitInfoButton
                  target={{
                    id: targetRecord.id,
                    universityName: targetRecord.university_name,
                    facultyName: getFacultyName(targetRecord),
                    departmentName: getDepartmentName(targetRecord),
                    subjectCount: targetRecord.subject_count,
                    websiteUrl: targetRecord.website_url,
                    level,
                    knowledgeVector: targetRecord.knowledge_vector,
                    generalVector: targetRecord.general_vector,
                  }}
                  variant="icon"
                  size="2xs"
                />
              )}
              {partnerRecord && (
                <>
                  <span className="text-slate-400">× {t('macro.complementation.candidate', '補完候補')}:</span>
                  <span className="font-semibold text-orange-700 dark:text-orange-300">{formatLabel(partnerRecord)}</span>
                  <AcademicUnitInfoButton
                    target={{
                      id: partnerRecord.id,
                      universityName: partnerRecord.university_name,
                      facultyName: getFacultyName(partnerRecord),
                      departmentName: getDepartmentName(partnerRecord),
                      subjectCount: partnerRecord.subject_count,
                      websiteUrl: partnerRecord.website_url,
                      level,
                      knowledgeVector: partnerRecord.knowledge_vector,
                      generalVector: partnerRecord.general_vector,
                    }}
                    variant="icon"
                    size="2xs"
                  />
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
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
              mainTitle={`${targetRecord ? formatLabel(targetRecord) : ''} × ${partnerRecord ? formatLabel(partnerRecord) : ''} ${t('macro.complementation.radarTitle', 'スキル補完 レーダーチャート比較')}`}
              filename={`skill_complementation_${targetRecord ? formatLabel(targetRecord) : ''}_${partnerRecord ? formatLabel(partnerRecord) : ''}.png`}
            />
            <div className="hidden sm:inline-flex text-2xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-md border border-slate-100 dark:border-slate-800">
              💡 {t('charts.radar.hoverGuide', '各点にホバーして詳細比率（%）を確認')}
            </div>
          </div>
        </div>

        {/* 2分割レーダーチャート (内部凡例は非表示にして大きく表示) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-h-[440px]">
          {/* 知識関連スキル (左) */}
          <div className="flex flex-col border border-slate-100 dark:border-slate-800 rounded-xl p-3 bg-slate-50/20 dark:bg-slate-800/40 shadow-2xs">
            <RadarChart
              title={t('charts.radar.knowledgeTitle')}
              indicators={knowledgeIndicators}
              seriesData={knowledgeSeries}
              height={440}
              showLegend={false}
            />
          </div>

          {/* 汎用スキル (右) */}
          <div className="flex flex-col border border-slate-100 dark:border-slate-800 rounded-xl p-3 bg-slate-50/20 dark:bg-slate-800/40 shadow-2xs">
            <RadarChart
              title={t('charts.radar.generalTitle')}
              indicators={generalIndicators}
              seriesData={generalSeries}
              height={440}
              showLegend={false}
            />
          </div>
        </div>

        {/* 2つのレーダーチャート共通の凡例（中央に1つだけ大きめに表示） */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <RadarLegend items={legendItems} />
        </div>

        <div className="text-2xs text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-800/40 px-3 py-2 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span>💡 {t('macro.complementation.hoverHint', 'チャート上の各点にカーソルを合わせると、詳細なスキル比率（%）が表示されます。')}{approach === 'coverage' && ` ${t('macro.bestPair.combinedLineHintCoverage', '緑の線は、カバー率の計算と同じく最大値結合のまま（正規化し直さない値）です。')}`}</span>
          <span>{t('macro.complementation.approach', '補完アプローチ:')} <strong className="text-slate-600 dark:text-slate-300 font-semibold">{approachName}</strong></span>
        </div>
      </div>

      {/* スキル補完ランキングテーブル */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              {t('macro.complementation.partnerRankingTitle', 'スキル補完パートナー ランキング (Top 20)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('macro.complementation.rankingDesc', 'テーブル内の行をクリックすると、上部のレーダーチャートで直接対比できます')}
            </p>
            <p className="text-2xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('macro.metric.coverage', 'カバー率')}: {coverageDesc}（{t('macro.metric.coverageAlwaysMax', 'カバー率は常に最大値結合で計算します')}）
            </p>
          </div>
          <span className="text-xs text-slate-400">
            {candidates.length} {t('common.subjectCount', '件')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 text-xs font-semibold">
                <th className="py-2.5 px-3 w-14 text-center">{t('macro.complementation.tableRank', '順位')}</th>
                <th className="py-2.5 px-3">{t('macro.complementation.tableOrg', '大学・学部・学科名')}</th>
                <th className="py-2.5 px-3 w-28 text-right">{t('macro.complementation.tableScore', '総合スコア')}</th>
                <th className="py-2.5 px-3 w-24 text-right">{t('macro.complementation.tableSimA', '専門一致(A)')}</th>
                <th className="py-2.5 px-3 w-24 text-right">{t('macro.complementation.tableSimB', '汎用一致(B)')}</th>
                <th className="py-2.5 px-3 w-24 text-right">{t('macro.complementation.tableGap', 'ギャップとの類似度')}</th>
                <th className="py-2.5 px-3 w-28 text-right">{t('macro.complementation.tableMax', 'バランス度 (最大値結合)')}</th>
                <th className="py-2.5 px-3 w-24 text-right">{t('macro.complementation.tableCoverage', 'カバー率')}</th>
                <th className="py-2.5 px-3 w-28 text-center">{t('macro.complementation.tableAction', 'アクション')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200 text-xs">
              {rankingResults.map((item) => {
                const isSelected = item.id === selectedPartnerId;
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedPartnerId(item.id)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-orange-50/80 dark:bg-orange-950/30 font-medium'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-center">
                      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                        item.rank === 1 ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200' :
                        item.rank === 2 ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200' :
                        item.rank === 3 ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800' :
                        'text-slate-500 dark:text-slate-400'
                      }`}>
                        {item.rank}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span>{item.label}</span>
                        {(() => {
                          const cand = candidates.find((c) => c.id === item.id);
                          return (
                            <AcademicUnitInfoButton
                              target={{
                                id: item.id,
                                universityName: cand?.university_name || item.label,
                                facultyName: cand?.faculty_name,
                                departmentName: cand?.department_name,
                                subjectCount: cand?.subject_count,
                                websiteUrl: cand?.website_url,
                                level,
                              }}
                              variant="icon"
                              size="xs"
                            />
                          );
                        })()}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-orange-700 dark:text-orange-300">
                      {item.sort_score.toFixed(4)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                      {item.sim_A.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                      {item.sim_B.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400 font-semibold">
                      {(item.gap_score * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right text-teal-700 dark:text-teal-300 font-semibold">
                      {(item.ideal_attainment_max * 100).toFixed(1)}%
                    </td>
                    <td className={`py-2.5 px-3 text-right font-semibold ${approach === 'coverage' ? 'text-orange-700 dark:text-orange-300' : 'text-slate-600 dark:text-slate-300'}`}>
                      {(item.coverage * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPartnerId(item.id);
                        }}
                        className={`inline-flex items-center space-x-1 px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                          isSelected
                            ? 'bg-orange-600 text-white shadow-xs'
                            : 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/60 border border-orange-200 dark:border-orange-800'
                        }`}
                      >
                        <span>{isSelected ? t('macro.complementation.showing', '表示中') : t('macro.complementation.select', '選択')}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function SkillComplementationPage() {
  return (
    <Suspense fallback={
      <div className="w-full h-full flex items-center justify-center bg-slate-50 dark:bg-slate-800">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-600" />
      </div>
    }>
      <SkillComplementationContent />
    </Suspense>
  );
}

"use client";

import React, { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { MetricType, SimilarityScoreItem } from '@/types/database';
import { useLanguage } from '@/context/LanguageContext';
import { useChartTheme } from '@/lib/chartTheme';

const ReactECharts = dynamic(() => import('echarts-for-react'), { ssr: false });

interface SimilarityRankingProps {
  rankingItems: SimilarityScoreItem[];
  metric?: MetricType;
  title?: string;
  height?: string | number;
}

export default function SimilarityRanking({
  rankingItems = [],
  metric = 'cosine',
  title,
  height = '100%',
}: SimilarityRankingProps) {
  const { t } = useLanguage();
  const theme = useChartTheme();

  // EChartsの横棒グラフでは、配列の下から上に描画されるため reverse する
  const displayItems = useMemo(() => {
    return [...rankingItems].slice(0, 10).reverse();
  }, [rankingItems]);

  const categories = useMemo(() => {
    return displayItems.map((item) => {
      const dept = item.department_name || item.faculty_name || item.label;
      return `#${item.rank} 【${item.university_name}】 ${dept}`;
    });
  }, [displayItems]);

  const scores = useMemo(() => {
    return displayItems.map((item) => Number(item.score.toFixed(4)));
  }, [displayItems]);

  const option = useMemo(() => {
    const isEuclid = metric === 'euclidean';
    const getMetricName = (m: MetricType) => {
      switch (m) {
        case 'cosine': return t('charts.similarity.cosine');
        case 'dot': return t('charts.similarity.dot');
        case 'euclidean': return t('charts.similarity.euclidean');
        case 'tanimoto': return t('charts.similarity.tanimoto');
        default: return t('charts.similarity.score');
      }
    };
    const metricName = getMetricName(metric);

    return {
      backgroundColor: 'transparent',
      title: title
        ? {
            text: title,
            left: 'center',
            top: 10,
            textStyle: {
              fontSize: 15,
              fontWeight: 600,
              color: theme.textStrong,
            },
          }
        : undefined,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: theme.tooltipBackground,
        borderColor: theme.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: theme.textStrong },
        extraCssText: 'box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1); border-radius: 8px;',
        formatter: (params: Array<{ name?: string; value?: number }>) => {
          const p = params[0];
          if (!p) return '';
          return `
            <div style="font-size: 13px; line-height: 1.5;">
              <div style="font-weight: 700; color: ${theme.textStrong};">${p.name}</div>
              <div style="color: ${theme.textMuted}; font-size: 12px; margin-top: 2px;">
                ${metricName}: <span style="font-weight: 700; color: #009688;">${p.value}</span>
              </div>
            </div>
          `;
        },
      },
      grid: {
        top: title ? 50 : 30,
        left: '3%',
        right: '10%',
        bottom: 32, // 軸名の分
        containLabel: true,
      },
      xAxis: {
        type: 'value',
        name: metricName,
        nameLocation: 'middle', // 右端に置くと、枠が狭いときに切れる
        nameGap: 28,
        nameTextStyle: { color: theme.textLabel }, // 省略すると軸線と同じ薄い色になる
        scale: true,
        splitLine: {
          lineStyle: { type: 'dashed', color: theme.gridLine },
        },
        axisLine: { lineStyle: { color: theme.axisLine } },
        axisLabel: { color: theme.textMuted, fontSize: 11, hideOverlap: true },
      },
      yAxis: {
        type: 'category',
        data: categories,
        axisLine: { lineStyle: { color: theme.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: theme.textCategory,
          fontSize: 11,
          fontWeight: 500,
        },
      },
      series: [
        {
          name: metricName,
          type: 'bar',
          data: scores,
          barMaxWidth: 24,
          label: {
            show: true,
            position: 'right',
            formatter: (params: { value: number }) => params.value.toFixed(3),
            color: theme.textLabel,
            fontSize: 11,
            fontWeight: 600,
          },
          itemStyle: {
            borderRadius: [0, 6, 6, 0],
            color: (params: { dataIndex: number }) => {
              // 上位（配列の末尾）ほど濃い色にグラデーション
              const idx = params.dataIndex; // 0 (10位) 〜 9 (1位)
              if (isEuclid) {
                // ユークリッド距離は小さい方が上位
                return '#009688';
              }
              const opacity = 0.45 + (idx / 10) * 0.55;
              return `rgba(0, 150, 136, ${opacity})`;
            },
          },
        },
      ],
    };
  }, [categories, scores, metric, title, t, theme]);

  return (
    <div className="w-full h-full min-h-[420px] relative">
      <ReactECharts
        option={option}
        style={{ height: height, width: '100%' }}
        opts={{ renderer: 'canvas' }}
      />
    </div>
  );
}

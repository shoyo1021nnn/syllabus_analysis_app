"use client";

import { useSyncExternalStore } from "react";

/**
 * レーダーチャートと類似度の棒グラフ（ECharts）の、画面に表示する文字・罫線の色。
 * canvas に描くため Tailwind の `dark:` が効かず、OS の配色設定に合わせてここで切り替える。
 * PNG の保存は配色設定に関係なく明るい配色で描く（chartExportUtils.ts が独自の配色を持つ）。
 * クラスタリングの散布図は、点の色を白い背景に合わせて選んでいるため対象外（常に白い背景）。
 * データの系列の色（基準 teal、比較 orange など）は含めない。
 */
interface ChartTheme {
  /** 見出し・ツールチップの本文 */
  textStrong: string;
  /** ツールチップの見出し */
  textTitle: string;
  /** 棒グラフの項目名 */
  textCategory: string;
  /** 軸名・凡例 */
  textLabel: string;
  /** 目盛り・補足 */
  textMuted: string;
  /** 棒グラフの軸名。undefined のときは ECharts の既定色 */
  axisName: string | undefined;
  axisLine: string;
  radarSplitLine: string;
  radarSplitArea: [string, string];
  gridLine: string;
  tooltipBackground: string;
  tooltipBorder: string;
}

const LIGHT_CHART_THEME: ChartTheme = {
  textStrong: "#1e293b",
  textTitle: "#0f172a",
  textCategory: "#334155",
  textLabel: "#475569",
  textMuted: "#64748b",
  axisName: undefined,
  axisLine: "#cbd5e1",
  radarSplitLine: "#e2e8f0",
  radarSplitArea: ["rgba(248, 250, 252, 0.8)", "rgba(241, 245, 249, 0.4)"],
  gridLine: "#f1f5f9",
  tooltipBackground: "rgba(255, 255, 255, 0.96)",
  tooltipBorder: "#e2e8f0",
};

const DARK_CHART_THEME: ChartTheme = {
  textStrong: "#e2e8f0",
  textTitle: "#f1f5f9",
  textCategory: "#e2e8f0",
  textLabel: "#cbd5e1",
  textMuted: "#94a3b8",
  axisName: "#cbd5e1",
  axisLine: "#475569",
  radarSplitLine: "#334155",
  radarSplitArea: ["rgba(30, 41, 59, 0.8)", "rgba(30, 41, 59, 0.4)"],
  gridLine: "#1e293b",
  tooltipBackground: "rgba(15, 23, 42, 0.96)",
  tooltipBorder: "#334155",
};

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(DARK_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** OS の配色設定に合うグラフの色を返す（サーバーレンダー中は明るい配色） */
export function useChartTheme(): ChartTheme {
  const isDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false
  );
  return isDark ? DARK_CHART_THEME : LIGHT_CHART_THEME;
}

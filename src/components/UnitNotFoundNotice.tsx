"use client";

import { SearchX } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { fillParams } from '@/lib/dbError';
import type { HierarchyLevel } from '@/types/database';

interface UnitNotFoundNoticeProps {
  /** URL で指定されたが見つからなかった対象の名前（useAnalysisUnits の notFound） */
  notFound: { primary?: string; compare?: string };
  level: HierarchyLevel;
}

const LEVEL_FALLBACK_JA: Record<HierarchyLevel, string> = {
  department: '学科レベル',
  faculty: '学部レベル',
  university: '大学レベル',
};

/** リンクや AI のボタンで指定された対象が見つからず、初期の対象を表示していることを知らせる */
export default function UnitNotFoundNotice({ notFound, level }: UnitNotFoundNoticeProps) {
  const { t } = useLanguage();
  if (!notFound.primary && !notFound.compare) return null;

  return (
    <div
      role="status"
      className="w-full p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-200 shadow-xs flex items-start gap-3"
    >
      <SearchX className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 space-y-1 text-xs leading-relaxed break-words">
        {notFound.primary && (
          <p>
            {fillParams(
              t('unitNotFound.primary', '指定された「{name}」は、分析の対象に見つかりませんでした。代わりに初期の対象を表示しています。'),
              { name: notFound.primary }
            )}
          </p>
        )}
        {notFound.compare && (
          <p>
            {fillParams(
              t('unitNotFound.compare', '比較対象に指定された「{name}」は、今の単位（{level}）に見つかりませんでした。代わりに初期の比較対象を表示しています。'),
              { name: notFound.compare, level: t(`common.${level}Level`, LEVEL_FALLBACK_JA[level]) }
            )}
          </p>
        )}
      </div>
    </div>
  );
}

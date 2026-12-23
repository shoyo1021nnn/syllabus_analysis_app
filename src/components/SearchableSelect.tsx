'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, Check, X, Building2 } from 'lucide-react';

import { useLanguage } from '@/context/LanguageContext';

export interface SearchableSelectProps {
  label?: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allOptionLabel?: string;
  colorScheme?: 'blue' | 'indigo' | 'rose' | 'teal' | 'orange' | 'emerald';
  disabled?: boolean;
  className?: string;
}

export function SearchableSelect({
  label,
  options,
  value,
  onChange,
  placeholder,
  allOptionLabel,
  colorScheme = 'teal',
  disabled = false,
  className = '',
}: SearchableSelectProps) {
  const { t } = useLanguage();
  const defaultAll = allOptionLabel || t('common.allUniversities', '全ての大学');
  const effectivePlaceholder = placeholder || t('universities.searchUnivPlaceholder', '大学名を検索...');
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 配色設定
  const theme = useMemo(() => {
    switch (colorScheme) {
      case 'emerald':
        return {
          label: 'text-emerald-800 dark:text-emerald-300',
          icon: 'text-emerald-600 dark:text-emerald-400',
          border: 'border-emerald-300 dark:border-emerald-700',
          focusRing: 'focus:ring-emerald-500 focus:border-emerald-500',
          activeBg: 'bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-100',
          checkIcon: 'text-emerald-600 dark:text-emerald-400',
          badgeBg: 'bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200',
          hoverBg: 'hover:bg-emerald-50/70 dark:hover:bg-emerald-950/50',
        };
      case 'teal':
        return {
          label: 'text-teal-700 dark:text-teal-300',
          icon: 'text-teal-600 dark:text-teal-400',
          border: 'border-teal-200 dark:border-teal-800',
          focusRing: 'focus:ring-teal-500 focus:border-teal-500',
          activeBg: 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200',
          checkIcon: 'text-teal-600 dark:text-teal-400',
          badgeBg: 'bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200',
          hoverBg: 'hover:bg-teal-50/60 dark:hover:bg-teal-950/30',
        };
      case 'orange':
        return {
          label: 'text-orange-700 dark:text-orange-300',
          icon: 'text-orange-600 dark:text-orange-400',
          border: 'border-orange-200 dark:border-orange-800',
          focusRing: 'focus:ring-orange-500 focus:border-orange-500',
          activeBg: 'bg-orange-50 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200',
          checkIcon: 'text-orange-600 dark:text-orange-400',
          badgeBg: 'bg-orange-100 dark:bg-orange-900/60 text-orange-800 dark:text-orange-200',
          hoverBg: 'hover:bg-orange-50/60 dark:hover:bg-orange-950/30',
        };
      case 'rose':
        return {
          label: 'text-rose-700 dark:text-rose-300',
          icon: 'text-rose-600 dark:text-rose-400',
          border: 'border-rose-200 dark:border-rose-800',
          focusRing: 'focus:ring-rose-500 focus:border-rose-500',
          activeBg: 'bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200',
          checkIcon: 'text-rose-600 dark:text-rose-400',
          badgeBg: 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200',
          hoverBg: 'hover:bg-rose-50/60 dark:hover:bg-rose-950/30',
        };
      case 'indigo':
        return {
          label: 'text-indigo-800 dark:text-indigo-200',
          icon: 'text-indigo-600 dark:text-indigo-400',
          border: 'border-indigo-200 dark:border-indigo-800',
          focusRing: 'focus:ring-indigo-500 focus:border-indigo-500',
          activeBg: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200',
          checkIcon: 'text-indigo-600 dark:text-indigo-400',
          badgeBg: 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200',
          hoverBg: 'hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30',
        };
      case 'blue':
      default:
        return {
          label: 'text-teal-700 dark:text-teal-300',
          icon: 'text-teal-600 dark:text-teal-400',
          border: 'border-teal-200 dark:border-teal-800',
          focusRing: 'focus:ring-teal-500 focus:border-teal-500',
          activeBg: 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200',
          checkIcon: 'text-teal-600 dark:text-teal-400',
          badgeBg: 'bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200',
          hoverBg: 'hover:bg-teal-50/60 dark:hover:bg-teal-950/30',
        };
    }
  }, [colorScheme]);

  // 外側クリック検知
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // ドロップダウンを開いた時に検索欄へフォーカス
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // キーボード検索による絞り込み候補
  const filteredOptions = useMemo(() => {
    const trimmed = searchTerm.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter((opt) => opt.toLowerCase().includes(trimmed));
  }, [options, searchTerm]);

  const handleSelect = (opt: string) => {
    onChange(opt);
    setIsOpen(false);
    setSearchTerm('');
  };

  // 「全て」を表す値か（呼び出し側は表示言語の allOptionLabel / 「全ての大学」ラベルを渡す。src/lib/univFilter.ts 参照）
  const isAllValue = (val: string) => {
    return !val || val === defaultAll;
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(options.length > 0 && isAllValue(options[0]) ? options[0] : defaultAll);
    setSearchTerm('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setSearchTerm('');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        handleSelect(filteredOptions[0]);
      }
    }
  };

  const displayLabel = isAllValue(value) ? defaultAll : value;

  return (
    <div ref={containerRef} className={`relative space-y-1.5 ${className}`}>
      {label && (
        <label className={`text-2xs font-bold flex items-center gap-1 ${theme.label}`}>
          <Building2 className={`w-3.5 h-3.5 ${theme.icon}`} />
          {label}
        </label>
      )}

      {/* トリガーセレクターボタン */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setIsOpen(!isOpen);
          }
        }}
        className={`w-full flex items-center justify-between px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border ${theme.border} rounded-lg shadow-2xs transition cursor-pointer select-none ${
          disabled ? 'opacity-50 cursor-not-allowed bg-slate-50 dark:bg-slate-800' : 'hover:border-slate-300 dark:hover:border-slate-600'
        } ${isOpen ? `ring-2 ${theme.focusRing}` : ''}`}
      >
        <div className="flex items-center gap-2 truncate">
          <Building2 className={`w-3.5 h-3.5 shrink-0 ${theme.icon}`} />
          <span className={`truncate font-medium ${isAllValue(value) ? 'text-slate-600 dark:text-slate-300' : 'text-slate-900 dark:text-slate-100 font-semibold'}`}>
            {displayLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-1.5">
          {!isAllValue(value) && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              title={t('common.clearFilter', '絞り込みを解除')}
              className="p-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      </div>

      {/* ドロップダウンメニュー */}
      {isOpen && (
        <>
          {/* 外側クリック吸収用オーバーレイ（背後要素への誤クリック貫通を防止） */}
          <div
            className="fixed inset-0 z-30 bg-transparent"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
              setSearchTerm('');
            }}
          />
          <div
            className={`absolute left-0 right-0 z-40 mt-1 bg-white dark:bg-slate-900 border ${theme.border} rounded-xl shadow-lg overflow-hidden`}
          >
          {/* 検索入力フィールド */}
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={effectivePlaceholder}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* 大学リスト一覧 */}
          <div className="max-h-56 overflow-y-auto p-1 divide-y divide-slate-50">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                {t('common.noUniversityFound', '該当する大学が見つかりません')}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = value === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelect(opt)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg transition text-left cursor-pointer ${theme.hoverBg} ${
                      isSelected ? theme.activeBg : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className={`truncate ${isSelected ? 'font-bold' : 'font-medium'}`}>
                      {opt}
                    </span>
                    {isSelected && (
                      <Check className={`w-3.5 h-3.5 shrink-0 ml-1.5 ${theme.checkIcon}`} />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
        </>
      )}
    </div>
  );
}

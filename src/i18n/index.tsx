import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Language } from '../types';
import {
  formatBytes,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatTime,
  pluralRu,
} from '../lib/format';
import { MESSAGES, type MessageKey } from './messages';
import { interpolate, type MessageParams } from './interpolate';

export { interpolate, type MessageParams };

export const LANGUAGES: Language[] = ['ru', 'en', 'zh'];

export const LOCALES: Record<Language, string> = {
  ru: 'ru-RU',
  en: 'en-US',
  zh: 'zh-CN',
};

export const HTML_LANG: Record<Language, string> = {
  ru: 'ru',
  en: 'en',
  zh: 'zh-CN',
};

export function isLanguage(value: unknown): value is Language {
  return value === 'ru' || value === 'en' || value === 'zh';
}

/** Перевод по ключу без привязки к React — удобно для утилит и тестов. */
export function translate(lang: Language, key: MessageKey, params?: MessageParams): string {
  const template = MESSAGES[lang][key] ?? MESSAGES.ru[key] ?? key;
  return interpolate(template, params);
}

/** Склонённое существительное с числом: «3 проблемы» / «3 problems» / «3 个问题». */
export function pluralText(lang: Language, count: number, key: MessageKey): string {
  const raw = MESSAGES[lang][key] ?? MESSAGES.ru[key] ?? key;
  const forms = raw.split(',');
  let form: string;
  if (lang === 'ru') {
    form = pluralRu(count, [forms[0], forms[1] ?? forms[0], forms[2] ?? forms[0]]);
  } else if (lang === 'en') {
    form = Math.abs(count) === 1 ? forms[0] : forms[1] ?? forms[0];
  } else {
    form = forms[0];
  }
  return `${formatNumber(count, lang)} ${form}`;
}

export interface I18n {
  lang: Language;
  locale: string;
  t: (key: MessageKey, params?: MessageParams) => string;
  plural: (count: number, key: MessageKey) => string;
  /** Форматирование числа по правилам языка. */
  n: (value: number) => string;
  bytes: (value: number) => string;
  duration: (ms: number) => string;
  dateTime: (timestamp: number) => string;
  time: (timestamp: number) => string;
}

export function createI18n(lang: Language): I18n {
  return {
    lang,
    locale: LOCALES[lang],
    t: (key, params) => translate(lang, key, params),
    plural: (count, key) => pluralText(lang, count, key),
    n: (value) => formatNumber(value, lang),
    bytes: (value) => formatBytes(value, lang),
    duration: (ms) => formatDuration(ms, lang),
    dateTime: (timestamp) => formatDateTime(timestamp, lang),
    time: (timestamp) => formatTime(timestamp, lang),
  };
}

const I18nContext = createContext<I18n>(createI18n('ru'));

export function I18nProvider({ lang, children }: { lang: Language; children: ReactNode }) {
  const value = useMemo(() => createI18n(lang), [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}

export type { MessageKey };

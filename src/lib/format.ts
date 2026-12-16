import type { Language } from '../types';

/** Форматирование чисел, размеров, дат и плюрализация для ru/en/zh. */

export type PluralForms = [one: string, few: string, many: string];

const LOCALE_BY_LANG: Record<Language, string> = {
  ru: 'ru-RU',
  en: 'en-US',
  zh: 'zh-CN',
};

export const formatLocales: Record<Language, string> = { ...LOCALE_BY_LANG };

export function pluralRu(count: number, forms: PluralForms): string {
  const abs = Math.abs(count);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

/** Выбирает форму слова для количества с учётом языка. */
export function pluralForm(count: number, forms: PluralForms | string[], lang: Language = 'ru'): string {
  if (lang === 'ru') {
    return pluralRu(count, [forms[0], forms[1] ?? forms[0], forms[2] ?? forms[0]]);
  }
  if (lang === 'en') {
    return Math.abs(count) === 1 ? forms[0] : forms[1] ?? forms[0];
  }
  return forms[0];
}

export function pluralize(count: number, forms: PluralForms, lang: Language = 'ru'): string {
  return `${formatNumber(count, lang)} ${pluralForm(count, forms, lang)}`;
}

export function formatNumber(value: number, lang: Language = 'ru'): string {
  try {
    return new Intl.NumberFormat(LOCALE_BY_LANG[lang] ?? 'ru-RU').format(value);
  } catch {
    return String(value);
  }
}

const BYTE_UNITS: Record<Language, [string, string, string, string]> = {
  ru: ['Б', 'КБ', 'МБ', 'ГБ'],
  en: ['B', 'KB', 'MB', 'GB'],
  zh: ['B', 'KB', 'MB', 'GB'],
};

export function formatBytes(bytes: number, lang: Language = 'ru'): string {
  const units = BYTE_UNITS[lang] ?? BYTE_UNITS.ru;
  if (!Number.isFinite(bytes) || bytes <= 0) return `0 ${units[0]}`;
  if (bytes < 1024) return `${Math.round(bytes)} ${units[0]}`;
  let value = bytes / 1024;
  let unitIndex = 1;
  while (value >= 1024 && unitIndex < 3) {
    value /= 1024;
    unitIndex += 1;
  }
  const decimalSep = lang === 'ru' ? ',' : '.';
  const formatted =
    value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace('.', decimalSep).replace(new RegExp(`\\${decimalSep}0$`), '');
  return `${formatted} ${units[unitIndex]}`;
}

export function formatDateTime(timestamp: number, lang: Language = 'ru'): string {
  try {
    return new Intl.DateTimeFormat(LOCALE_BY_LANG[lang] ?? 'ru-RU', {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function formatDuration(ms: number, lang: Language = 'ru'): string {
  const msLabel = lang === 'ru' ? 'мс' : lang === 'zh' ? '毫秒' : 'ms';
  const secLabel = lang === 'ru' ? 'с' : lang === 'zh' ? '秒' : 's';
  const minLabel = lang === 'ru' ? 'мин' : lang === 'zh' ? '分' : 'min';
  const decimalSep = lang === 'ru' ? ',' : '.';
  if (!Number.isFinite(ms) || ms < 0) return `0 ${msLabel}`;
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ${msLabel}`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1).replace('.', decimalSep)} ${secLabel}`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes} ${minLabel} ${seconds} ${secLabel}`;
}

export function formatTime(timestamp: number, lang: Language = 'ru'): string {
  try {
    return new Intl.DateTimeFormat(LOCALE_BY_LANG[lang] ?? 'ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleTimeString();
  }
}

/** Короткая запись лимита символов: «60 тыс.», «60k». */
export function formatContextChars(chars: number, lang: Language = 'ru'): string {
  if (chars < 1000) return String(chars);
  const thousands = Math.round(chars / 1000);
  if (lang === 'ru') return `${thousands} тыс.`;
  return `${thousands}k`;
}

/** Обрезает длинное имя файла посередине, сохраняя расширение. */
export function shortenFileName(name: string, maxLength = 46): string {
  if (name.length <= maxLength) return name;
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 && name.length - dot <= 8 ? name.slice(dot) : '';
  const base = ext ? name.slice(0, dot) : name;
  const keep = Math.max(8, maxLength - ext.length - 1);
  return `${base.slice(0, keep)}…${ext}`;
}

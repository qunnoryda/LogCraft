import type { Language } from '../types';
import { RULES_EN } from './rules.en';
import { RULES_ZH } from './rules.zh';
import type { RuleText } from './rules.types';

export type { RuleText };

const TABLES: Record<Exclude<Language, 'ru'>, Record<string, RuleText>> = {
  en: RULES_EN,
  zh: RULES_ZH,
};

/** Возвращает текст правила на нужном языке; для русского — исходный текст из rules.ts. */
export function getRuleText(id: string, lang: Language, base: RuleText): RuleText {
  if (lang === 'ru') return base;
  const translated = TABLES[lang]?.[id];
  if (!translated) return base;
  return translated;
}

export function hasRuleTranslation(id: string, lang: Exclude<Language, 'ru'>): boolean {
  return Boolean(TABLES[lang]?.[id]);
}

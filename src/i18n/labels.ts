import type { CategoryId, Confidence, Language, Severity } from '../types';

export const CATEGORY_LABELS_I18N: Record<Language, Record<CategoryId, string>> = {
  ru: {
    java: 'Java',
    memory: 'Память',
    mods: 'Моды',
    graphics: 'Графика',
    world: 'Мир',
    network: 'Сеть',
    auth: 'Аккаунт',
    resources: 'Ресурсы',
    launcher: 'Лаунчер',
    performance: 'Производительность',
    other: 'Другое',
  },
  en: {
    java: 'Java',
    memory: 'Memory',
    mods: 'Mods',
    graphics: 'Graphics',
    world: 'World',
    network: 'Network',
    auth: 'Account',
    resources: 'Resources',
    launcher: 'Launcher',
    performance: 'Performance',
    other: 'Other',
  },
  zh: {
    java: 'Java',
    memory: '内存',
    mods: '模组',
    graphics: '图形',
    world: '世界',
    network: '网络',
    auth: '账户',
    resources: '资源',
    launcher: '启动器',
    performance: '性能',
    other: '其他',
  },
};

export const SEVERITY_LABELS_I18N: Record<Language, Record<Severity, string>> = {
  ru: { critical: 'Критическая', error: 'Ошибка', warning: 'Предупреждение', info: 'Заметка' },
  en: { critical: 'Critical', error: 'Error', warning: 'Warning', info: 'Note' },
  zh: { critical: '严重', error: '错误', warning: '警告', info: '提示' },
};

export const SEVERITY_SHORT_I18N: Record<Language, Record<Severity, string>> = {
  ru: { critical: 'Крит.', error: 'Ошибка', warning: 'Внимание', info: 'Инфо' },
  en: { critical: 'Crit.', error: 'Error', warning: 'Warning', info: 'Info' },
  zh: { critical: '严重', error: '错误', warning: '警告', info: '提示' },
};

export const CONFIDENCE_LABELS_I18N: Record<Language, Record<Confidence, string>> = {
  ru: { high: 'Высокая', medium: 'Средняя', low: 'Низкая' },
  en: { high: 'High', medium: 'Medium', low: 'Low' },
  zh: { high: '高', medium: '中', low: '低' },
};

export function categoryLabel(lang: Language, category: CategoryId): string {
  return CATEGORY_LABELS_I18N[lang][category] ?? CATEGORY_LABELS_I18N[lang].other;
}

export function severityLabel(lang: Language, severity: Severity): string {
  return SEVERITY_LABELS_I18N[lang][severity];
}

export function severityShortLabel(lang: Language, severity: Severity): string {
  return SEVERITY_SHORT_I18N[lang][severity];
}

export function confidenceLabel(lang: Language, confidence: Confidence): string {
  return CONFIDENCE_LABELS_I18N[lang][confidence];
}

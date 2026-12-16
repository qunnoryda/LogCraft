import { PROVIDERS, getProvider } from '../data/providers';
import type {
  ConnectionSettings,
  Language,
  ProviderId,
  ResolvedTheme,
  Settings,
  ThemeId,
} from '../types';

export const SETTINGS_STORAGE_KEY = 'logcraft.settings.v1';
export const THEME_STORAGE_KEY = 'logcraft.theme.v1';

import type { MessageKey } from '../i18n/messages';

export interface ContextOption {
  value: number;
  labelKey: MessageKey;
  hintKey: MessageKey;
}

export const AI_CONTEXT_OPTIONS: readonly ContextOption[] = [
  { value: 20_000, labelKey: 'context.20000.label', hintKey: 'context.20000.hint' },
  { value: 40_000, labelKey: 'context.40000.label', hintKey: 'context.40000.hint' },
  { value: 60_000, labelKey: 'context.60000.label', hintKey: 'context.60000.hint' },
  { value: 100_000, labelKey: 'context.100000.label', hintKey: 'context.100000.hint' },
];

export interface ThemeOption {
  id: ThemeId;
  nameKey: MessageKey;
  subKey: MessageKey;
  descKey: MessageKey;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'dark', nameKey: 'theme.dark.name', subKey: 'theme.dark.sub', descKey: 'theme.dark.desc' },
  { id: 'light', nameKey: 'theme.light.name', subKey: 'theme.light.sub', descKey: 'theme.light.desc' },
  { id: 'midnight', nameKey: 'theme.midnight.name', subKey: 'theme.midnight.sub', descKey: 'theme.midnight.desc' },
  { id: 'system', nameKey: 'theme.system.name', subKey: 'theme.system.sub', descKey: 'theme.system.desc' },
];

export const LANGUAGE_IDS: Language[] = ['ru', 'en', 'zh'];

export function isValidLanguage(value: unknown): value is Language {
  return value === 'ru' || value === 'en' || value === 'zh';
}

export function isValidTheme(value: unknown): value is ThemeId {
  return value === 'dark' || value === 'light' || value === 'midnight' || value === 'system';
}

export function isProviderId(value: unknown): value is ProviderId {
  return PROVIDERS.some((provider) => provider.id === value);
}

export function createDefaultConnections(): Record<ProviderId, ConnectionSettings> {
  return PROVIDERS.reduce(
    (acc, provider) => {
      acc[provider.id] = { apiKey: '', model: provider.model, baseUrl: provider.baseUrl };
      return acc;
    },
    {} as Record<ProviderId, ConnectionSettings>,
  );
}

export function createDefaultSettings(): Settings {
  return {
    version: 1,
    theme: 'dark',
    language: 'en',
    provider: 'openai',
    connections: createDefaultConnections(),
    aiContextChars: 60_000,
  };
}

export function cloneSettings(settings: Settings): Settings {
  return {
    ...settings,
    connections: Object.fromEntries(
      Object.entries(settings.connections).map(([id, conn]) => [id, { ...conn }]),
    ) as Record<ProviderId, ConnectionSettings>,
  };
}

/** Приводит произвольный объект из localStorage к актуальной схеме настроек. */
export function normalizeSettings(raw: unknown): Settings {
  const base = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Partial<Settings> & {
    theme?: unknown;
    language?: unknown;
    provider?: unknown;
    connections?: unknown;
    aiContextChars?: unknown;
  };

  if (isValidTheme(source.theme)) base.theme = source.theme;
  if (isValidLanguage(source.language)) base.language = source.language;
  if (isProviderId(source.provider)) base.provider = source.provider;

  if (typeof source.aiContextChars === 'number' && AI_CONTEXT_OPTIONS.some((o) => o.value === source.aiContextChars)) {
    base.aiContextChars = source.aiContextChars;
  }

  if (source.connections && typeof source.connections === 'object') {
    for (const provider of PROVIDERS) {
      const candidate = (source.connections as Record<string, unknown>)[provider.id];
      if (!candidate || typeof candidate !== 'object') continue;
      const value = candidate as Partial<ConnectionSettings>;
      const target = base.connections[provider.id];
      if (typeof value.apiKey === 'string') target.apiKey = value.apiKey;
      if (typeof value.model === 'string') target.model = value.model;
      if (typeof value.baseUrl === 'string') target.baseUrl = value.baseUrl;
    }
  }
  return base;
}

export function loadSettings(): Settings {
  try {
    if (typeof localStorage === 'undefined') return createDefaultSettings();
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettingsToStorage(settings: Settings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(THEME_STORAGE_KEY, settings.theme);
  } catch {
    // Хранилище может быть недоступно (приватный режим, переполнение) — приложение продолжит работать без сохранения.
  }
}

export function getConnection(settings: Settings, provider: ProviderId): ConnectionSettings {
  return settings.connections[provider] ?? {
    apiKey: '',
    model: getProvider(provider).model,
    baseUrl: getProvider(provider).baseUrl,
  };
}

export function updateConnection(
  settings: Settings,
  provider: ProviderId,
  patch: Partial<ConnectionSettings>,
): Settings {
  const next = cloneSettings(settings);
  next.connections[provider] = { ...getConnection(settings, provider), ...patch };
  return next;
}

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isProviderConfigured(provider: ProviderId, connection: ConnectionSettings): boolean {
  const preset = getProvider(provider);
  if (!connection.model.trim() || !isValidHttpUrl(connection.baseUrl)) return false;
  if (preset.keyRequired && !connection.apiKey.trim()) return false;
  return true;
}

export function isAiConfigured(settings: Settings): boolean {
  return isProviderConfigured(settings.provider, getConnection(settings, settings.provider));
}

export function resolveTheme(theme: ThemeId, systemPrefersDark: boolean): ResolvedTheme {
  if (theme === 'system') return systemPrefersDark ? 'dark' : 'light';
  return theme;
}

/** Маска для отображения ключа: первые 4 и последние 4 символа. */
export function maskApiKey(key: string): string {
  const value = key.trim();
  if (!value) return '';
  if (value.length <= 9) return '•'.repeat(value.length);
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export { formatContextChars } from './format';

import { PROVIDERS, getProvider } from '../data/providers';
import type {
  ConnectionSettings,
  ProviderId,
  ResolvedTheme,
  Settings,
  ThemeId,
} from '../types';

export const SETTINGS_STORAGE_KEY = 'logcraft.settings.v1';
export const THEME_STORAGE_KEY = 'logcraft.theme.v1';

export const AI_CONTEXT_OPTIONS = [
  { value: 20_000, label: '20 тыс. символов', hint: 'Экономно' },
  { value: 40_000, label: '40 тыс. символов', hint: 'Баланс' },
  { value: 60_000, label: '60 тыс. символов', hint: 'Рекомендуется' },
  { value: 100_000, label: '100 тыс. символов', hint: 'Максимум контекста' },
] as const;

export const THEME_OPTIONS: Array<{ id: ThemeId; name: string; subtitle: string; description: string }> = [
  { id: 'dark', name: 'Обсидиан', subtitle: 'Тёмная', description: 'Глубокий графит и мятный акцент — тема по умолчанию.' },
  { id: 'light', name: 'Дневной свет', subtitle: 'Светлая', description: 'Тёплый светлый фон и высокий контраст для работы днём.' },
  { id: 'midnight', name: 'Полночь', subtitle: 'Ночная', description: 'Тёмно-синие оттенки и лавандовый акцент для поздних запусков.' },
  { id: 'system', name: 'Как в системе', subtitle: 'Автоматически', description: 'Переключается между светлой и тёмной темой вместе с Windows.' },
];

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
  const source = raw as Partial<Settings> & { theme?: unknown; provider?: unknown; connections?: unknown; aiContextChars?: unknown };

  if (isValidTheme(source.theme)) base.theme = source.theme;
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

export function formatContextChars(chars: number): string {
  if (chars >= 1000) return `${Math.round(chars / 1000)} тыс.`;
  return String(chars);
}

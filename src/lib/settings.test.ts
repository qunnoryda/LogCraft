import { describe, expect, it } from 'vitest';
import {
  AI_CONTEXT_OPTIONS,
  THEME_OPTIONS,
  cloneSettings,
  createDefaultSettings,
  getConnection,
  isAiConfigured,
  isProviderConfigured,
  isValidHttpUrl,
  isValidLanguage,
  maskApiKey,
  normalizeSettings,
  resolveTheme,
  updateConnection,
} from './settings';

describe('настройки по умолчанию', () => {
  it('содержат все шесть провайдеров, тему и лимит контекста', () => {
    const settings = createDefaultSettings();
    expect(settings.theme).toBe('dark');
    expect(settings.language).toBe('ru');
    expect(settings.provider).toBe('openai');
    expect(settings.aiContextChars).toBe(60_000);
    expect(Object.keys(settings.connections)).toEqual(['openai', 'openrouter', 'deepseek', 'groq', 'ollama', 'custom']);
    expect(settings.connections.openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(settings.connections.ollama.model).toBe('llama3.1');
    expect(THEME_OPTIONS.map((t) => t.id)).toEqual(['dark', 'light', 'midnight', 'system']);
    expect(AI_CONTEXT_OPTIONS).toHaveLength(4);
  });

  it('не считает ИИ настроенным без ключа', () => {
    const settings = createDefaultSettings();
    expect(isAiConfigured(settings)).toBe(false);
    const withKey = updateConnection(settings, 'openai', { apiKey: 'sk-test-123' });
    expect(isAiConfigured(withKey)).toBe(true);
    expect(settings.connections.openai.apiKey).toBe('');
  });

  it('разрешает Ollama и другой API без ключа, но требует модель и URL', () => {
    const settings = createDefaultSettings();
    const ollama = { ...settings, provider: 'ollama' as const };
    expect(isAiConfigured(ollama)).toBe(true);
    expect(isProviderConfigured('ollama', { apiKey: '', model: 'llama3.1', baseUrl: 'http://localhost:11434/v1' })).toBe(true);
    expect(isProviderConfigured('ollama', { apiKey: '', model: '', baseUrl: 'http://localhost:11434/v1' })).toBe(false);
    expect(isProviderConfigured('ollama', { apiKey: '', model: 'llama3.1', baseUrl: 'localhost:11434' })).toBe(false);

    expect(isProviderConfigured('custom', { apiKey: '', model: 'local-model', baseUrl: 'http://127.0.0.1:1234/v1' })).toBe(true);
    expect(isProviderConfigured('custom', { apiKey: '', model: 'local-model', baseUrl: '' })).toBe(false);
    expect(isProviderConfigured('openai', { apiKey: '', model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' })).toBe(false);
  });

  it('проверяет http/https URL', () => {
    expect(isValidHttpUrl('https://api.openai.com/v1')).toBe(true);
    expect(isValidHttpUrl('http://localhost:11434/v1')).toBe(true);
    expect(isValidHttpUrl('ftp://example.com')).toBe(false);
    expect(isValidHttpUrl('not a url')).toBe(false);
    expect(isValidHttpUrl('')).toBe(false);
  });
});

describe('нормализация и обновление', () => {
  it('восстанавливает настройки из повреждённых или частичных данных', () => {
    const normalized = normalizeSettings({
      theme: 'light',
      language: 'en',
      provider: 'deepseek',
      aiContextChars: 100_000,
      connections: { deepseek: { apiKey: 'sk-ds', model: 'deepseek-reasoner' } },
    });
    expect(normalized.theme).toBe('light');
    expect(normalized.language).toBe('en');
    expect(normalized.provider).toBe('deepseek');
    expect(normalized.aiContextChars).toBe(100_000);
    expect(normalized.connections.deepseek).toEqual({
      apiKey: 'sk-ds',
      model: 'deepseek-reasoner',
      baseUrl: 'https://api.deepseek.com/v1',
    });
    expect(normalized.connections.openai.model).toBe('gpt-4o-mini');

    const invalid = normalizeSettings({ theme: 'neon', language: 'de', provider: 'hacker', aiContextChars: 5, connections: 'nope' });
    expect(invalid.theme).toBe('dark');
    expect(invalid.language).toBe('ru');
    expect(isValidLanguage('ru')).toBe(true);
    expect(isValidLanguage('zh')).toBe(true);
    expect(isValidLanguage('de')).toBe(false);
    expect(normalizeSettings({ language: 'zh' }).language).toBe('zh');
    expect(invalid.provider).toBe('openai');
    expect(invalid.aiContextChars).toBe(60_000);
    expect(normalizeSettings(null).theme).toBe('dark');
    expect(normalizeSettings('garbage').provider).toBe('openai');
  });

  it('обновляет подключение, не мутируя исходный объект', () => {
    const settings = createDefaultSettings();
    const copy = cloneSettings(settings);
    const updated = updateConnection(settings, 'groq', { apiKey: 'gsk_123' });
    expect(updated.connections.groq.apiKey).toBe('gsk_123');
    expect(settings.connections.groq.apiKey).toBe('');
    expect(copy).toEqual(settings);
    expect(getConnection(updated, 'groq').model).toBe('llama-3.3-70b-versatile');
  });

  it('выбирает эффективную тему', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('midnight', true)).toBe('midnight');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('маскирует ключ для отображения', () => {
    expect(maskApiKey('sk-proj-1234567890abcdef')).toBe('sk-p…cdef');
    expect(maskApiKey('short')).toBe('•••••');
    expect(maskApiKey('  ')).toBe('');
  });
});

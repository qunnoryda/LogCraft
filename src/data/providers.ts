import { translate } from '../i18n';
import type { Language, ProviderId } from '../types';

export interface ProviderPreset {
  id: ProviderId;
  name: string;
  mark: string;
  tagline: string;
  baseUrl: string;
  model: string;
  keyRequired: boolean;
  keyPlaceholder: string;
  keyHint: string;
  keyUrl?: string;
  keyLinkLabel?: string;
}

export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    mark: 'O',
    tagline: 'GPT-модели напрямую',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyRequired: true,
    keyPlaceholder: 'sk-proj-…',
    keyHint: 'Ключ начинается с sk-. Создайте его в личном кабинете OpenAI.',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    mark: 'OR',
    tagline: 'Сотни моделей в одном API',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    keyRequired: true,
    keyPlaceholder: 'sk-or-v1-…',
    keyHint: 'Один ключ открывает доступ к моделям OpenAI, Anthropic, Google, DeepSeek и другим.',
    keyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    mark: 'DS',
    tagline: 'DeepSeek Chat и Reasoner',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyRequired: true,
    keyPlaceholder: 'sk-…',
    keyHint: 'Модель deepseek-chat хорошо следует инструкциям и недорога в запросах.',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'groq',
    name: 'Groq',
    mark: 'GQ',
    tagline: 'Очень быстрый инференс',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    keyRequired: true,
    keyPlaceholder: 'gsk_…',
    keyHint: 'Список доступных моделей зависит от вашего аккаунта Groq.',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    mark: 'OL',
    tagline: 'Локальные модели без ключа',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.1',
    keyRequired: false,
    keyPlaceholder: 'Не требуется',
    keyHint: 'Ollama должна быть запущена на этом компьютере. API-ключ не нужен, запросы не покидают устройство.',
    keyUrl: 'https://ollama.com/download',
    keyLinkLabel: 'Скачать Ollama',
  },
  {
    id: 'custom',
    name: 'Другой API',
    mark: '{ }',
    tagline: 'Свой OpenAI-совместимый сервер',
    baseUrl: '',
    model: '',
    keyRequired: false,
    keyPlaceholder: 'Ключ (если требуется)',
    keyHint: 'Подойдёт LM Studio, vLLM, корпоративный шлюз или прокси с эндпоинтом /chat/completions.',
  },
];

export const PROVIDER_MAP: Record<ProviderId, ProviderPreset> = PROVIDERS.reduce(
  (acc, provider) => {
    acc[provider.id] = provider;
    return acc;
  },
  {} as Record<ProviderId, ProviderPreset>,
);

export function getProvider(id: ProviderId): ProviderPreset {
  return PROVIDER_MAP[id] ?? PROVIDER_MAP.openai;
}

/** Возвращает пресет провайдера с подписями на выбранном языке. */
export function localizeProvider(preset: ProviderPreset, lang: Language): ProviderPreset {
  const t = (key: Parameters<typeof translate>[1]) => translate(lang, key);
  const base = { ...preset };
  switch (preset.id) {
    case 'openai':
      base.tagline = t('provider.openai.tagline');
      base.keyHint = t('provider.openai.keyHint');
      break;
    case 'openrouter':
      base.tagline = t('provider.openrouter.tagline');
      base.keyHint = t('provider.openrouter.keyHint');
      break;
    case 'deepseek':
      base.tagline = t('provider.deepseek.tagline');
      base.keyHint = t('provider.deepseek.keyHint');
      break;
    case 'groq':
      base.tagline = t('provider.groq.tagline');
      base.keyHint = t('provider.groq.keyHint');
      break;
    case 'ollama':
      base.tagline = t('provider.ollama.tagline');
      base.keyPlaceholder = t('provider.ollama.keyPlaceholder');
      base.keyHint = t('provider.ollama.keyHint');
      base.keyLinkLabel = t('provider.ollama.keyLink');
      break;
    case 'custom':
      base.name = t('provider.custom.name');
      base.tagline = t('provider.custom.tagline');
      base.keyPlaceholder = t('provider.custom.keyPlaceholder');
      base.keyHint = t('provider.custom.keyHint');
      break;
    default:
      break;
  }
  return base;
}

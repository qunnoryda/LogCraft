/**
 * Мост между интерфейсом LogCraft и нативным процессом приложения (Tauri).
 *
 * В настольной версии интерфейс запускается внутри системного WebView без
 * доступа к Node.js и файловой системе. Наружу доступны только явные команды:
 * запрос списка моделей, потоковый ИИ-разбор и открытие внешних ссылок.
 * В обычном браузере (serve:web / dev) мост не используется.
 */
import { Channel, invoke, isTauri } from '@tauri-apps/api/core';

const inDesktop = typeof window !== 'undefined' && isTauri();

export function isDesktopRuntime(): boolean {
  return inDesktop;
}

const BRIDGE_FAILED: Record<string, string> = {
  ru: 'Не удалось выполнить запрос к ИИ. Проверьте подключение к интернету и повторите попытку.',
  en: 'Could not complete the AI request. Check your internet connection and try again.',
  zh: '无法完成 AI 请求。请检查网络连接后重试。',
};

export async function desktopAiModels(payload: {
  baseUrl: string;
  apiKey: string;
  lang?: string;
}): Promise<LogCraftModelsResult> {
  return invoke<LogCraftModelsResult>('ai_models', {
    base_url: payload.baseUrl,
    api_key: payload.apiKey,
    lang: payload.lang ?? 'ru',
  });
}

export function desktopAiChatStart(
  requestId: string,
  payload: {
    baseUrl: string;
    apiKey: string;
    model: string;
    messages: Array<{ role: string; content: string }>;
    lang?: string;
  },
  onEvent: (event: LogCraftAiChatEvent) => void,
): void {
  const channel = new Channel<LogCraftAiChatEvent>();
  channel.onmessage = (event) => {
    onEvent(event);
  };
  invoke<void>('ai_chat_start', { id: requestId, payload, channel }).catch((error: unknown) => {
    const message =
      typeof error === 'string' && error.trim() ? error : BRIDGE_FAILED[payload.lang ?? 'ru'] ?? BRIDGE_FAILED.ru;
    onEvent({ type: 'error', message });
  });
}

export function desktopAiChatAbort(requestId: string): void {
  void invoke<void>('ai_chat_abort', { id: requestId }).catch(() => undefined);
}

/** Открывает http(s)-ссылки из интерфейса в системном браузере. */
export function installExternalLinkHandler(): void {
  if (!inDesktop || typeof document === 'undefined') return;
  document.addEventListener(
    'click',
    (event) => {
      if (event.defaultPrevented) return;
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (!/^https?:\/\//i.test(href)) return;
      event.preventDefault();
      void invoke<void>('open_external', { url: href }).catch(() => undefined);
    },
    true,
  );
}

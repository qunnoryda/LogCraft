import { interpolate } from '../i18n/interpolate';
import { MESSAGES, type MessageKey } from '../i18n/messages';
import type { AiMessage, Language } from '../types';
import {
  desktopAiChatAbort,
  desktopAiChatStart,
  desktopAiModels,
  isDesktopRuntime,
} from './desktopBridge';

export class AiRequestError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AiRequestError';
    this.status = status;
  }
}

export interface AiConnectionPayload {
  baseUrl: string;
  apiKey: string;
  model?: string;
}

function aiErrorText(lang: Language, key: MessageKey, params?: Record<string, string | number>): string {
  const template = MESSAGES[lang][key] ?? MESSAGES.ru[key] ?? key;
  return interpolate(template, params);
}

async function readErrorResponse(response: Response, lang: Language): Promise<string> {
  try {
    const text = await response.text();
    try {
      const data = JSON.parse(text) as { error?: string | { message?: string }; message?: string };
      const message = typeof data.error === 'string' ? data.error : data.error?.message ?? data.message;
      if (message) return message;
    } catch {
      // not JSON
    }
    return text.slice(0, 300) || aiErrorText(lang, 'aiError.requestFailed', { status: response.status });
  } catch {
    return aiErrorText(lang, 'aiError.requestFailed', { status: response.status });
  }
}

async function safeFetch(input: string, init: RequestInit, unavailableMessage: string): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if ((error as { name?: string })?.name === 'AbortError') throw error;
    throw new AiRequestError(unavailableMessage);
  }
}

function createAbortError(lang: Language): Error {
  const message = aiErrorText(lang, 'aiError.aborted');
  if (typeof DOMException !== 'undefined') return new DOMException(message, 'AbortError');
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

/** Запрашивает список моделей у OpenAI-совместимого провайдера. */
export async function fetchProviderModels(
  payload: AiConnectionPayload,
  signal?: AbortSignal,
  lang: Language = 'ru',
): Promise<string[]> {
  if (isDesktopRuntime()) {
    if (signal?.aborted) throw createAbortError(lang);
    let result: LogCraftModelsResult;
    try {
      result = await desktopAiModels({
        baseUrl: payload.baseUrl.trim(),
        apiKey: payload.apiKey.trim(),
        lang,
      });
    } catch (error) {
      if (signal?.aborted) throw createAbortError(lang);
      throw new AiRequestError(aiErrorText(lang, 'aiError.desktopRequestFailed'));
    }
    if (signal?.aborted) throw createAbortError(lang);
    if (!result.ok) throw new AiRequestError(result.message, result.status);
    const models = Array.isArray(result.models) ? result.models.filter((m): m is string => typeof m === 'string') : [];
    return [...new Set(models)].sort((a, b) => a.localeCompare(b));
  }

  const response = await safeFetch(
    '/api/ai/models',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: payload.baseUrl.trim(), apiKey: payload.apiKey.trim(), lang }),
      signal,
    },
    aiErrorText(lang, 'aiError.serverUnavailable'),
  );

  if (!response.ok) {
    throw new AiRequestError(await readErrorResponse(response, lang), response.status);
  }

  const data = (await response.json()) as { models?: unknown };
  const models = Array.isArray(data.models) ? data.models.filter((m): m is string => typeof m === 'string') : [];
  return [...new Set(models)].sort((a, b) => a.localeCompare(b));
}

export interface StreamChatPayload extends AiConnectionPayload {
  model: string;
  messages: AiMessage[];
  lang?: Language;
}

export interface StreamChatHandlers {
  onDelta: (text: string) => void;
  signal?: AbortSignal;
}

/** Отправляет запрос к ИИ и читает потоковый ответ. */
export async function streamChat(payload: StreamChatPayload, handlers: StreamChatHandlers): Promise<void> {
  const { onDelta, signal } = handlers;
  const lang: Language = payload.lang ?? 'ru';

  // Настольное приложение: запрос выполняет нативный процесс, события приходят через канал Tauri.
  if (isDesktopRuntime()) {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(createAbortError(lang));
        return;
      }
      const requestId = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      let settled = false;

      const cleanup = () => {
        signal?.removeEventListener('abort', handleAbort);
      };
      const handleAbort = () => {
        desktopAiChatAbort(requestId);
        if (settled) return;
        settled = true;
        cleanup();
        reject(createAbortError(lang));
      };
      signal?.addEventListener('abort', handleAbort, { once: true });

      try {
        desktopAiChatStart(
          requestId,
          {
            baseUrl: payload.baseUrl.trim(),
            apiKey: payload.apiKey.trim(),
            model: payload.model.trim(),
            messages: payload.messages,
            lang,
          },
          (event) => {
            if (settled) return;
            if (event.type === 'delta') {
              if (event.text) onDelta(event.text);
            } else if (event.type === 'error') {
              settled = true;
              cleanup();
              reject(new AiRequestError(event.message || aiErrorText(lang, 'aiError.noAnswer')));
            } else if (event.type === 'done') {
              settled = true;
              cleanup();
              resolve();
            }
          },
        );
      } catch (error) {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          error instanceof Error
            ? error
            : new AiRequestError(aiErrorText(lang, 'aiError.desktopRequestFailed')),
        );
      }
    });
    return;
  }

  const response = await safeFetch(
    '/api/ai/chat',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        baseUrl: payload.baseUrl.trim(),
        apiKey: payload.apiKey.trim(),
        model: payload.model.trim(),
        messages: payload.messages,
        lang,
      }),
      signal,
    },
    aiErrorText(lang, 'aiError.serverUnavailable'),
  );

  if (!response.ok) {
    throw new AiRequestError(await readErrorResponse(response, lang), response.status);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    // На случай если прокси вернул обычный JSON вместо потока.
    const data = (await response.json()) as { content?: string; error?: { message?: string } };
    if (data.error?.message) throw new AiRequestError(data.error.message);
    if (typeof data.content === 'string' && data.content) onDelta(data.content);
    return;
  }

  if (!response.body) throw new AiRequestError(aiErrorText(lang, 'aiError.noStream'));

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;

  const handleEvent = (rawEvent: string) => {
    const dataLines = rawEvent
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length === 0) return;
    const raw = dataLines.join('\n').trim();
    if (!raw || raw === '[DONE]') return;

    let event: { type?: string; text?: string; message?: string };
    try {
      event = JSON.parse(raw) as { type?: string; text?: string; message?: string };
    } catch {
      return;
    }

    if (event.type === 'delta' && typeof event.text === 'string' && event.text) {
      onDelta(event.text);
    } else if (event.type === 'error') {
      finished = true;
      throw new AiRequestError(event.message || aiErrorText(lang, 'aiError.noAnswer'));
    } else if (event.type === 'done') {
      finished = true;
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let separator = buffer.indexOf('\n\n');
      while (separator !== -1) {
        const rawEvent = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        if (!finished) handleEvent(rawEvent);
        separator = buffer.indexOf('\n\n');
      }
      if (finished) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
    if (!finished && buffer.trim()) handleEvent(buffer);
  } finally {
    reader.releaseLock();
  }
}

/**
 * LogCraft — общее ядро запросов к OpenAI-совместимым API.
 *
 * Используется локальным сервером браузерного режима (server.mjs). Настольное
 * приложение выполняет запросы собственным нативным модулем (src-tauri/src/ai.rs). Ядро не хранит ключи и не пишет их в логи: параметры
 * приходят на один запрос.
 */

export const MAX_BODY_BYTES = 4 * 1024 * 1024;
export const CONNECT_TIMEOUT_MS = 30_000;
export const MODELS_TIMEOUT_MS = 20_000;

export class AiProxyError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AiProxyError';
    this.status = status;
  }
}

export class StreamError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StreamError';
  }
}

/* ------------------------------------------------------------------ */
/*  Адреса, заголовки и понятные сообщения об ошибках                  */
/* ------------------------------------------------------------------ */

export function normalizeBaseUrl(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new AiProxyError(400, 'Укажите URL API в настройках ИИ.');
  }
  let raw = input.trim().replace(/\/+$/, '');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new AiProxyError(400, 'Некорректный URL API. Пример: https://api.openai.com/v1');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AiProxyError(400, 'URL API должен начинаться с http:// или https://.');
  }
  if (url.username || url.password) {
    throw new AiProxyError(400, 'Не указывайте логин и пароль в URL API — используйте поле для ключа.');
  }
  raw = raw.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '').replace(/\/+$/, '');
  return raw;
}

export function hostLabel(baseUrl) {
  try {
    return new URL(baseUrl).host;
  } catch {
    return 'провайдер';
  }
}

export function extractUpstreamDetail(rawBody) {
  if (!rawBody) return '';
  const text = String(rawBody).trim();
  let detail = '';
  try {
    const json = JSON.parse(text);
    detail =
      (typeof json?.error === 'string' ? json.error : json?.error?.message) ??
      json?.message ??
      json?.detail ??
      '';
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
  } catch {
    if (!text.startsWith('<')) detail = text;
  }
  detail = detail.replace(/\s+/g, ' ').trim();
  if (!detail || detail.startsWith('<')) return '';
  return detail.length > 220 ? `${detail.slice(0, 219)}…` : detail;
}

export function friendlyProviderError(status, rawBody, hostname) {
  const detail = extractUpstreamDetail(rawBody);
  let base;
  switch (status) {
    case 400:
      base = 'Провайдер отклонил запрос. Проверьте название модели и URL API.';
      break;
    case 401:
      base = 'Неверный API-ключ. Проверьте ключ в настройках ИИ.';
      break;
    case 402:
      base = 'Закончились средства на балансе API-провайдера.';
      break;
    case 403:
      base = 'Доступ запрещён. Возможно, ключ не имеет прав на эту модель или регион ограничен.';
      break;
    case 404:
      base = 'Модель или URL API не найдены. Проверьте название модели и адрес в настройках.';
      break;
    case 422:
      base = 'Провайдер не принял параметры запроса. Проверьте название модели.';
      break;
    case 429:
      base = 'Слишком много запросов или закончилась квота. Подождите немного и попробуйте снова.';
      break;
    default:
      base =
        status >= 500
          ? `Сервер ИИ временно недоступен (HTTP ${status}). Попробуйте ещё раз чуть позже.`
          : `Провайдер вернул ошибку HTTP ${status}.`;
  }
  const combined = detail ? `${base} Ответ ${hostname}: ${detail}` : base;
  return combined.length > 700 ? `${combined.slice(0, 699)}…` : combined;
}

export function networkErrorMessage(error, hostname, timedOut) {
  if (timedOut) {
    return `Превышено время ожидания ответа от ${hostname}. Проверьте интернет-соединение и повторите попытку.`;
  }
  const code = error?.cause?.code || error?.code || '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `Не удалось найти сервер ${hostname}. Проверьте URL API и подключение к интернету.`;
  }
  if (code === 'ECONNREFUSED') {
    return `Не удалось подключиться к ${hostname}: соединение отклонено. Если это локальный сервер (например, Ollama), убедитесь, что он запущен.`;
  }
  if (code === 'CERT_HAS_EXPIRED' || code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
    return `Не удалось проверить SSL-сертификат ${hostname}. Проверьте системное время или используйте корректный https-адрес.`;
  }
  return `Не удалось подключиться к ${hostname}. Проверьте интернет-соединение, URL API и повторите попытку.`;
}

export function authHeaders(apiKey, baseUrl) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  try {
    const host = new URL(baseUrl).hostname;
    if (host.endsWith('openrouter.ai')) {
      headers['HTTP-Referer'] = 'http://localhost';
      headers['X-Title'] = 'LogCraft';
    }
  } catch {
    // baseUrl уже проверен
  }
  return headers;
}

function abortError() {
  return new DOMException('Запрос отменён', 'AbortError');
}

/* ------------------------------------------------------------------ */
/*  Список моделей: GET {baseUrl}/models                               */
/* ------------------------------------------------------------------ */

export async function requestModels({ baseUrl: rawBaseUrl, apiKey: rawApiKey = '', signal } = {}) {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const apiKey = typeof rawApiKey === 'string' ? rawApiKey.trim() : '';
  const hostname = hostLabel(baseUrl);

  const controller = new AbortController();
  let timedOut = false;
  let aborted = Boolean(signal?.aborted);
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, MODELS_TIMEOUT_MS);
  const onAbort = () => {
    aborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    let upstream;
    try {
      upstream = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: { ...authHeaders(apiKey, baseUrl), Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (error) {
      if (aborted) throw abortError();
      throw new AiProxyError(timedOut ? 504 : 502, networkErrorMessage(error, hostname, timedOut));
    }

    let text;
    try {
      text = await upstream.text();
    } catch (error) {
      if (aborted) throw abortError();
      throw new AiProxyError(timedOut ? 504 : 502, networkErrorMessage(error, hostname, timedOut));
    }

    if (!upstream.ok) {
      let message = friendlyProviderError(upstream.status, text, hostname);
      if (upstream.status === 404) {
        message = `Провайдер ${hostname} не поддерживает получение списка моделей через /models. Вы можете ввести название модели вручную.`;
      }
      throw new AiProxyError(upstream.status, message);
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new AiProxyError(502, `Провайдер ${hostname} вернул неожиданный ответ вместо списка моделей.`);
    }

    const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    const models = [];
    for (const item of rawList) {
      if (typeof item === 'string') {
        models.push(item);
      } else if (item && typeof item === 'object') {
        const id = item.id ?? item.name ?? item.model;
        if (typeof id === 'string') models.push(id.replace(/^models\//, ''));
      }
    }
    return [...new Set(models)].slice(0, 1000);
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/* ------------------------------------------------------------------ */
/*  Чат: POST {baseUrl}/chat/completions со stream:true                */
/* ------------------------------------------------------------------ */

export function contentToText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('');
  }
  return '';
}

export function extractDeltaFromChunk(json) {
  if (!json || typeof json !== 'object') return { text: '', done: false };
  if (json.error) {
    const message =
      typeof json.error === 'string' ? json.error : json.error?.message || 'Провайдер вернул ошибку во время генерации.';
    throw new StreamError(String(message));
  }
  const choice = Array.isArray(json.choices) ? json.choices[0] : undefined;
  if (!choice) return { text: '', done: false };
  const text =
    contentToText(choice.delta?.content) ||
    contentToText(choice.message?.content) ||
    (typeof choice.text === 'string' ? choice.text : '');
  return { text, done: choice.finish_reason != null };
}

export function extractMessageFromJson(json) {
  if (json?.error) {
    const message = typeof json.error === 'string' ? json.error : json.error?.message || 'Провайдер вернул ошибку.';
    throw new StreamError(String(message));
  }
  const choice = Array.isArray(json?.choices) ? json.choices[0] : undefined;
  return contentToText(choice?.message?.content) || (typeof choice?.text === 'string' ? choice.text : '');
}

export function validateChatPayload(body) {
  const source = body && typeof body === 'object' ? body : {};
  const baseUrl = normalizeBaseUrl(source.baseUrl);
  const apiKey = typeof source.apiKey === 'string' ? source.apiKey.trim() : '';
  const model = typeof source.model === 'string' ? source.model.trim() : '';
  if (!model) throw new AiProxyError(400, 'Укажите название модели в настройках ИИ.');
  if (!Array.isArray(source.messages) || source.messages.length === 0) {
    throw new AiProxyError(400, 'В запросе нет сообщений для ИИ.');
  }
  const messages = source.messages.map((message) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !['system', 'user', 'assistant'].includes(message.role) ||
      typeof message.content !== 'string'
    ) {
      throw new AiProxyError(400, 'Некорректный формат сообщений для ИИ.');
    }
    return { role: message.role, content: message.content };
  });
  return { baseUrl, apiKey, model, messages };
}

/**
 * Поток событий ответа модели:
 *   { type: 'delta', text } — очередной фрагмент текста;
 *   { type: 'done' }        — генерация завершена;
 *   { type: 'error', message } — ошибка уже во время генерации.
 * Ошибки до начала ответа (URL, сеть, HTTP-статус) выбрасываются как AiProxyError.
 * При отмене через signal генератор просто завершается без событий.
 */
export async function* streamChatEvents(body, { signal } = {}) {
  const { baseUrl, apiKey, model, messages } = validateChatPayload(body);
  const hostname = hostLabel(baseUrl);
  const targetUrl = `${baseUrl}/chat/completions`;

  const controller = new AbortController();
  let timedOut = false;
  let aborted = Boolean(signal?.aborted);
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CONNECT_TIMEOUT_MS);
  const onAbort = () => {
    aborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const cleanup = () => {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  };

  try {
    let upstream;
    try {
      upstream = await fetch(targetUrl, {
        method: 'POST',
        headers: { ...authHeaders(apiKey, baseUrl), Accept: 'text/event-stream' },
        body: JSON.stringify({ model, messages, stream: true }),
        signal: controller.signal,
      });
    } catch (error) {
      if (aborted) return;
      throw new AiProxyError(timedOut ? 504 : 502, networkErrorMessage(error, hostname, timedOut));
    }
    clearTimeout(timer);

    if (!upstream.ok) {
      let rawText = '';
      try {
        rawText = await upstream.text();
      } catch {
        // не удалось прочитать тело ошибки — используем статус
      }
      if (aborted) return;
      throw new AiProxyError(upstream.status, friendlyProviderError(upstream.status, rawText, hostname));
    }

    const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();

    // Некоторые OpenAI-совместимые серверы игнорируют stream:true и возвращают обычный JSON.
    if (!upstreamType.includes('text/event-stream')) {
      try {
        const raw = await upstream.text();
        if (aborted) return;
        let json;
        try {
          json = JSON.parse(raw);
        } catch {
          throw new StreamError(
            `Провайдер ${hostname} вернул неожиданный ответ. Попробуйте другую модель или проверьте URL API.`,
          );
        }
        const content = extractMessageFromJson(json);
        if (content) yield { type: 'delta', text: content };
        yield { type: 'done' };
      } catch (error) {
        if (aborted) return;
        if (error instanceof AiProxyError) throw error;
        if (error instanceof StreamError) {
          throw new AiProxyError(502, `Провайдер ${hostname} вернул ошибку: ${error.message}`);
        }
        throw new AiProxyError(502, `Не удалось прочитать ответ ${hostname}.`);
      }
      return;
    }

    if (!upstream.body) {
      throw new AiProxyError(502, `Соединение с ${hostname} прервалось во время ответа. Попробуйте ещё раз.`);
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let finished = false;
    let streamError = null;
    let pending = [];

    const processEvent = (rawEvent) => {
      if (finished) return;
      const dataLines = rawEvent
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart());
      if (dataLines.length === 0) return;
      const raw = dataLines.join('\n').trim();
      if (!raw) return;
      if (raw === '[DONE]') {
        finished = true;
        return;
      }
      let json;
      try {
        json = JSON.parse(raw);
      } catch {
        return;
      }
      try {
        const { text } = extractDeltaFromChunk(json);
        if (text) pending.push({ type: 'delta', text });
      } catch (error) {
        streamError = error;
        finished = true;
      }
    };

    const drain = function* () {
      if (!pending.length) return;
      const out = pending;
      pending = [];
      for (const event of out) yield event;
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
          processEvent(rawEvent);
          separator = buffer.indexOf('\n\n');
          if (finished) break;
        }
        yield* drain();
        if (aborted) {
          await reader.cancel().catch(() => undefined);
          return;
        }
        if (finished) {
          await reader.cancel().catch(() => undefined);
          break;
        }
      }
      if (!finished && buffer.trim()) processEvent(buffer);
      yield* drain();
      if (aborted) return;
    } catch (error) {
      if (aborted) return;
      streamError = streamError || error;
    }

    if (streamError) {
      const message =
        streamError instanceof StreamError
          ? `Провайдер ${hostname} прервал генерацию: ${streamError.message}`
          : `Соединение с ${hostname} прервалось во время ответа. Попробуйте ещё раз.`;
      yield { type: 'error', message };
    } else {
      yield { type: 'done' };
    }
  } finally {
    cleanup();
  }
}

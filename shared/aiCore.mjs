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
/*  Локализация сообщений об ошибках (ru / en / zh)                    */
/* ------------------------------------------------------------------ */

const MESSAGES = {
  urlRequired: {
    ru: 'Укажите URL API в настройках ИИ.',
    en: 'Enter the API URL in the AI settings.',
    zh: '请在 AI 设置中填写 API 地址。',
  },
  urlInvalid: {
    ru: 'Некорректный URL API. Пример: https://api.openai.com/v1',
    en: 'Invalid API URL. Example: https://api.openai.com/v1',
    zh: 'API 地址无效。示例：https://api.openai.com/v1',
  },
  urlScheme: {
    ru: 'URL API должен начинаться с http:// или https://.',
    en: 'The API URL must start with http:// or https://.',
    zh: 'API 地址必须以 http:// 或 https:// 开头。',
  },
  urlCredentials: {
    ru: 'Не указывайте логин и пароль в URL API — используйте поле для ключа.',
    en: 'Do not put a username and password in the API URL — use the key field instead.',
    zh: '请不要在 API 地址中包含用户名和密码——请使用密钥输入框。',
  },
  providerFallback: { ru: 'провайдер', en: 'provider', zh: '提供商' },
  http400: {
    ru: 'Провайдер отклонил запрос. Проверьте название модели и URL API.',
    en: 'The provider rejected the request. Check the model name and API URL.',
    zh: '提供商拒绝了请求。请检查模型名称和 API 地址。',
  },
  http401: {
    ru: 'Неверный API-ключ. Проверьте ключ в настройках ИИ.',
    en: 'Invalid API key. Check the key in the AI settings.',
    zh: 'API 密钥无效。请在 AI 设置中检查密钥。',
  },
  http402: {
    ru: 'Закончились средства на балансе API-провайдера.',
    en: 'The API provider account is out of funds.',
    zh: 'API 提供商账户余额不足。',
  },
  http403: {
    ru: 'Доступ запрещён. Возможно, ключ не имеет прав на эту модель или регион ограничен.',
    en: 'Access denied. The key may not have access to this model, or the region is restricted.',
    zh: '访问被拒绝。密钥可能无权使用该模型，或所在地区受限。',
  },
  http404: {
    ru: 'Модель или URL API не найдены. Проверьте название модели и адрес в настройках.',
    en: 'Model or API URL not found. Check the model name and URL in the settings.',
    zh: '未找到模型或 API 地址。请在设置中检查模型名称和地址。',
  },
  http422: {
    ru: 'Провайдер не принял параметры запроса. Проверьте название модели.',
    en: 'The provider did not accept the request parameters. Check the model name.',
    zh: '提供商不接受请求参数。请检查模型名称。',
  },
  http429: {
    ru: 'Слишком много запросов или закончилась квота. Подождите немного и попробуйте снова.',
    en: 'Too many requests or the quota is exhausted. Wait a bit and try again.',
    zh: '请求过多或配额已用完。请稍等片刻后重试。',
  },
  http5xx: {
    ru: 'Сервер ИИ временно недоступен (HTTP {status}). Попробуйте ещё раз чуть позже.',
    en: 'The AI server is temporarily unavailable (HTTP {status}). Try again a bit later.',
    zh: 'AI 服务器暂时不可用（HTTP {status}）。请稍后再试。',
  },
  httpOther: {
    ru: 'Провайдер вернул ошибку HTTP {status}.',
    en: 'The provider returned HTTP error {status}.',
    zh: '提供商返回了 HTTP 错误 {status}。',
  },
  httpDetail: {
    ru: '{base} Ответ {hostname}: {detail}',
    en: '{base} Response from {hostname}: {detail}',
    zh: '{base} {hostname} 的响应：{detail}',
  },
  timeout: {
    ru: 'Превышено время ожидания ответа от {hostname}. Проверьте интернет-соединение и повторите попытку.',
    en: 'Timed out waiting for a response from {hostname}. Check your internet connection and try again.',
    zh: '等待 {hostname} 响应超时。请检查网络连接后重试。',
  },
  dns: {
    ru: 'Не удалось найти сервер {hostname}. Проверьте URL API и подключение к интернету.',
    en: 'Could not find the server {hostname}. Check the API URL and your internet connection.',
    zh: '找不到服务器 {hostname}。请检查 API 地址和网络连接。',
  },
  refused: {
    ru: 'Не удалось подключиться к {hostname}: соединение отклонено. Если это локальный сервер (например, Ollama), убедитесь, что он запущен.',
    en: 'Could not connect to {hostname}: connection refused. If this is a local server (such as Ollama), make sure it is running.',
    zh: '无法连接到 {hostname}：连接被拒绝。如果这是本地服务器（例如 Ollama），请确认它正在运行。',
  },
  ssl: {
    ru: 'Не удалось проверить SSL-сертификат {hostname}. Проверьте системное время или используйте корректный https-адрес.',
    en: 'Could not verify the SSL certificate for {hostname}. Check the system time or use a valid https address.',
    zh: '无法验证 {hostname} 的 SSL 证书。请检查系统时间或使用有效的 https 地址。',
  },
  connect: {
    ru: 'Не удалось подключиться к {hostname}. Проверьте интернет-соединение, URL API и повторите попытку.',
    en: 'Could not connect to {hostname}. Check your internet connection, the API URL and try again.',
    zh: '无法连接到 {hostname}。请检查网络连接和 API 地址后重试。',
  },
  modelsUnsupported: {
    ru: 'Провайдер {hostname} не поддерживает получение списка моделей через /models. Вы можете ввести название модели вручную.',
    en: 'The provider {hostname} does not support fetching the model list via /models. You can enter the model name manually.',
    zh: '提供商 {hostname} 不支持通过 /models 获取模型列表。您可以手动输入模型名称。',
  },
  modelsUnexpected: {
    ru: 'Провайдер {hostname} вернул неожиданный ответ вместо списка моделей.',
    en: 'The provider {hostname} returned an unexpected response instead of a model list.',
    zh: '提供商 {hostname} 返回了意外的响应，而非模型列表。',
  },
  providerErrorGenerating: {
    ru: 'Провайдер вернул ошибку во время генерации.',
    en: 'The provider returned an error during generation.',
    zh: '提供商在生成过程中返回了错误。',
  },
  providerErrorFallback: {
    ru: 'Провайдер вернул ошибку.',
    en: 'The provider returned an error.',
    zh: '提供商返回了错误。',
  },
  modelRequired: {
    ru: 'Укажите название модели в настройках ИИ.',
    en: 'Enter the model name in the AI settings.',
    zh: '请在 AI 设置中填写模型名称。',
  },
  messagesRequired: {
    ru: 'В запросе нет сообщений для ИИ.',
    en: 'The request contains no messages for the AI.',
    zh: '请求中没有发送给 AI 的消息。',
  },
  messagesInvalid: {
    ru: 'Некорректный формат сообщений для ИИ.',
    en: 'Invalid message format for the AI.',
    zh: '发送给 AI 的消息格式无效。',
  },
  providerStreamInterrupted: {
    ru: 'Провайдер {hostname} прервал генерацию: {message}',
    en: 'The provider {hostname} interrupted generation: {message}',
    zh: '提供商 {hostname} 中断了生成：{message}',
  },
  providerUnexpectedAnswer: {
    ru: 'Провайдер {hostname} вернул неожиданный ответ. Попробуйте другую модель или проверьте URL API.',
    en: 'The provider {hostname} returned an unexpected response. Try another model or check the API URL.',
    zh: '提供商 {hostname} 返回了意外的响应。请尝试其他模型或检查 API 地址。',
  },
  providerReturnedError: {
    ru: 'Провайдер {hostname} вернул ошибку: {message}',
    en: 'The provider {hostname} returned an error: {message}',
    zh: '提供商 {hostname} 返回了错误：{message}',
  },
  readFailed: {
    ru: 'Не удалось прочитать ответ {hostname}.',
    en: 'Could not read the response from {hostname}.',
    zh: '无法读取 {hostname} 的响应。',
  },
  connectionInterrupted: {
    ru: 'Соединение с {hostname} прервалось во время ответа. Попробуйте ещё раз.',
    en: 'The connection to {hostname} was interrupted during the response. Try again.',
    zh: '与 {hostname} 的连接在响应过程中中断。请重试。',
  },
  aborted: { ru: 'Запрос отменён', en: 'Request cancelled', zh: '请求已取消' },
};

export function normalizeLang(lang) {
  return lang === 'en' || lang === 'zh' ? lang : 'ru';
}

function msg(lang, key, params) {
  const l = normalizeLang(lang);
  const template = MESSAGES[key]?.[l] ?? MESSAGES[key]?.ru ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (params[name] ?? match));
}

/* ------------------------------------------------------------------ */
/*  Адреса, заголовки и понятные сообщения об ошибках                  */
/* ------------------------------------------------------------------ */

export function normalizeBaseUrl(input, lang = 'ru') {
  if (typeof input !== 'string' || !input.trim()) {
    throw new AiProxyError(400, msg(lang, 'urlRequired'));
  }
  let raw = input.trim().replace(/\/+$/, '');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new AiProxyError(400, msg(lang, 'urlInvalid'));
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AiProxyError(400, msg(lang, 'urlScheme'));
  }
  if (url.username || url.password) {
    throw new AiProxyError(400, msg(lang, 'urlCredentials'));
  }
  raw = raw.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '').replace(/\/+$/, '');
  return raw;
}

export function hostLabel(baseUrl, lang = 'ru') {
  try {
    return new URL(baseUrl).host;
  } catch {
    return msg(lang, 'providerFallback');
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

export function friendlyProviderError(status, rawBody, hostname, lang = 'ru') {
  const detail = extractUpstreamDetail(rawBody);
  let base;
  switch (status) {
    case 400:
      base = msg(lang, 'http400');
      break;
    case 401:
      base = msg(lang, 'http401');
      break;
    case 402:
      base = msg(lang, 'http402');
      break;
    case 403:
      base = msg(lang, 'http403');
      break;
    case 404:
      base = msg(lang, 'http404');
      break;
    case 422:
      base = msg(lang, 'http422');
      break;
    case 429:
      base = msg(lang, 'http429');
      break;
    default:
      base =
        status >= 500 ? msg(lang, 'http5xx', { status }) : msg(lang, 'httpOther', { status });
  }
  const combined = detail ? msg(lang, 'httpDetail', { base, hostname, detail }) : base;
  return combined.length > 700 ? `${combined.slice(0, 699)}…` : combined;
}

export function networkErrorMessage(error, hostname, timedOut, lang = 'ru') {
  if (timedOut) {
    return msg(lang, 'timeout', { hostname });
  }
  const code = error?.cause?.code || error?.code || '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return msg(lang, 'dns', { hostname });
  }
  if (code === 'ECONNREFUSED') {
    return msg(lang, 'refused', { hostname });
  }
  if (code === 'CERT_HAS_EXPIRED' || code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
    return msg(lang, 'ssl', { hostname });
  }
  return msg(lang, 'connect', { hostname });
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

function abortError(lang = 'ru') {
  return new DOMException(msg(lang, 'aborted'), 'AbortError');
}

/* ------------------------------------------------------------------ */
/*  Список моделей: GET {baseUrl}/models                               */
/* ------------------------------------------------------------------ */

export async function requestModels({ baseUrl: rawBaseUrl, apiKey: rawApiKey = '', lang = 'ru', signal } = {}) {
  const baseUrl = normalizeBaseUrl(rawBaseUrl, lang);
  const apiKey = typeof rawApiKey === 'string' ? rawApiKey.trim() : '';
  const hostname = hostLabel(baseUrl, lang);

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
      if (aborted) throw abortError(lang);
      throw new AiProxyError(timedOut ? 504 : 502, networkErrorMessage(error, hostname, timedOut, lang));
    }

    let text;
    try {
      text = await upstream.text();
    } catch (error) {
      if (aborted) throw abortError(lang);
      throw new AiProxyError(timedOut ? 504 : 502, networkErrorMessage(error, hostname, timedOut, lang));
    }

    if (!upstream.ok) {
      let message = friendlyProviderError(upstream.status, text, hostname, lang);
      if (upstream.status === 404) {
        message = msg(lang, 'modelsUnsupported', { hostname });
      }
      throw new AiProxyError(upstream.status, message);
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new AiProxyError(502, msg(lang, 'modelsUnexpected', { hostname }));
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

export function extractDeltaFromChunk(json, lang = 'ru') {
  if (!json || typeof json !== 'object') return { text: '', done: false };
  if (json.error) {
    const message =
      typeof json.error === 'string'
        ? json.error
        : json.error?.message || msg(lang, 'providerErrorGenerating');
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

export function extractMessageFromJson(json, lang = 'ru') {
  if (json?.error) {
    const message =
      typeof json.error === 'string' ? json.error : json.error?.message || msg(lang, 'providerErrorFallback');
    throw new StreamError(String(message));
  }
  const choice = Array.isArray(json?.choices) ? json.choices[0] : undefined;
  return contentToText(choice?.message?.content) || (typeof choice?.text === 'string' ? choice.text : '');
}

export function validateChatPayload(body) {
  const source = body && typeof body === 'object' ? body : {};
  const lang = normalizeLang(source.lang);
  const baseUrl = normalizeBaseUrl(source.baseUrl, lang);
  const apiKey = typeof source.apiKey === 'string' ? source.apiKey.trim() : '';
  const model = typeof source.model === 'string' ? source.model.trim() : '';
  if (!model) throw new AiProxyError(400, msg(lang, 'modelRequired'));
  if (!Array.isArray(source.messages) || source.messages.length === 0) {
    throw new AiProxyError(400, msg(lang, 'messagesRequired'));
  }
  const messages = source.messages.map((message) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !['system', 'user', 'assistant'].includes(message.role) ||
      typeof message.content !== 'string'
    ) {
      throw new AiProxyError(400, msg(lang, 'messagesInvalid'));
    }
    return { role: message.role, content: message.content };
  });
  return { baseUrl, apiKey, model, messages, lang };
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
  const { baseUrl, apiKey, model, messages, lang } = validateChatPayload(body);
  const hostname = hostLabel(baseUrl, lang);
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
      throw new AiProxyError(timedOut ? 504 : 502, networkErrorMessage(error, hostname, timedOut, lang));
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
      throw new AiProxyError(upstream.status, friendlyProviderError(upstream.status, rawText, hostname, lang));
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
          throw new StreamError(msg(lang, 'providerUnexpectedAnswer', { hostname }));
        }
        const content = extractMessageFromJson(json, lang);
        if (content) yield { type: 'delta', text: content };
        yield { type: 'done' };
      } catch (error) {
        if (aborted) return;
        if (error instanceof AiProxyError) throw error;
        if (error instanceof StreamError) {
          throw new AiProxyError(502, msg(lang, 'providerReturnedError', { hostname, message: error.message }));
        }
        throw new AiProxyError(502, msg(lang, 'readFailed', { hostname }));
      }
      return;
    }

    if (!upstream.body) {
      throw new AiProxyError(502, msg(lang, 'connectionInterrupted', { hostname }));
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
        const { text } = extractDeltaFromChunk(json, lang);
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
          ? msg(lang, 'providerStreamInterrupted', { hostname, message: streamError.message })
          : msg(lang, 'connectionInterrupted', { hostname });
      yield { type: 'error', message };
    } else {
      yield { type: 'done' };
    }
  } finally {
    cleanup();
  }
}

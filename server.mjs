#!/usr/bin/env node
/**
 * LogCraft — локальный сервер для браузерной версии и режима разработки.
 * Отдаёт собранный интерфейс из dist/ и проксирует запросы к OpenAI-совместимым API.
 * Логика запросов к провайдерам живёт в shared/aiCore.mjs. Настольное
 * приложение (Tauri) использует собственный нативный модуль src-tauri/src/ai.rs.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import {
  AiProxyError,
  MAX_BODY_BYTES,
  requestModels,
  streamChatEvents,
  validateChatPayload,
} from './shared/aiCore.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4317);
const APP_NAME = 'logcraft';
const VERSION = '1.0.0';
const OPEN_BROWSER = !process.argv.includes('--no-open') && process.env.NO_OPEN !== '1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/*  HTTP-утилиты                                                       */
/* ------------------------------------------------------------------ */

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: { message } });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, 'Слишком большой запрос. Уменьшите объём лога для ИИ в настройках.'));
      } else {
        resolve(Buffer.concat(chunks).toString('utf8'));
      }
    });
    req.on('error', () => reject(new HttpError(400, 'Не удалось прочитать тело запроса.')));
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'Некорректный JSON в теле запроса.');
  }
}

/* ------------------------------------------------------------------ */
/*  /api/ai/models                                                     */
/* ------------------------------------------------------------------ */

async function handleModels(req, res) {
  const body = await readJson(req);
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', onClose);
  try {
    const models = await requestModels({
      baseUrl: body.baseUrl,
      apiKey: body.apiKey,
      lang: body.lang,
      signal: controller.signal,
    });
    if (res.destroyed || res.writableEnded) return;
    sendJson(res, 200, { models });
  } catch (error) {
    if (res.destroyed || res.writableEnded) return;
    if (error instanceof AiProxyError) {
      sendError(res, error.status, error.message);
    } else if (error?.name === 'AbortError') {
      // клиент закрыл соединение
    } else {
      sendError(res, 502, 'Не удалось получить список моделей. Повторите попытку.');
    }
  } finally {
    res.off('close', onClose);
  }
}

/* ------------------------------------------------------------------ */
/*  /api/ai/chat (SSE)                                                 */
/* ------------------------------------------------------------------ */

async function handleChat(req, res) {
  const body = await readJson(req);
  validateChatPayload(body);

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', onClose);

  let headersSent = false;
  const emit = (payload) => {
    if (res.writableEnded || res.destroyed) return;
    if (!headersSent) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...SECURITY_HEADERS,
      });
      res.flushHeaders?.();
      headersSent = true;
    }
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    for await (const event of streamChatEvents(body, { signal: controller.signal })) {
      if (res.destroyed || res.writableEnded) break;
      emit(event);
      if (event.type === 'done' || event.type === 'error') break;
    }
  } catch (error) {
    if (res.destroyed || res.writableEnded) return;
    if (error instanceof AiProxyError) {
      if (headersSent) emit({ type: 'error', message: error.message });
      else sendError(res, error.status, error.message);
    } else if (error?.name === 'AbortError') {
      // клиент закрыл соединение
    } else if (headersSent) {
      emit({ type: 'error', message: 'Соединение с провайдером прервалось. Попробуйте ещё раз.' });
    } else {
      sendError(res, 502, 'Не удалось выполнить запрос к ИИ. Повторите попытку.');
    }
  } finally {
    res.off('close', onClose);
    if (!res.writableEnded && !res.destroyed) {
      if (headersSent) res.end();
      else sendError(res, 502, 'Не удалось выполнить запрос к ИИ. Повторите попытку.');
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Статика                                                            */
/* ------------------------------------------------------------------ */

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, 'Метод не поддерживается.');
    return;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendError(res, 400, 'Некорректный путь.');
    return;
  }

  const relative = decoded.replace(/^\/+/, '');
  const indexFile = path.join(DIST, 'index.html');

  let filePath = path.resolve(DIST, relative || 'index.html');
  if (filePath !== DIST && !filePath.startsWith(DIST + path.sep)) {
    sendError(res, 403, 'Доступ запрещён.');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath);
    }
  } catch {
    // SPA-фолбэк: неизвестный путь отдаёт index.html, если это не похоже на файл ассета.
    if (path.extname(relative)) {
      sendError(res, 404, 'Файл не найден.');
      return;
    }
    filePath = indexFile;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Интерфейс LogCraft ещё не собран. Выполните «npm run build» или запустите «npm start».');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const isAsset = relative.startsWith('assets/');
  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...SECURITY_HEADERS,
  };

  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  res.writeHead(200, headers);
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    res.destroy();
  });
  stream.pipe(res);
}

/* ------------------------------------------------------------------ */
/*  Маршрутизация                                                      */
/* ------------------------------------------------------------------ */

async function handleRequest(req, res) {
  let pathname;
  try {
    pathname = new URL(req.url, `http://${HOST}:${PORT}`).pathname;
  } catch {
    sendError(res, 400, 'Некорректный запрос.');
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, app: APP_NAME, version: VERSION, offlineAnalysis: true });
    return;
  }

  if (pathname.startsWith('/api/')) {
    if (req.method !== 'POST') {
      sendError(res, 405, 'Метод не поддерживается. Используйте POST.');
      return;
    }
    if (pathname === '/api/ai/models') {
      await handleModels(req, res);
      return;
    }
    if (pathname === '/api/ai/chat') {
      await handleChat(req, res);
      return;
    }
    sendError(res, 404, 'Неизвестный метод API.');
    return;
  }

  await serveStatic(req, res, pathname);
}

/* ------------------------------------------------------------------ */
/*  Запуск                                                             */
/* ------------------------------------------------------------------ */

function openBrowser(url) {
  const platform = process.platform;
  const command =
    platform === 'win32'
      ? `start "" "${url}"`
      : platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(command, { windowsHide: true }, () => undefined);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return;
    }
    if (error instanceof HttpError || error instanceof AiProxyError) {
      sendError(res, error.status, error.message);
    } else {
      console.error('[LogCraft] Внутренняя ошибка сервера:', error?.message || error);
      sendError(res, 500, 'Внутренняя ошибка локального сервера LogCraft.');
    }
  });
});

server.on('error', async (error) => {
  if (error?.code === 'EADDRINUSE') {
    const url = `http://${HOST}:${PORT}`;
    try {
      const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2000) });
      const data = await response.json();
      if (data?.app === APP_NAME) {
        console.log(`LogCraft уже запущен: ${url}`);
        if (OPEN_BROWSER) openBrowser(url);
        process.exit(0);
      }
    } catch {
      // порт занят другим приложением
    }
    console.error(
      `Порт ${PORT} уже занят другой программой. Закройте её или запустите LogCraft с другим портом: set PORT=4318 && npm start`,
    );
    process.exit(1);
    return;
  }
  console.error('[LogCraft] Не удалось запустить сервер:', error?.message || error);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`LogCraft запущен: ${url}`);
  console.log('Офлайн-анализ работает без интернета. Для ИИ-разбора добавьте API-ключ в настройках.');
  console.log('Для остановки нажмите Ctrl+C.');
  if (OPEN_BROWSER) openBrowser(url);
});

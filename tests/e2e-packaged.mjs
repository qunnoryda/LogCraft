/* ==========================================================================
   LogCraft Desktop — проверка собранного приложения release/LogCraft.exe
   (нативный exe на Tauri + WebView2, без Electron).

   Запускает переносимый exe как обычную программу, подключается к его окну
   по отладочному протоколу WebView2 (включается только через переменную
   LOGCRAFT_DEBUG_PORT) и проверяет офлайн-анализ и ИИ-разбор через тестовый
   мок провайдера.

   Запуск: npm run test:app  (после npm run build:app)
   ========================================================================== */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'screenshots');
const EXE = process.env.LOGCRAFT_EXE || path.join(ROOT, 'release', 'LogCraft.exe');
const CDP_PORT = Number(process.env.CDP_PORT || 9333);
const MOCK_PORT = Number(process.env.MOCK_PORT || 4398);
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}/v1`;
const API_KEY = 'test-key-123456';

const MOCK_MODELS = ['mock-1-ok', 'mock-2-error', 'mock-3-slow', 'mock-4-empty'];
const OK_ANSWER = [
  '## Краткий вывод\n\nИгра не запускается из-за **несовместимой версии Java**: установлена Java 17, а Minecraft 1.21.1 требует Java 21.\n\n',
  '## Первопричина\n\nКласс `net.fabricmc.loader.impl.launch.knot.KnotClient` скомпилирован под class file version 65, что соответствует Java 21.\n\n',
  '## Что происходит в логе\n\n- В строке 21 возникает `UnsupportedClassVersionError`.\n- Загрузчик Fabric не может создать главный класс.\n\n',
  '## План исправления\n\n1. Установите **Java 21** (Temurin или Oracle JDK).\n2. В лаунчере укажите новую Java в настройках установки.\n3. Запустите игру снова.\n\n',
  '## Если не помогло\n\n| Проверка | Ожидаемый результат |\n| --- | --- |\n| `java -version` | `openjdk version "21"` |\n',
].join('');

const results = [];
let currentSection = '';

function section(name) {
  currentSection = name;
  console.log(`\n── ${name}`);
}

function check(condition, message, details = '') {
  const ok = Boolean(condition);
  results.push({ section: currentSection, ok, message });
  console.log(`${ok ? '  ✓' : '  ✗'} ${message}${!ok && details ? ` — ${details}` : ''}`);
  return ok;
}

function equal(actual, expected, message) {
  return check(actual === expected, message, `получено ${JSON.stringify(actual)}, ожидалось ${JSON.stringify(expected)}`);
}

function includes(haystack, needle, message) {
  return check(
    typeof haystack === 'string' && haystack.includes(needle),
    message,
    `фрагмент ${JSON.stringify(needle)} не найден`,
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startMockServer() {
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    const url = new URL(req.url, `http://127.0.0.1:${MOCK_PORT}`);
    const authorized = req.headers.authorization === `Bearer ${API_KEY}`;

    if (req.method === 'GET' && url.pathname === '/v1/models') {
      if (!authorized) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Incorrect API key provided' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: MOCK_MODELS.map((id) => ({ id, object: 'model' })) }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
      if (!authorized) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Incorrect API key provided: invalid-key' } }));
        return;
      }
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Bad JSON' } }));
        return;
      }
      const model = body.model;
      if (model === 'mock-2-error') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Incorrect API key provided: test-key-123456' } }));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const send = (text) => {
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text } }] })}\n\n`);
      };
      const finish = () => {
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      };
      if (model === 'mock-4-empty') {
        finish();
        return;
      }
      if (model === 'mock-3-slow') {
        let closed = false;
        res.on('close', () => {
          closed = true;
        });
        send('## Краткий вывод\n\nНачинаю подробный разбор…\n\n');
        for (let i = 0; i < 80 && !closed; i += 1) {
          await sleep(200);
          if (closed) break;
          send(`Строка разбора номер ${i + 1}. `);
        }
        if (!closed) finish();
        return;
      }
      const pieces = OK_ANSWER.match(/[\s\S]{1,28}/g) || [];
      for (const piece of pieces) {
        if (res.destroyed) return;
        send(piece);
        await sleep(12);
      }
      finish();
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Not found' } }));
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(MOCK_PORT, '127.0.0.1', () => resolve(server));
  });
}

async function waitToast(page, text) {
  await page.waitForFunction(
    (needle) => Array.from(document.querySelectorAll('[data-testid="toast"]')).some((t) => t.textContent?.includes(needle)),
    text,
    { timeout: 6000 },
  );
}

async function shot(page, name) {
  await page.evaluate(() => {
    document.querySelectorAll('.toast-close').forEach((btn) => btn.click());
  });
  await sleep(350);
  await page.screenshot({ path: path.join(SHOTS, name) });
}

async function waitForCdp(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`, { signal: AbortSignal.timeout(1500) });
      if (response.ok) {
        const targets = await response.json();
        if (Array.isArray(targets) && targets.some((t) => t.type === 'page' && String(t.url || '').startsWith('http://tauri.localhost'))) {
          return true;
        }
      }
    } catch {
      // приложение ещё запускается
    }
    await sleep(350);
  }
  return false;
}

async function findAppPage(context, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const pages = context.pages();
    const ready = pages.find((candidate) => candidate.url().startsWith('http://tauri.localhost'));
    if (ready) return ready;
    await sleep(250);
  }
  return context.pages()[0] || null;
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // уже завершён
    }
  }
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  if (!fs.existsSync(EXE)) throw new Error(`Не найден ${EXE}. Сначала выполните npm run build:app.`);

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'logcraft-packaged-'));
  const mock = await startMockServer();
  let child = null;
  let browser = null;
  const consoleErrors = [];
  const pageErrors = [];

  try {
    /* ================= 1. Запуск без серверов ================= */
    section('1. Запуск переносимого LogCraft.exe (Tauri + WebView2)');
    child = spawn(EXE, [], {
      env: {
        ...process.env,
        LOGCRAFT_USER_DATA: userDataDir,
        LOGCRAFT_DEBUG_PORT: String(CDP_PORT),
      },
      stdio: 'ignore',
    });
    child.on('error', (error) => console.error('Ошибка запуска exe:', error.message));

    const cdpReady = await waitForCdp();
    check(cdpReady, 'Переносимый exe запустился и открыл окно приложения');
    if (!cdpReady) throw new Error('Приложение не открыло порт отладки вовремя');

    browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    const context = browser.contexts()[0];
    const page = await findAppPage(context);
    if (!page) throw new Error('Окно приложения не найдено среди целей WebView2');
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const requestedUrls = [];
    page.on('request', (request) => requestedUrls.push(request.url()));

    await page.waitForSelector('[data-testid="empty-state"]', { timeout: 30_000 });
    const url = page.url();
    check(url.startsWith('http://tauri.localhost'), 'Интерфейс загружен из встроенного хранилища WebView2 без сервера', url);
    equal(await page.title(), 'LogCraft — диагностика логов Minecraft', 'Заголовок окна на русском');
    const bridge = await page.evaluate(() => ({
      tauri: typeof window.__TAURI_INTERNALS__ === 'object' && window.__TAURI_INTERNALS__ !== null,
      hasRequire: typeof window.require !== 'undefined',
      hasProcess: typeof window.process !== 'undefined',
      hasNode: typeof window.module !== 'undefined',
    }));
    check(bridge.tauri, 'Нативный мост Tauri доступен интерфейсу');
    check(!bridge.hasRequire && !bridge.hasProcess && !bridge.hasNode, 'Renderer изолирован от Node.js и файловой системы');
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        manrope: document.fonts.check('16px "Manrope Variable"'),
        mono: document.fonts.check('16px "JetBrains Mono Variable"'),
      };
    });
    check(fonts.manrope && fonts.mono, 'Локальные шрифты встроены в приложение', JSON.stringify(fonts));
    const health = await page.evaluate(async () => {
      try {
        const r = await fetch('/api/health');
        const text = await r.text();
        return { ok: r.ok, isHtml: text.trimStart().toLowerCase().startsWith('<!doctype html') };
      } catch (error) {
        return { error: String(error) };
      }
    });
    check(health.ok === true && health.isHtml === true, 'HTTP-сервера с /api нет: встроенное хранилище отдаёт только файлы приложения', JSON.stringify(health));
    const listeningOnAppPort = await new Promise((resolve) => {
      const socket = http.get({ host: '127.0.0.1', port: 4317, path: '/api/health', timeout: 800 }, () => resolve(true));
      socket.on('error', () => resolve(false));
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
    });
    check(!listeningOnAppPort, 'Порт 4317 локального сервера никем не занят');
    await shot(page, 'desktop-01-empty.png');

    /* ================= 2. Офлайн-анализ ================= */
    section('2. Офлайн-анализ и исходный лог');
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    includes((await page.textContent('[data-testid="issue-detail"]')) || '', 'Java', 'Пример распознан локально');
    const evidenceCount = await page.locator('.evidence-item').count();
    check(evidenceCount >= 1, `Улики с номерами строк найдены (${evidenceCount})`);
    await page.locator('.evidence-item').first().click();
    await page.waitForSelector('[data-testid="raw-log-modal"]');
    await page.waitForSelector('.log-line.is-highlight');
    check(true, 'Клик по улике открывает исходный лог на нужной строке');
    await page.screenshot({ path: path.join(SHOTS, 'desktop-02-raw.png') });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="raw-log-modal"]', { state: 'detached' });

    /* ================= 3. Настройки и ИИ без ключа ================= */
    section('3. Сценарий «Улучшить с ИИ» без ключа → настройки');
    await page.click('[data-testid="improve-ai"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    check(await page.isVisible('[data-testid="pending-ai-banner"]'), 'После «Улучшить с ИИ» открыты настройки с ожиданием');
    includes((await page.textContent('[data-testid="save-settings"]')) || '', 'Сохранить и запустить ИИ', 'Кнопка сохранения ждёт запуска ИИ');

    await page.click('[data-testid="theme-option-light"]');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light', 'Светлая тема применяется сразу');
    await page.click('[data-testid="theme-option-midnight"]');
    await page.screenshot({ path: path.join(SHOTS, 'desktop-03-settings-midnight.png') });
    await page.click('[data-testid="theme-option-dark"]');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'Тёмная тема возвращена');

    await page.click('[data-testid="provider-custom"]');
    await page.fill('[data-testid="base-url-input"]', MOCK_URL);
    await page.fill('[data-testid="api-key-input"]', 'wrong-key');
    await page.click('[data-testid="load-models"]');
    await page.waitForSelector('[data-testid="connection-status"].is-error');
    includes((await page.textContent('[data-testid="connection-status"]')) || '', 'Неверный API-ключ', 'Неверный ключ отклонён с понятным текстом');

    await page.fill('[data-testid="api-key-input"]', API_KEY);
    await page.click('[data-testid="load-models"]');
    await page.waitForSelector('[data-testid="connection-status"].is-ok');
    includes((await page.textContent('[data-testid="connection-status"]')) || '', 'Доступно моделей: 4', 'Список моделей загружен напрямую из приложения');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-1-ok', 'Модель подставлена автоматически');

    // Выпадающий список моделей из нативного моста
    await page.click('[data-testid="model-toggle"]');
    await page.waitForSelector('[data-testid="model-dropdown"]');
    equal(
      await page.locator('[data-testid="model-dropdown"] [role="option"]').count(),
      4,
      'В выпадающем списке видны все 4 модели, полученные приложением',
    );
    await page.fill('[data-testid="model-input"]', 'mock-4');
    await page.click('[data-testid="model-option-mock-4-empty"]');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-4-empty', 'Модель выбирается из списка в настольной версии');
    await page.fill('[data-testid="model-input"]', '');
    await page.click('[data-testid="model-option-mock-1-ok"]');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-1-ok', 'Модель для ИИ-разбора выбрана из списка');

    /* ================= 4. ИИ-стриминг ================= */
    section('4. Автозапуск ИИ и потоковый Markdown-ответ');
    await page.click('[data-testid="save-settings"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.waitForSelector('[data-testid="ai-result"]');
    const sawStreaming = await page.evaluate(async () => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const status = document.querySelector('[data-testid="ai-status"]')?.textContent || '';
        const content = document.querySelector('[data-testid="ai-content"]')?.textContent || '';
        if (status.includes('Генерирует') && content.length > 0) return true;
        await new Promise((r) => setTimeout(r, 25));
      }
      return false;
    });
    check(sawStreaming, 'Во время ответа видны статус «Генерирует…» и печатающийся текст');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="ai-status"]')?.textContent?.includes('Готово'),
      undefined,
      { timeout: 15_000 },
    );
    const aiText = (await page.textContent('[data-testid="ai-content"]')) || '';
    includes(aiText, 'Краткий вывод', 'Markdown-ответ получен полностью');
    includes(aiText, 'Java 21', 'Текст ответа содержит рекомендацию');
    check((await page.locator('[data-testid="ai-content"] h2').count()) >= 2, 'Заголовки Markdown отрисованы');
    check((await page.locator('[data-testid="ai-content"] table').count()) === 1, 'GFM-таблица отрисована');
    await shot(page, 'packaged-02-ai-done.png');

    await page.click('[data-testid="ai-copy"]');
    await waitToast(page, 'скопирован');
    check(true, 'Кнопка копирования сообщает об успехе');

    /* ================= 5. Ошибки, пустой ответ, остановка ================= */
    section('5. Ошибки провайдера, пустой ответ и остановка');
    const runWithModel = async (model) => {
      await page.click('[data-testid="nav-settings"]');
      await page.waitForSelector('[data-testid="settings-page"]');
      await page.click('[data-testid="provider-custom"]');
      await page.fill('[data-testid="model-input"]', model);
      await page.click('[data-testid="save-settings"]');
      await waitToast(page, 'Настройки сохранены');
      await page.click('[data-testid="nav-analysis"]');
      await page.waitForSelector('[data-testid="analysis-page"]');
      await page.click('[data-testid="tab-local"]');
      await page.click('[data-testid="improve-ai"]');
    };

    await runWithModel('mock-2-error');
    await page.waitForSelector('[data-testid="ai-error"]');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'Неверный API-ключ', 'Ошибка 401 показана понятным текстом');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'Incorrect API key', 'Техническая деталь ответа сохранена');

    await runWithModel('mock-4-empty');
    await page.waitForSelector('[data-testid="ai-error"]');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'пустой ответ', 'Пустой ответ модели обработан');

    await runWithModel('mock-3-slow');
    await page.waitForSelector('[data-testid="ai-content"]');
    await page.waitForSelector('[data-testid="ai-stop"]');
    check(true, 'Во время медленной генерации доступна кнопка «Остановить»');
    await page.click('[data-testid="ai-stop"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="ai-status"]')?.textContent?.includes('Остановлено'));
    const stoppedLength = ((await page.textContent('[data-testid="ai-content"]')) || '').length;
    await sleep(700);
    const stoppedLengthAfter = ((await page.textContent('[data-testid="ai-content"]')) || '').length;
    equal(stoppedLengthAfter, stoppedLength, 'После остановки текст больше не дописывается');

    /* ================= 6. Сохранение между запусками ================= */
    section('6. Сохранение настроек и отсутствие обращений к серверам');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="empty-state"]');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'Тема сохранилась после перезагрузки');
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.click('[data-testid="tab-ai"]');
    await page.waitForSelector('[data-testid="ai-intro"]');
    includes((await page.textContent('[data-testid="ai-intro"]')) || '', 'mock-3-slow', 'Сохранённая модель на месте');
    check(await page.isVisible('[data-testid="ai-run-intro"]'), 'Кнопка запуска ИИ доступна сразу');

    const badRequests = requestedUrls.filter((u) => /^https?:\/\//i.test(u) && !u.startsWith('http://tauri.localhost/') && !u.startsWith('http://ipc.localhost/'));
    check(badRequests.length === 0, 'Интерфейс не обращается ни к локальным серверам, ни к провайдеру напрямую', badRequests.slice(0, 3).join(', '));

    section('7. Языки интерфейса в настольной версии');
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('[data-testid="language-option-en"]');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', 'Settings', 'Английский язык переключается сразу');
    await page.click('[data-testid="language-option-zh"]');
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', '设置', 'Китайский язык переключается сразу');
    await page.click('[data-testid="language-option-ru"]');
    await page.waitForFunction(() => document.documentElement.lang === 'ru');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', 'Настройки', 'Русский язык возвращается');

    section('8. Чистота консоли');
    const realErrors = consoleErrors.filter((e) => !/Failed to load resource: the server responded with a status of/.test(e));
    check(realErrors.length === 0, 'В консоли нет неожиданных ошибок', realErrors.slice(0, 5).join(' | '));
    check(pageErrors.length === 0, 'Нет необработанных исключений', pageErrors.slice(0, 5).join(' | '));
  } catch (error) {
    results.push({ section: currentSection, ok: false, message: `Исключение: ${error.message}` });
    console.error(`\n✗ Исключение в секции «${currentSection}»:`, error);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (child) killTree(child.pid);
    await sleep(500);
    // закрываем оставшиеся процессы WebView2, запущенные этим exe
    if (process.platform === 'win32') {
      spawnSync('powershell', [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -like '*${userDataDir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
      ]);
    }
    mock.close();
    await sleep(300);
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${'═'.repeat(64)}`);
  console.log(`Проверок: ${results.length} · успешно: ${results.length - failed.length} · провалено: ${failed.length}`);
  if (failed.length > 0) {
    console.log('\nПроваленные проверки:');
    for (const item of failed) console.log(`  ✗ [${item.section}] ${item.message}`);
  }
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

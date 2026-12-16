/* ==========================================================================
   LogCraft — сквозные проверки в реальном браузере (playwright-core + Chrome)
   Запуск: npm run test:e2e  (при необходимости сам поднимает сервер и мок ИИ)
   ========================================================================== */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'screenshots');
const BASE = process.env.LOGCRAFT_URL || 'http://127.0.0.1:4317';
const MOCK_PORT = Number(process.env.MOCK_PORT || 4399);
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}/v1`;
const API_KEY = 'test-key-123456';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

function findBrowser() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  const cache = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache).filter((name) => name.startsWith('chromium-'))) {
      for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
        const p = path.join(cache, dir, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  throw new Error('Не найден Chrome/Edge. Укажите CHROME_PATH.');
}

/* ------------------------------ Мини-фреймворк ------------------------------ */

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

/* ------------------------------ Мок OpenAI-сервера ------------------------------ */

const MOCK_MODELS = ['mock-1-ok', 'mock-2-error', 'mock-3-slow', 'mock-4-empty'];

const OK_ANSWER = [
  '## Краткий вывод\n\nИгра не запускается из-за **несовместимой версии Java**: установлена Java 17, а Minecraft 1.21.1 требует Java 21.\n\n',
  '## Первопричина\n\nКласс `net.fabricmc.loader.impl.launch.knot.KnotClient` скомпилирован под class file version 65, что соответствует Java 21. Ваша Java 17 понимает только до version 61.\n\n',
  '## Что происходит в логе\n\n- В строке 21 возникает `UnsupportedClassVersionError`.\n- Загрузчик Fabric не может создать главный класс и завершает работу.\n\n',
  '## План исправления\n\n1. Установите **Java 21** (Temurin или Oracle JDK).\n2. В лаунчере укажите новую Java в настройках установки.\n3. Запустите игру снова и проверьте, что ошибка исчезла.\n\n',
  '## Если не помогло\n\n| Проверка | Ожидаемый результат |\n| --- | --- |\n| `java -version` | `openjdk version "21"` |\n| Настройки лаунчера | выбрана Java 21 |\n\n> Если лаунчер по-прежнему использует старую Java, переустановите установочную сборку Fabric.\n',
].join('');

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

      if (model === 'mock-5-reject') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'The model `mock-reject` does not exist' } }));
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

      // mock-ok: markdown-ответ кусками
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

/* ------------------------------ Сервер приложения ------------------------------ */

async function isAlive(url) {
  try {
    const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureAppServer() {
  if (await isAlive(BASE)) return null;
  const child = spawn(process.execPath, ['server.mjs', '--no-open'], {
    cwd: ROOT,
    env: { ...process.env, NO_OPEN: '1', PORT: new URL(BASE).port || '4317' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i += 1) {
    await sleep(250);
    if (await isAlive(BASE)) return child;
  }
  child.kill();
  throw new Error(`Сервер LogCraft не запустился на ${BASE}. Сначала выполните npm run build.`);
}

/* ------------------------------ Сценарии ------------------------------ */

async function waitToast(page, text) {
  await page.waitForFunction(
    (needle) => Array.from(document.querySelectorAll('[data-testid="toast"]')).some((t) => t.textContent?.includes(needle)),
    text,
    { timeout: 6000 },
  );
}

async function openClean(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="empty-state"]');
}

async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

/** Скриншот после завершения анимаций и без всплывающих уведомлений. */
async function shot(page, name, { fullPage = false } = {}) {
  await page.evaluate(() => {
    document.querySelectorAll('.toast-close').forEach((btn) => /** @type {HTMLElement} */ (btn).click());
  });
  await sleep(420);
  await page.screenshot({ path: path.join(SHOTS, name), fullPage });
}

/** Временный высокий вьюпорт, чтобы sticky-панель не перекрывала контент на fullPage-снимке. */
async function withTallViewport(page, height, fn) {
  const previous = page.viewportSize();
  await page.setViewportSize({ width: previous?.width || 1440, height });
  await sleep(200);
  try {
    await fn();
  } finally {
    await page.setViewportSize(previous || { width: 1440, height: 900 });
  }
}

async function fillCustomProvider(page, { url = MOCK_URL, key = API_KEY, model = 'mock-1-ok' } = {}) {
  await page.click('[data-testid="provider-custom"]');
  await page.fill('[data-testid="base-url-input"]', url);
  await page.fill('[data-testid="api-key-input"]', key);
  if (model !== null) await page.fill('[data-testid="model-input"]', model);
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });

  const mock = await startMockServer();
  const appServer = await ensureAppServer();
  const executablePath = findBrowser();
  const browser = await chromium.launch({ executablePath, headless: true });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || '';
    if (!/ERR_ABORTED|NS_BINDING_ABORTED/.test(failure)) failedRequests.push(`${request.method()} ${request.url()} — ${failure}`);
  });

  try {
    /* ============ 1. Пустое состояние ============ */
    section('1. Пустое состояние и шрифты');
    await openClean(page);
    check(await page.isVisible('[data-testid="empty-state"]'), 'Показано пустое состояние');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'Тема по умолчанию — dark');
    equal(await page.title(), 'LogCraft — диагностика логов Minecraft', 'Заголовок вкладки на русском');
    includes(await page.textContent('h1'), 'Найдите причину', 'Заголовок hero на месте');
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        manrope: document.fonts.check('16px "Manrope Variable"'),
        mono: document.fonts.check('16px "JetBrains Mono Variable"'),
        loaded: document.fonts.size,
      };
    });
    check(fonts.manrope && fonts.mono && fonts.loaded > 0, 'Локальные шрифты Manrope и JetBrains Mono загружены', JSON.stringify(fonts));
    check(await noOverflow(page), 'Нет горизонтальной прокрутки на 1440px');
    await shot(page, '01-empty-dark.png', { fullPage: true });

    /* ============ 2. Четыре примера ============ */
    section('2. Локальный анализ четырёх примеров');
    const samples = [
      { id: 'java-version', minIssues: 1, expect: 'Java' },
      { id: 'missing-dependency', minIssues: 1, expect: 'Sodium' },
      { id: 'out-of-memory', minIssues: 1, expect: 'памят' },
      { id: 'opengl', minIssues: 1, expect: 'OpenGL' },
    ];
    for (const sample of samples) {
      await openClean(page);
      await page.click(`[data-testid="example-${sample.id}"]`);
      await page.waitForSelector('[data-testid="analysis-page"]');
      const issueCount = await page.locator('.issue-item').count();
      const scoreText = (await page.textContent('[data-testid="health-score"]'))?.trim() || '';
      const score = Number(scoreText);
      check(issueCount >= sample.minIssues, `Пример «${sample.id}»: найдено проблем — ${issueCount}`);
      check(Number.isFinite(score) && score >= 0 && score <= 100, `Пример «${sample.id}»: оценка состояния ${score}`);
      const detailText = (await page.textContent('[data-testid="issue-detail"]')) || '';
      includes(detailText, sample.expect, `Пример «${sample.id}»: детали содержат «${sample.expect}»`);
      const evidenceCount = await page.locator('.evidence-item').count();
      check(evidenceCount > 0, `Пример «${sample.id}»: улики с номерами строк (${evidenceCount})`);
      const stepsCount = await page.locator('.step').count();
      check(stepsCount > 0, `Пример «${sample.id}»: шаги решения (${stepsCount})`);
      if (sample.id === 'java-version') {
        await shot(page, '02-analysis-java.png', { fullPage: true });
      }
      if (sample.id === 'opengl') {
        await shot(page, '03-analysis-opengl.png', { fullPage: true });
      }
    }

    /* ============ 3. Переключение проблем ============ */
    section('3. Список проблем и детали');
    await openClean(page);
    await page.click('[data-testid="example-missing-dependency"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    const items = page.locator('.issue-item');
    const itemCount = await items.count();
    check(itemCount >= 1, `В примере missing-dependency есть проблемы (${itemCount})`);
    if (itemCount > 1) {
      const firstTitle = (await page.textContent('.detail-title'))?.trim();
      await items.nth(1).click();
      const secondTitle = (await page.textContent('.detail-title'))?.trim();
      check(firstTitle !== secondTitle, 'Клик по другой проблеме меняет панель деталей', `${firstTitle} / ${secondTitle}`);
      check((await items.nth(1).getAttribute('class'))?.includes('is-active'), 'Выбранная проблема подсвечена');
      await items.nth(0).click();
    } else {
      check(true, 'В примере одна проблема — переключение проверим на другом сценарии');
    }

    /* ============ 4. Исходный лог ============ */
    section('4. Просмотр исходного лога и переход к улике');
    // Клик по улике открывает исходный лог сразу на нужной строке
    const firstEvidence = page.locator('.evidence-item').first();
    const evidenceLabel = (await firstEvidence.locator('.evidence-line').textContent()) || '';
    const lineNo = Number(evidenceLabel.replace(/\D+/g, ''));
    check(lineNo > 0, `Номер первой улики — ${lineNo}`);
    await firstEvidence.click();
    await page.waitForSelector('[data-testid="raw-log-modal"]');
    check(await page.isVisible('[data-testid="log-viewer"]'), 'Модальное окно исходного лога открылось по клику на улику');
    await page.waitForSelector('.log-line.is-highlight');
    const highlighted = page.locator('.log-line.is-highlight');
    equal(await highlighted.getAttribute('data-line'), String(lineNo), 'Подсвечена нужная строка улики');
    includes((await page.textContent('[data-testid="raw-range"]')) || '', 'Строки', 'Диапазон строк отображается');
    await shot(page, '04-raw-log.png');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="raw-log-modal"]', { state: 'detached' });

    // Обычное открытие исходного лога кнопкой в шапке
    await page.click('[data-testid="open-raw-log"]');
    await page.waitForSelector('[data-testid="raw-log-modal"]');
    const rangeText = (await page.textContent('[data-testid="raw-range"]'))?.trim() || '';
    includes(rangeText, 'Строки 1–', 'Диапазон строк начинается с 1');

    // Переход по номеру строки
    await page.fill('[data-testid="log-jump-input"]', '999999');
    await page.click('[data-testid="log-jump-submit"]');
    await page.waitForSelector('.raw-jump-error');
    includes((await page.textContent('.raw-jump-error')) || '', 'Введите номер строки', 'Неверный номер строки отклонён');

    const totalLines = await page.evaluate(() => {
      const sub = document.querySelector('.modal-sub')?.textContent || '';
      const m = sub.match(/([\d\s\u00a0]+)\s+строк/);
      return m ? Number(m[1].replace(/\D/g, '')) : 0;
    });
    check(totalLines > 0, `Всего строк в логе: ${totalLines}`);
    if (totalLines > 20) {
      await page.fill('[data-testid="log-jump-input"]', '2');
      await page.click('[data-testid="log-jump-submit"]');
      await page.waitForSelector('.log-line.is-highlight[data-line="2"]');
      check(true, 'Переход по номеру строки 2 работает');
    }
    await page.fill('[data-testid="log-jump-input"]', 'abc');
    await page.click('[data-testid="log-jump-submit"]');
    await page.waitForSelector('.raw-jump-error');

    // Кнопки «Показать ещё» для больших логов
    if (totalLines > 500) {
      check(await page.isVisible('[data-testid="log-more"]'), 'Для большого лога есть кнопка «Показать ещё»');
      await page.click('[data-testid="log-more"]');
      equal(
        await page.locator('.log-line').count(),
        1000,
        'После «Показать ещё» отображается 1000 строк',
      );
    }

    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="raw-log-modal"]', { state: 'detached' });
    check(true, 'Escape закрывает модальное окно');

    /* ============ 5. Вставка текста и валидация файлов ============ */
    section('5. Вставка лога, файлы и ошибки');
    await openClean(page);
    await page.click('[data-testid="hero-paste"]');
    await page.waitForSelector('[data-testid="paste-modal"]');
    check(await page.isDisabled('[data-testid="paste-submit"]'), 'Кнопка анализа неактивна при пустом поле');
    const pastedLog = '[12:00:00] [main/ERROR] java.lang.OutOfMemoryError: Java heap space\n[12:00:00] [main/INFO] Minecraft crashed.';
    await page.fill('[data-testid="paste-textarea"]', pastedLog);
    includes((await page.textContent('[data-testid="paste-meta"]')) || '', '2 строки', 'Счётчик строк работает');
    await shot(page, '05-paste-modal.png');
    await page.click('[data-testid="paste-submit"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    check(await page.isVisible('[data-testid="paste-modal"]') === false, 'После анализа модалка закрылась');
    includes((await page.textContent('.analysis-title')) || '', 'Вставленный лог.log', 'Имя вставленного лога по умолчанию');
    includes((await page.textContent('[data-testid="issue-detail"]')) || '', 'памят', 'Вставленный лог распознан (нехватка памяти)');

    // Неподдерживаемый файл
    await page.setInputFiles('[data-testid="file-input"]', {
      name: 'picture.png',
      mimeType: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]),
    });
    await waitToast(page, 'Неподдерживаемый файл');
    check(true, 'Неподдерживаемый тип файла отклонён с понятным сообщением');

    // Пустой .log
    await page.setInputFiles('[data-testid="file-input"]', {
      name: 'empty.log',
      mimeType: 'text/plain',
      buffer: Buffer.from('   \n\n  '),
    });
    await waitToast(page, 'Лог пустой');
    check(true, 'Пустой лог отклонён с сообщением');

    // Нормальный файл
    const fileLog = [
      '[10:00:00] [main/INFO] Loading Minecraft 1.21.1 with Fabric Loader 0.16.5',
      '[10:00:01] [main/ERROR] java.lang.UnsupportedClassVersionError: net/fabricmc/loader/impl/launch/knot/KnotClient has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0',
      '[10:00:01] [main/INFO] Minecraft crashed before the game could start.',
    ].join('\n');
    await page.setInputFiles('[data-testid="file-input"]', {
      name: 'latest.log',
      mimeType: 'text/plain',
      buffer: Buffer.from(fileLog, 'utf8'),
    });
    await page.waitForFunction(() => document.querySelector('.analysis-title')?.textContent?.includes('latest.log'));
    check(true, 'Загрузка файла latest.log через input работает');
    includes((await page.textContent('[data-testid="issue-detail"]')) || '', 'Java', 'Файл latest.log распознан как проблема с Java');

    // Чистый лог
    const cleanLog = [
      '[10:00:00] [main/INFO] Loading Minecraft 1.21.1 with Fabric Loader 0.16.5',
      '[10:00:01] [main/INFO] Sound engine started',
      '[10:00:02] [main/INFO] Created: 1024x512x4 minecraft:textures/atlas/blocks.png-atlas',
    ].join('\n');
    await page.setInputFiles('[data-testid="file-input"]', {
      name: 'clean.log',
      mimeType: 'text/plain',
      buffer: Buffer.from(cleanLog, 'utf8'),
    });
    await page.waitForSelector('[data-testid="clean-panel"]');
    check(true, 'Чистый лог показывает панель «Проблем не найдено»');
    equal((await page.textContent('.tab-count'))?.trim(), '0', 'Счётчик проблем для чистого лога — 0');
    await shot(page, '06-clean-log.png', { fullPage: true });

    /* ============ 6. Настройки: темы ============ */
    section('6. Настройки: темы и сохранение');
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    check(await page.isVisible('[data-testid="pending-ai-banner"]') === false, 'Без pendingAi баннер не показывается');
    for (const [theme, expected] of [
      ['light', 'light'],
      ['midnight', 'midnight'],
      ['dark', 'dark'],
    ]) {
      await page.click(`[data-testid="theme-option-${theme}"]`);
      equal(await page.evaluate(() => document.documentElement.dataset.theme), expected, `Тема «${theme}» применяется сразу`);
    }
    // Системная тема следует настройке ОС
    await page.emulateMedia({ colorScheme: 'light' });
    await page.click('[data-testid="theme-option-system"]');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light', 'Системная тема при светлой схеме ОС → light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    check(true, 'Системная тема переключается на тёмную вслед за ОС');
    await page.click('[data-testid="theme-option-dark"]');
    await page.emulateMedia({ colorScheme: 'light' });

    await page.click('[data-testid="theme-option-light"]');
    await withTallViewport(page, 1520, () => shot(page, '07-settings-light.png', { fullPage: true }));
    await page.click('[data-testid="theme-option-midnight"]');
    await withTallViewport(page, 1520, () => shot(page, '08-settings-midnight.png', { fullPage: true }));
    await page.click('[data-testid="theme-option-light"]');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="empty-state"]');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light', 'Светлая тема сохраняется после перезагрузки');
    await shot(page, '09-empty-light.png', { fullPage: true });
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await shot(page, '10-analysis-light.png', { fullPage: true });
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('[data-testid="theme-option-dark"]');
    equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'Возврат к тёмной теме');

    /* ============ 7. Настройки: валидация и подключение ============ */
    section('7. Настройки: ключ, проверка подключения, модели');
    // Валидация: OpenAI без ключа
    await page.click('[data-testid="provider-openai"]');
    await page.click('[data-testid="save-settings"]');
    await page.waitForSelector('.field-error');
    includes((await page.textContent('.field-error')) || '', 'API-ключ', 'Пустой ключ OpenAI отклоняется с подсказкой');
    await waitToast(page, 'Проверьте выделенные поля');

    // Показ/скрытие ключа
    equal(await page.getAttribute('[data-testid="api-key-input"]', 'type'), 'password', 'Ключ скрыт по умолчанию');
    await page.click('[data-testid="toggle-key"]');
    equal(await page.getAttribute('[data-testid="api-key-input"]', 'type'), 'text', 'Кнопка-глаз показывает ключ');
    await page.click('[data-testid="toggle-key"]');
    equal(await page.getAttribute('[data-testid="api-key-input"]', 'type'), 'password', 'Повторный клик снова скрывает ключ');

    // Кастомный провайдер + мок
    await page.click('[data-testid="provider-custom"]');
    await page.click('[data-testid="save-settings"]');
    await page.waitForFunction(() => document.querySelectorAll('.field-error').length >= 2);
    check(true, 'Пустые URL и модель отмечаются ошибками');

    await page.fill('[data-testid="base-url-input"]', 'ftp://bad-url');
    await page.fill('[data-testid="model-input"]', 'mock-1-ok');
    await page.click('[data-testid="save-settings"]');
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('.field-error')).some((el) => el.textContent?.includes('http')),
    );
    check(true, 'URL с неподдерживаемой схемой отклоняется');

    await page.fill('[data-testid="base-url-input"]', MOCK_URL);
    await page.fill('[data-testid="api-key-input"]', 'wrong-key');
    await page.fill('[data-testid="model-input"]', '');
    await page.click('[data-testid="check-connection"]');
    await page.waitForSelector('[data-testid="connection-status"].is-error');
    includes((await page.textContent('[data-testid="connection-status"]')) || '', 'Неверный API-ключ', 'Неверный ключ даёт понятную ошибку');
    await withTallViewport(page, 1520, () => shot(page, '11-settings-error.png', { fullPage: true }));

    await page.fill('[data-testid="api-key-input"]', API_KEY);
    await page.click('[data-testid="load-models"]');
    await page.waitForSelector('[data-testid="connection-status"].is-ok');
    includes((await page.textContent('[data-testid="connection-status"]')) || '', 'Доступно моделей: 4', 'Список моделей загружен (4)');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-1-ok', 'Пустая модель заполняется первой из списка');

    // Выпадающий список моделей: открытие, фильтрация, выбор и закрытие
    await page.click('[data-testid="model-toggle"]');
    await page.waitForSelector('[data-testid="model-dropdown"]');
    equal(
      await page.locator('[data-testid="model-dropdown"] [role="option"]').count(),
      4,
      'Выпадающий список содержит все 4 загруженные модели',
    );
    equal(await page.getAttribute('[data-testid="model-input"]', 'aria-expanded'), 'true', 'Поле модели сообщает о раскрытом списке');
    await page.fill('[data-testid="model-input"]', '');
    equal(
      await page.locator('[data-testid="model-dropdown"] [role="option"]').count(),
      4,
      'Очистка поля снова показывает все модели',
    );
    await page.fill('[data-testid="model-input"]', 'mock-2');
    equal(
      await page.locator('[data-testid="model-dropdown"] [role="option"]').count(),
      1,
      'Ввод в поле фильтрует список моделей',
    );
    await page.click('[data-testid="model-option-mock-2-error"]');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-2-error', 'Клик по модели из списка подставляет её в поле');
    equal(await page.getAttribute('[data-testid="model-input"]', 'aria-expanded'), 'false', 'После выбора список закрывается');

    await page.click('[data-testid="model-toggle"]');
    await page.waitForSelector('[data-testid="model-dropdown"]');
    await page.fill('[data-testid="model-input"]', 'no-such-model');
    includes(
      (await page.textContent('[data-testid="model-dropdown"]')) || '',
      'no-such-model',
      'Если фильтр ничего не нашёл, показывается подсказка',
    );
    await page.keyboard.press('Escape');
    check(await page.isVisible('[data-testid="model-dropdown"]') === false, 'Escape закрывает список моделей');

    await page.fill('[data-testid="model-input"]', 'mock-3');
    await page.waitForSelector('[data-testid="model-dropdown"]');
    await page.click('[data-testid="model-option-mock-3-slow"]');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-3-slow', 'Модель выбирается из отфильтрованного списка при заполненном поле');

    await page.click('[data-testid="reset-settings"]');
    equal(await page.inputValue('[data-testid="model-input"]'), 'gpt-4o-mini', 'Сброс возвращает сохранённые настройки (модель OpenAI)');
    equal(await page.inputValue('[data-testid="base-url-input"]'), 'https://api.openai.com/v1', 'Сброс возвращает сохранённый URL');
    check(await page.isChecked('[data-testid="provider-openai"]'), 'Сброс возвращает сохранённого провайдера');
    check(await page.isVisible('[data-testid="connection-status"]') === false, 'Сброс убирает статус проверки');

    /* ============ 8. Сценарий pendingAi + ИИ-стриминг ============ */
    section('8. ИИ-разбор: настройка без ключа → автозапуск → стриминг');
    await openClean(page);
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.click('[data-testid="improve-ai"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    check(await page.isVisible('[data-testid="pending-ai-banner"]'), 'После «Улучшить с ИИ» без ключа показан баннер ожидания');
    includes((await page.textContent('[data-testid="save-settings"]')) || '', 'Сохранить и запустить ИИ', 'Кнопка сохранения меняет подпись');

    // автотест: заполняем custom и сохраняем
    await fillCustomProvider(page, { model: null });
    await page.click('[data-testid="load-models"]');
    await page.waitForSelector('[data-testid="connection-status"].is-ok');
    equal(await page.inputValue('[data-testid="model-input"]'), 'mock-1-ok', 'Модель подставлена из списка');
    await page.click('[data-testid="save-settings"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.waitForSelector('[data-testid="ai-result"]');
    const sawStreaming = await page.evaluate(async () => {
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        const status = document.querySelector('[data-testid="ai-status"]')?.textContent || '';
        const content = document.querySelector('[data-testid="ai-content"]')?.textContent || '';
        if (status.includes('Генерирует') && content.length > 0) return true;
        await new Promise((r) => setTimeout(r, 30));
      }
      return false;
    });
    check(sawStreaming, 'Во время ответа видны статус «Генерирует…» и печатающийся текст');

    await page.waitForFunction(
      () => document.querySelector('[data-testid="ai-status"]')?.textContent?.includes('Готово'),
      undefined,
      { timeout: 15000 },
    );
    const aiText = (await page.textContent('[data-testid="ai-content"]')) || '';
    includes(aiText, 'Краткий вывод', 'Markdown-заголовок ответа отрисован');
    includes(aiText, 'План исправления', 'Раздел плана присутствует');
    includes(aiText, 'Java 21', 'Текст ответа полностью скопирован из потока');
    check((await page.locator('[data-testid="ai-content"] h2').count()) >= 2, 'Заголовки Markdown превращены в <h2>');
    check((await page.locator('[data-testid="ai-content"] table').count()) === 1, 'GFM-таблица отрисована');
    check((await page.locator('[data-testid="ai-content"] code').count()) >= 1, 'Inline-код отрисован');
    await shot(page, '12-ai-done.png', { fullPage: true });

    // Копирование
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('[data-testid="ai-copy"]');
    await waitToast(page, 'скопирован');
    check(true, 'Кнопка копирования сообщает об успехе');

    // Вкладка ИИ и возврат
    await page.click('[data-testid="tab-local"]');
    await page.waitForSelector('[data-testid="issue-detail"]');
    check(await page.getAttribute('[data-testid="tab-local"]', 'aria-selected') === 'true', 'Вкладка «Локальный разбор» переключается');
    await page.click('[data-testid="tab-ai"]');
    await page.waitForSelector('[data-testid="ai-content"]');
    check(true, 'Вкладка «ИИ-разбор» сохраняет результат');

    // После перезагрузки настройки и ключ на месте, но ИИ-результат сбрасывается
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="empty-state"]');
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.click('[data-testid="tab-ai"]');
    await page.waitForSelector('[data-testid="ai-intro"]');
    includes((await page.textContent('[data-testid="ai-intro"]')) || '', 'mock-1-ok', 'После перезагрузки выбранная модель сохранилась');
    check(await page.isVisible('[data-testid="ai-run-intro"]'), 'Кнопка запуска ИИ доступна сразу (ключ сохранён)');
    await shot(page, '13-ai-intro.png', { fullPage: true });

    /* ============ 9. Ошибки ИИ, пустой ответ и остановка ============ */
    section('9. ИИ-разбор: ошибки, пустой ответ, остановка');

    const runWithModel = async (model) => {
      await page.click('[data-testid="nav-settings"]');
      await page.waitForSelector('[data-testid="settings-page"]');
      await page.fill('[data-testid="model-input"]', model);
      await page.click('[data-testid="save-settings"]');
      await waitToast(page, 'Настройки сохранены');
      check(await page.isVisible('[data-testid="settings-page"]'), `Настройки с моделью ${model} сохранены без ухода со страницы`);
      await page.click('[data-testid="nav-analysis"]');
      await page.waitForSelector('[data-testid="analysis-page"]');
      await page.click('[data-testid="tab-local"]');
      await page.click('[data-testid="improve-ai"]');
    };

    // Ошибка 401
    await runWithModel('mock-2-error');
    await page.waitForSelector('[data-testid="ai-error"]');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'Неверный API-ключ', 'Ошибка 401 провайдера показана понятным текстом');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'Incorrect API key', 'Техническая деталь ответа провайдера сохранена');
    await shot(page, '14-ai-error.png', { fullPage: true });

    // Ошибка 404 модели
    await runWithModel('mock-5-reject');
    await page.waitForSelector('[data-testid="ai-error"]');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'Модель или URL API не найдены', 'Ошибка 404 провайдера показана понятным текстом');

    // Пустой ответ
    await runWithModel('mock-4-empty');
    await page.waitForSelector('[data-testid="ai-error"]');
    includes((await page.textContent('[data-testid="ai-error"]')) || '', 'пустой ответ', 'Пустой ответ модели обработан');

    // Остановка генерации
    await runWithModel('mock-3-slow');
    await page.waitForSelector('[data-testid="ai-content"]');
    await page.waitForSelector('[data-testid="ai-stop"]');
    check(true, 'Во время медленной генерации доступна кнопка «Остановить»');
    await page.click('[data-testid="ai-stop"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="ai-status"]')?.textContent?.includes('Остановлено'));
    check(true, 'Остановка переводит статус в «Остановлено»');
    includes((await page.textContent('.ai-body')) || '', 'Генерация остановлена', 'Показано примечание об остановке');
    await shot(page, '15-ai-stopped.png', { fullPage: true });
    const stoppedLength = ((await page.textContent('[data-testid="ai-content"]')) || '').length;
    await sleep(700);
    const stoppedLengthAfter = ((await page.textContent('[data-testid="ai-content"]')) || '').length;
    equal(stoppedLengthAfter, stoppedLength, 'После остановки текст больше не дописывается');

    // Повторная попытка из панели результата
    await page.click('[data-testid="ai-rerun"]');
    await page.waitForSelector('[data-testid="ai-stop"]');
    await page.click('[data-testid="ai-stop"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="ai-status"]')?.textContent?.includes('Остановлено'));
    check(true, 'Кнопка «Повторить» запускает новую генерацию');

    // Ошибка «Проверить настройки» из вкладки ИИ
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.fill('[data-testid="model-input"]', 'mock-1-ok');
    await page.click('[data-testid="save-settings"]');
    await waitToast(page, 'Настройки сохранены');
    await page.click('[data-testid="nav-analysis"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.click('[data-testid="tab-local"]');

    /* ============ 10. Вкладка ИИ без настройки ============ */
    section('10. ИИ-разбор: интро без настройки и кнопка «Настроить ИИ»');
    await openClean(page);
    await page.click('[data-testid="example-out-of-memory"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    await page.click('[data-testid="tab-ai"]');
    await page.waitForSelector('[data-testid="ai-intro"]');
    check(await page.isVisible('[data-testid="ai-configure"]'), 'Без ключа показывается кнопка «Настроить ИИ»');
    includes((await page.textContent('[data-testid="ai-intro"]')) || '', 'Что уйдёт в запрос', 'Раскрыто, какие данные уйдут в запрос');
    await page.click('[data-testid="ai-configure"]');
    await page.waitForSelector('[data-testid="pending-ai-banner"]');
    check(true, 'Кнопка «Настроить ИИ» ведёт в настройки с ожиданием автозапуска');
    // уход из настроек сбрасывает pendingAi
    await page.click('[data-testid="nav-analysis"]');
    await page.waitForSelector('[data-testid="tab-ai"]');
    await page.click('[data-testid="tab-local"]');
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    check(await page.isVisible('[data-testid="pending-ai-banner"]') === false, 'Ручной уход из настроек сбрасывает ожидание ИИ');

    /* ============ 11. Языки интерфейса ============ */
    section('11. Языки интерфейса: русский → английский → китайский');
    await openClean(page);
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    includes((await page.textContent('.detail-title')) || '', 'Неподходящая версия Java', 'Русский язык по умолчанию: правило на русском');
    equal(await page.evaluate(() => document.documentElement.lang), 'ru', 'HTML lang по умолчанию — ru');

    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    check(await page.isChecked('[data-testid="language-ru"]'), 'В настройках выбран русский язык');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', 'Настройки', 'Заголовок настроек на русском');

    await page.click('[data-testid="language-option-en"]');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    equal(await page.title(), 'Settings — LogCraft', 'Заголовок вкладки переведён на английский');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', 'Settings', 'Заголовок настроек на английском');
    includes((await page.textContent('[data-testid="save-settings"]')) || '', 'Save settings', 'Кнопка сохранения на английском');
    check(await page.isChecked('[data-testid="language-en"]'), 'Переключатель показывает английский язык');
    equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('logcraft.settings.v1') || '{}').language),
      'en',
      'Английский язык сохраняется в настройках',
    );

    await page.click('[data-testid="nav-analysis"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    includes((await page.textContent('.detail-title')) || '', 'Unsupported Java version', 'Локальный разбор пересчитан на английском');
    includes((await page.textContent('[data-testid="tab-local"]')) || '', 'Local analysis', 'Вкладки переведены на английский');
    check((await page.locator('.issue-item').count()) >= 1, 'После смены языка проблемы сохраняются');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="empty-state"]');
    equal(await page.evaluate(() => document.documentElement.lang), 'en', 'Английский язык сохраняется после перезагрузки');
    includes((await page.textContent('h1')) || '', 'Find the cause of a', 'Пустое состояние на английском');

    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('[data-testid="language-option-zh"]');
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    equal(await page.title(), '设置 — LogCraft', 'Заголовок вкладки переведён на китайский');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', '设置', 'Заголовок настроек на китайском');
    includes((await page.textContent('[data-testid="save-settings"]')) || '', '保存设置', 'Кнопка сохранения на китайском');
    check(await page.isChecked('[data-testid="language-zh"]'), 'Переключатель показывает китайский язык');
    await shot(page, '20-settings-zh.png', { fullPage: true });

    await page.click('[data-testid="nav-analysis"]');
    await page.click('[data-testid="example-java-version"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    includes((await page.textContent('.detail-title')) || '', 'Java 版本不匹配', 'Локальный разбор пересчитан на китайском');
    includes((await page.textContent('[data-testid="tab-local"]')) || '', '本地分析', 'Вкладки переведены на китайский');

    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('[data-testid="language-option-ru"]');
    await page.waitForFunction(() => document.documentElement.lang === 'ru');
    includes((await page.textContent('[data-testid="settings-page"] .page-title')) || '', 'Настройки', 'Возврат к русскому языку');
    await page.click('[data-testid="theme-option-light"]');
    await page.click('[data-testid="theme-option-dark"]');

    /* ============ 12. Drag & drop ============ */
    section('12. Drag & drop');
    await page.click('[data-testid="nav-analysis"]');
    await page.waitForSelector('[data-testid="analysis-page"]');
    const dataTransfer = await page.evaluateHandle((text) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'dropped.log', { type: 'text/plain' }));
      return dt;
    }, fileLog);
    await page.dispatchEvent('.main-wrap', 'dragenter', { dataTransfer });
    await page.waitForSelector('.drop-overlay');
    check(true, 'При перетаскивании файла показывается оверлей');
    await shot(page, '16-drop-overlay.png');
    await page.dispatchEvent('.main-wrap', 'drop', { dataTransfer });
    await page.waitForFunction(() => document.querySelector('.analysis-title')?.textContent?.includes('dropped.log'));
    check(await page.isVisible('.drop-overlay') === false, 'После drop оверлей исчезает');
    includes((await page.textContent('[data-testid="issue-detail"]')) || '', 'Java', 'Перетащенный лог проанализирован автоматически');

    /* ============ 13. Мобильный вид ============ */
    section('13. Мобильный вид 390×844');
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
    });
    const mobile = await mobileContext.newPage();
    mobile.on('pageerror', (error) => pageErrors.push(`mobile: ${error.message}`));
    await mobile.goto(BASE, { waitUntil: 'domcontentloaded' });
    await mobile.evaluate(() => localStorage.clear());
    await mobile.reload({ waitUntil: 'domcontentloaded' });
    await mobile.waitForSelector('[data-testid="empty-state"]');
    check(await noOverflow(mobile), 'Мобильный: пустое состояние без горизонтальной прокрутки');
    await shot(mobile, '17-mobile-empty.png', { fullPage: true });
    await mobile.click('[data-testid="example-java-version"]');
    await mobile.waitForSelector('[data-testid="analysis-page"]');
    check(await noOverflow(mobile), 'Мобильный: страница анализа без горизонтальной прокрутки');
    await shot(mobile, '18-mobile-analysis.png', { fullPage: true });
    await mobile.click('[data-testid="open-raw-log"]');
    await mobile.waitForSelector('[data-testid="raw-log-modal"]');
    check(await noOverflow(mobile), 'Мобильный: исходный лог без горизонтальной прокрутки страницы');
    await shot(mobile, '19-mobile-raw.png');
    await mobile.keyboard.press('Escape');
    await mobile.click('[data-testid="nav-settings"]');
    await mobile.waitForSelector('[data-testid="settings-page"]');
    check(await noOverflow(mobile), 'Мобильный: настройки без горизонтальной прокрутки');
    await shot(mobile, '20-mobile-settings.png');
    await mobileContext.close();

    // Узкий экран 320px: верхняя панель не должна растягивать страницу
    const narrowContext = await browser.newContext({
      viewport: { width: 320, height: 680 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
    });
    const narrow = await narrowContext.newPage();
    narrow.on('pageerror', (error) => pageErrors.push(`narrow: ${error.message}`));
    await narrow.goto(BASE, { waitUntil: 'domcontentloaded' });
    await narrow.evaluate(() => localStorage.clear());
    await narrow.reload({ waitUntil: 'domcontentloaded' });
    await narrow.waitForSelector('[data-testid="empty-state"]');
    check(await noOverflow(narrow), '320px: пустое состояние без горизонтальной прокрутки');
    await narrow.click('[data-testid="example-missing-dependency"]');
    await narrow.waitForSelector('[data-testid="analysis-page"]');
    check(await noOverflow(narrow), '320px: анализ со счётчиком проблем без горизонтальной прокрутки');
    await narrow.click('[data-testid="nav-settings"]');
    await narrow.waitForSelector('[data-testid="settings-page"]');
    check(await noOverflow(narrow), '320px: настройки без горизонтальной прокрутки');
    await narrowContext.close();

    /* ============ 14. Логи консоли ============ */
    section('14. Чистота консоли и сети');
    const realErrors = consoleErrors.filter((e) => !/Failed to load resource: the server responded with a status of (400|401|402|403|404|422|429|5\d\d)/.test(e));
    check(realErrors.length === 0, 'В консоли нет неожиданных ошибок', realErrors.slice(0, 5).join(' | '));
    check(pageErrors.length === 0, 'Нет необработанных исключений на странице', pageErrors.slice(0, 5).join(' | '));
    check(failedRequests.length === 0, 'Нет неожиданных сетевых сбоев', failedRequests.slice(0, 5).join(' | '));
  } catch (error) {
    results.push({ section: currentSection, ok: false, message: `Исключение: ${error.message}` });
    console.error(`\n✗ Исключение в секции «${currentSection}»:`, error);
    try {
      await shot(page, 'error.png', { fullPage: true });
      console.error('URL на момент ошибки:', page.url());
    } catch {
      // ignore
    }
  } finally {
    await browser.close();
    mock.close();
    if (appServer) appServer.kill();
  }

  /* ------------------------------ Итоги ------------------------------ */
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${'═'.repeat(64)}`);
  console.log(`Проверок: ${results.length} · успешно: ${results.length - failed.length} · провалено: ${failed.length}`);
  if (failed.length > 0) {
    console.log('\nПроваленные проверки:');
    for (const item of failed) console.log(`  ✗ [${item.section}] ${item.message}`);
  }
  console.log(`Скриншоты: ${SHOTS}`);
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

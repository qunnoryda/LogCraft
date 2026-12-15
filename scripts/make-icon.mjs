#!/usr/bin/env node
/**
 * Рисует иконку LogCraft (build/icon.ico и build/icon.png) из встроенного SVG.
 * Запуск: node scripts/make-icon.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'build');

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
  throw new Error('Не найден Chrome/Edge. Укажите путь в переменной CHROME_PATH.');
}

const SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="100%" height="100%">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#13271f"/>
      <stop offset="1" stop-color="#060d0b"/>
    </linearGradient>
    <linearGradient id="acc" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6af2bd"/>
      <stop offset="1" stop-color="#27c39a"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="244" height="244" rx="60" fill="url(#bg)"/>
  <rect x="11" y="11" width="234" height="234" rx="55" fill="none" stroke="#2c6552" stroke-width="4" opacity="0.65"/>
  <path d="M128 42 204 85v86l-76 43-76-43V85l76-43Z" fill="none" stroke="url(#acc)" stroke-width="11" stroke-linejoin="round"/>
  <path d="M70 130h31l15-29 25 59 15-30h30" fill="none" stroke="url(#acc)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function buildIco(pngImages) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngImages.length, 4);

  const entries = [];
  let offset = 6 + pngImages.length * 16;
  for (const { size, data } of pngImages) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngImages.map((image) => image.data)]);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
  const images = [];
  try {
    const sizes = [256, 128, 64, 48, 32, 16];
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const size of sizes) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;width:100%;height:100%;overflow:hidden}svg{display:block}</style></head><body>${SVG}</body></html>`,
      );
      const data = await page.screenshot({ type: 'png', omitBackground: true });
      images.push({ size, data });
    }
    await page.close();
  } finally {
    await browser.close();
  }

  const png256 = images.find((image) => image.size === 256).data;
  const ico = buildIco(images);
  fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), png256);
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), ico);
  // Копии для нативного приложения (окно и ресурс exe).
  const tauriIcons = path.join(ROOT, 'src-tauri', 'icons');
  fs.mkdirSync(tauriIcons, { recursive: true });
  fs.writeFileSync(path.join(tauriIcons, 'icon.png'), png256);
  fs.writeFileSync(path.join(tauriIcons, 'icon.ico'), ico);
  console.log('Готово: build/icon.ico, build/icon.png и src-tauri/icons/');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

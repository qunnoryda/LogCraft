/* Копирует собранный установщик NSIS в release/LogCraft-Setup-<версия>.exe */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const bundleDir = path.join(ROOT, 'src-tauri', 'target', 'release', 'bundle', 'nsis');

if (!fs.existsSync(bundleDir)) {
  console.error(`Не найдена папка с установщиком: ${bundleDir}`);
  process.exit(1);
}

const installer = fs
  .readdirSync(bundleDir)
  .filter((name) => name.toLowerCase().endsWith('-setup.exe'))
  .map((name) => path.join(bundleDir, name))[0];

if (!installer) {
  console.error(`В папке ${bundleDir} нет установщика *-setup.exe`);
  process.exit(1);
}

const releaseDir = path.join(ROOT, 'release');
fs.mkdirSync(releaseDir, { recursive: true });
const target = path.join(releaseDir, `LogCraft-Setup-${pkg.version}.exe`);
fs.copyFileSync(installer, target);

const sizeMb = (fs.statSync(target).size / (1024 * 1024)).toFixed(1);
console.log(`Готово: ${target} (${sizeMb} МБ)`);

/* Копирует собранный нативный exe в release/LogCraft.exe */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  path.join(ROOT, 'src-tauri', 'target', 'release', 'LogCraft.exe'),
  path.join(ROOT, 'src-tauri', 'target', 'x86_64-pc-windows-msvc', 'release', 'LogCraft.exe'),
];
const source = candidates.find((file) => fs.existsSync(file));
if (!source) {
  console.error('Не найден собранный exe. Ожидался один из файлов:');
  for (const file of candidates) console.error('  ' + file);
  process.exit(1);
}

const releaseDir = path.join(ROOT, 'release');
fs.mkdirSync(releaseDir, { recursive: true });
const target = path.join(releaseDir, 'LogCraft.exe');
fs.copyFileSync(source, target);

const sizeMb = (fs.statSync(target).size / (1024 * 1024)).toFixed(1);
console.log(`Готово: ${target} (${sizeMb} МБ)`);

#!/usr/bin/env node
/**
 * Запуск LogCraft: при необходимости собирает интерфейс и стартует локальный сервер.
 * Использование: npm start            (сборка при необходимости + открыть браузер)
 *               npm start -- --no-open (без открытия браузера)
 */
import { existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distIndex = path.join(ROOT, 'dist', 'index.html');

if (!existsSync(distIndex)) {
  console.log('Интерфейс ещё не собран — собираю. Это займёт несколько секунд…');
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const build = spawnSync(npmCommand, ['run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (build.status !== 0) {
    console.error('Не удалось собрать интерфейс. Убедитесь, что зависимости установлены (npm install).');
    process.exit(build.status ?? 1);
  }
}

const child = spawn(process.execPath, [path.join(ROOT, 'server.mjs'), ...process.argv.slice(2)], {
  cwd: ROOT,
  stdio: 'inherit',
});

const forwardSignal = (signal) => {
  if (!child.killed) child.kill(signal);
};
process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', (code) => {
  process.exit(code ?? 0);
});

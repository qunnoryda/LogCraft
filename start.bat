@echo off
chcp 65001 >nul
title LogCraft
cd /d "%~dp0"

if exist "release\LogCraft.exe" (
  start "" "release\LogCraft.exe"
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo Не найден release\LogCraft.exe, а Node.js не установлен.
  echo Скачайте готовую программу LogCraft.exe или установите Node.js 20+ ^(https://nodejs.org^).
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Первый запуск: устанавливаю зависимости...
  call npm install
  if errorlevel 1 (
    echo Не удалось установить зависимости. Проверьте подключение к интернету.
    pause
    exit /b 1
  )
)

call npm start
if errorlevel 1 (
  echo.
  echo Не удалось запустить LogCraft. Текст ошибки выше.
  pause
)

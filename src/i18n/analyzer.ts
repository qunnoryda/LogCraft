import type { Language } from '../types';
import { interpolate, type MessageParams } from './interpolate';

/** Строки, которые анализатор подставляет в детали, здоровье и обобщённые исключения. */
const ru = {
  fileCompiledFor: 'Файл собран под {java} (class file {major}.0)',
  javaSupportsUpTo: 'Запущенная Java поддерживает классы до {major} ({java})',
  javaRunning: 'Запущена {java}',
  classMajor: 'Встретился класс под {java} (major {major})',
  errorType: 'Тип ошибки: {type}',
  missingMod: 'Не хватает: {mod}',
  neededFor: 'Нужен для: {mod} ({version}){note}',
  requiresVersion: ' · требуется версия {version}',
  anyVersion: ' · подойдёт любая версия',
  neededForSimple: 'Нужен для: {mod} · требуется версия {version}',
  conflictInstalled: 'Конфликт: {mod} — нужна версия {needed}, установлена {installed}',
  anyWord: 'любая',
  requiresMod: 'Требует мод: {mod} ({version})',
  requiresModSimple: 'Требует мод: {mod}',
  duplicateModId: 'Дублируется ID мода: {id}',
  problemFile: 'Проблемный файл: {file}',
  problemMod: 'Проблемный мод: {mod}',
  mixin: 'Mixin: {mixin}',
  config: 'Конфигурация: {config}',
  problemModule: 'Проблемный модуль: {module}',
  port: 'Порт: {port}',
  packageName: 'Пакет: {pack}',
  resource: 'Ресурс: {resource}',
  genericWithMessage: 'В логе встретилось исключение {name}: {message}',
  genericDetailException: 'Исключение: {cls}',
  genericDetailMessage: 'Сообщение: {msg}',
  healthCriticalLabel: 'Критично',
  healthCriticalHeadline: 'Обнаружены критические проблемы',
  healthWarningLabel: 'Требует внимания',
  healthWarningHeadline: 'Есть ошибки, которые нужно исправить',
  healthNotesLabel: 'Есть замечания',
  healthNotesGoodHeadline: 'Серьёзных проблем не найдено',
  healthNotesWarnHeadline: 'Есть предупреждения, требующие внимания',
  healthCleanLabel: 'Всё чисто',
  healthCleanHeadline: 'Ошибок и предупреждений не найдено',
  genericRuTitle: 'Необработанное исключение: {name}',
  genericRuSummaryNoMessage: 'В логе встретилось исключение {name}, не подошедшее под известные шаблоны.',
  genericRuExplanation:
    'Это исключение Java не совпало с типовыми шаблонами сбоев Minecraft. Обычно оно указывает на ошибку в конкретном моде, нестандартную ситуацию или на то, что проблема проявилась нестандартным образом.',
  genericRuStep1:
    'Найдите в уликах первую строку с этим исключением и посмотрите строки «Caused by» сразу под ней — там часто указан виновный мод или класс.',
  genericRuStep2:
    'Обновите моды и загрузчик до версий для вашей сборки; временно отключите мод, который упоминается рядом.',
  genericRuStep3:
    'Запустите ИИ-разбор: модель сможет разобрать нестандартное исключение по полному тексту лога.',
};

export type AnalyzerText = typeof ru;

const en: AnalyzerText = {
  fileCompiledFor: 'File compiled for {java} (class file {major}.0)',
  javaSupportsUpTo: 'Running Java supports classes up to {major} ({java})',
  javaRunning: 'Running {java}',
  classMajor: 'Found a class for {java} (major {major})',
  errorType: 'Error type: {type}',
  missingMod: 'Missing: {mod}',
  neededFor: 'Required by: {mod} ({version}){note}',
  requiresVersion: ' · version {version} required',
  anyVersion: ' · any version works',
  neededForSimple: 'Required by: {mod} · version {version} required',
  conflictInstalled: 'Conflict: {mod} — version {needed} required, {installed} installed',
  anyWord: 'any',
  requiresMod: 'Required by mod: {mod} ({version})',
  requiresModSimple: 'Required by mod: {mod}',
  duplicateModId: 'Duplicate mod ID: {id}',
  problemFile: 'Problem file: {file}',
  problemMod: 'Problem mod: {mod}',
  mixin: 'Mixin: {mixin}',
  config: 'Config: {config}',
  problemModule: 'Problem module: {module}',
  port: 'Port: {port}',
  packageName: 'Pack: {pack}',
  resource: 'Resource: {resource}',
  genericWithMessage: 'The log contains exception {name}: {message}',
  genericDetailException: 'Exception: {cls}',
  genericDetailMessage: 'Message: {msg}',
  healthCriticalLabel: 'Critical',
  healthCriticalHeadline: 'Critical problems detected',
  healthWarningLabel: 'Needs attention',
  healthWarningHeadline: 'There are errors that need fixing',
  healthNotesLabel: 'Minor notes',
  healthNotesGoodHeadline: 'No serious problems found',
  healthNotesWarnHeadline: 'There are warnings that need attention',
  healthCleanLabel: 'All clear',
  healthCleanHeadline: 'No errors or warnings found',
  genericRuTitle: 'Unhandled exception: {name}',
  genericRuSummaryNoMessage: 'The log contains exception {name}, which did not match the known patterns.',
  genericRuExplanation:
    'This Java exception did not match the typical Minecraft failure patterns. It usually points to a bug in a specific mod, an unusual situation, or a problem that manifested in an unusual way.',
  genericRuStep1:
    'Find the first line with this exception in the evidence and look at the “Caused by” lines right below it — they often name the guilty mod or class.',
  genericRuStep2:
    'Update mods and the loader to versions for your pack; temporarily disable the mod mentioned nearby.',
  genericRuStep3:
    'Run an AI review: the model can analyze the unusual exception using the full log text.',
};

const zh: AnalyzerText = {
  fileCompiledFor: '文件使用 {java} 编译（class file {major}.0）',
  javaSupportsUpTo: '当前 Java 最高支持到 {major}（{java}）',
  javaRunning: '正在运行 {java}',
  classMajor: '发现适用于 {java} 的类（major {major}）',
  errorType: '错误类型：{type}',
  missingMod: '缺少：{mod}',
  neededFor: '所需模组：{mod}（{version}）{note}',
  requiresVersion: ' · 需要版本 {version}',
  anyVersion: ' · 任意版本均可',
  neededForSimple: '所需模组：{mod} · 需要版本 {version}',
  conflictInstalled: '冲突：{mod} — 需要版本 {needed}，已安装 {installed}',
  anyWord: '任意',
  requiresMod: '所需模组：{mod}（{version}）',
  requiresModSimple: '所需模组：{mod}',
  duplicateModId: '重复的模组 ID：{id}',
  problemFile: '问题文件：{file}',
  problemMod: '问题模组：{mod}',
  mixin: 'Mixin：{mixin}',
  config: '配置：{config}',
  problemModule: '问题模块：{module}',
  port: '端口：{port}',
  packageName: '软件包：{pack}',
  resource: '资源：{resource}',
  genericWithMessage: '日志中出现异常 {name}：{message}',
  genericDetailException: '异常：{cls}',
  genericDetailMessage: '消息：{msg}',
  healthCriticalLabel: '严重',
  healthCriticalHeadline: '检测到严重问题',
  healthWarningLabel: '需要注意',
  healthWarningHeadline: '有需要修复的错误',
  healthNotesLabel: '有些小问题',
  healthNotesGoodHeadline: '未发现严重问题',
  healthNotesWarnHeadline: '有需要注意的警告',
  healthCleanLabel: '一切正常',
  healthCleanHeadline: '未发现错误或警告',
  genericRuTitle: '未处理的异常：{name}',
  genericRuSummaryNoMessage: '日志中出现异常 {name}，但它未匹配已知模板。',
  genericRuExplanation:
    '该 Java 异常不符合 Minecraft 典型的故障模板。通常它指向某个具体模组的 bug、非常规情况，或问题以特殊方式表现。',
  genericRuStep1:
    '在证据中找到包含此异常的第一行，并查看其正下方的“Caused by”行——通常那里会指出有问题的模组或类。',
  genericRuStep2: '将模组和加载器更新到适用于你的整合包的版本；暂时禁用附近提到的模组。',
  genericRuStep3: '运行 AI 分析：模型可以根据完整日志文本分析这个非常规异常。',
};

const TABLES: Record<Language, AnalyzerText> = { ru, en, zh };

export function analyzerText(lang: Language): AnalyzerText {
  return TABLES[lang] ?? ru;
}

export function at(lang: Language, key: keyof AnalyzerText, params?: MessageParams): string {
  return interpolate(TABLES[lang][key] ?? ru[key], params);
}

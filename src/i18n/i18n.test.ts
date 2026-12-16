import { describe, expect, it } from 'vitest';
import { SAMPLE_LOGS } from '../data/samples';
import { RULES } from '../data/rules';
import { getProvider, localizeProvider } from '../data/providers';
import { analyzeLog, computeHealth } from '../lib/analyzer';
import { formatBytes, formatContextChars, formatDuration, pluralize } from '../lib/format';
import { buildAiMessages, buildLocalSummary } from '../lib/prompt';
import { createI18n, isLanguage, pluralText, translate } from './index';
import { MESSAGES } from './messages';
import { hasRuleTranslation } from './rules';

function sample(id: string): string {
  const found = SAMPLE_LOGS.find((item) => item.id === id);
  if (!found) throw new Error(`No sample ${id}`);
  return found.log;
}

const CYRILLIC = /[А-Яа-яЁё]/;

describe('словари сообщений', () => {
  it('содержат одинаковый набор ключей для ru, en и zh без пустых строк', () => {
    const ruKeys = Object.keys(MESSAGES.ru).sort();
    expect(Object.keys(MESSAGES.en).sort()).toEqual(ruKeys);
    expect(Object.keys(MESSAGES.zh).sort()).toEqual(ruKeys);
    for (const key of ruKeys as Array<keyof typeof MESSAGES.ru>) {
      expect(MESSAGES.ru[key].length, key).toBeGreaterThan(0);
      expect(MESSAGES.en[key].length, key).toBeGreaterThan(0);
      expect(MESSAGES.zh[key].length, key).toBeGreaterThan(0);
    }
  });

  it('переводит строки и подставляет параметры', () => {
    expect(translate('ru', 'app.tabLocal')).toBe('Локальный разбор');
    expect(translate('en', 'app.tabLocal')).toBe('Local analysis');
    expect(translate('zh', 'app.tabLocal')).toBe('本地分析');
    expect(translate('en', 'empty.pointPatternsBold', { count: 28 })).toBe('28 patterns');
    expect(translate('ru', 'empty.pointPatternsBold', { count: 28 })).toBe('28 шаблонов');
    expect(translate('en', 'aiError.requestFailed', { status: 503 })).toBe('Request failed (HTTP 503)');
  });

  it('склоняет существительные по правилам языка', () => {
    expect(pluralText('ru', 1, 'noun.line')).toBe('1 строка');
    expect(pluralText('ru', 2, 'noun.line')).toBe('2 строки');
    expect(pluralText('ru', 5, 'noun.line')).toBe('5 строк');
    expect(pluralText('en', 1, 'noun.line')).toBe('1 line');
    expect(pluralText('en', 3, 'noun.line')).toBe('3 lines');
    expect(pluralText('zh', 1, 'noun.line')).toBe('1 行');
    expect(pluralText('zh', 5, 'noun.line')).toBe('5 行');
  });

  it('создаёт форматтеры для выбранного языка', () => {
    const en = createI18n('en');
    expect(en.lang).toBe('en');
    expect(en.locale).toBe('en-US');
    expect(en.t('settings.title')).toBe('Settings');
    expect(en.plural(2, 'noun.line')).toBe('2 lines');
    expect(createI18n('zh').t('settings.title')).toBe('设置');
    expect(createI18n('ru').t('settings.title')).toBe('Настройки');
  });

  it('распознаёт коды языков', () => {
    expect(isLanguage('ru')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('zh')).toBe(true);
    expect(isLanguage('de')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});

describe('форматирование по языкам', () => {
  it('форматирует размеры, длительность и лимит контекста', () => {
    expect(formatBytes(1536, 'ru')).toBe('1,5 КБ');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(1536, 'zh')).toBe('1.5 KB');
    expect(formatDuration(250, 'ru')).toBe('250 мс');
    expect(formatDuration(250, 'en')).toBe('250 ms');
    expect(formatDuration(250, 'zh')).toBe('250 毫秒');
    expect(formatDuration(1500, 'ru')).toBe('1,5 с');
    expect(formatDuration(1500, 'en')).toBe('1.5 s');
    expect(formatDuration(1500, 'zh')).toBe('1.5 秒');
    expect(formatContextChars(60_000, 'ru')).toBe('60 тыс.');
    expect(formatContextChars(60_000, 'en')).toBe('60k');
    expect(formatContextChars(60_000, 'zh')).toBe('60k');
    expect(pluralize(2, ['строка', 'строки', 'строк'], 'ru')).toBe('2 строки');
    expect(pluralize(2, ['строка', 'строки', 'строк'], 'en')).toBe('2 строки');
  });
});

describe('переводы правил и анализа', () => {
  it('все правила имеют английский и китайский перевод', () => {
    for (const rule of RULES) {
      expect(hasRuleTranslation(rule.id, 'en'), `${rule.id} (en)`).toBe(true);
      expect(hasRuleTranslation(rule.id, 'zh'), `${rule.id} (zh)`).toBe(true);
    }
  });

  it('анализирует лог на английском и китайском без русского текста', () => {
    const log = sample('java-version');
    const ru = analyzeLog(log, 'latest.log');
    const en = analyzeLog(log, 'latest.log', undefined, Date.now(), 'en');
    const zh = analyzeLog(log, 'latest.log', undefined, Date.now(), 'zh');

    expect(ru.issues[0].title).toBe('Неподходящая версия Java');
    expect(en.issues[0].ruleId).toBe('java-version');
    expect(en.issues[0].title).toBe('Unsupported Java version');
    expect(en.issues[0].details).toContain('File compiled for Java 21 (class file 65.0)');
    expect(en.issues[0].details).toContain('Running Java 17.0.8');
    expect(en.issues[0].details).toContain('Running Java supports classes up to 61 (Java 17)');
    expect(en.issues[0].title).not.toMatch(CYRILLIC);
    expect(en.issues[0].summary).not.toMatch(CYRILLIC);
    expect(en.issues[0].explanation).not.toMatch(CYRILLIC);
    expect(en.issues[0].steps.every((step) => !CYRILLIC.test(step))).toBe(true);
    expect(en.health.label).toBe('Critical');
    expect(en.health.headline).not.toMatch(CYRILLIC);

    expect(zh.issues[0].title).toBe('Java 版本不匹配');
    expect(zh.issues[0].details).toContain('文件使用 Java 21 编译（class file 65.0）');
    expect(zh.health.label).toBe('严重');
    expect(zh.issues[0].title).not.toMatch(CYRILLIC);
    expect(zh.issues[0].steps.every((step) => !CYRILLIC.test(step))).toBe(true);

    expect(en.issues.map((issue) => issue.ruleId)).toEqual(ru.issues.map((issue) => issue.ruleId));
    expect(zh.issues.map((issue) => issue.ruleId)).toEqual(ru.issues.map((issue) => issue.ruleId));
    expect(en.health.score).toBe(ru.health.score);
    expect(zh.health.score).toBe(ru.health.score);
  });

  it('переводит детали отсутствующих модов и здоровье по умолчанию', () => {
    const en = analyzeLog(sample('missing-dependency'), 'latest.log', undefined, Date.now(), 'en');
    expect(en.issues[0].title).toBe('Required mods are missing');
    expect(en.issues[0].details).toContain('Missing: sodium');
    expect(en.issues[0].steps.every((step) => !CYRILLIC.test(step))).toBe(true);

    const zh = analyzeLog(sample('missing-dependency'), 'latest.log', undefined, Date.now(), 'zh');
    expect(zh.issues[0].details).toContain('缺少：sodium');

    expect(computeHealth({ critical: 0, error: 0, warning: 0, info: 0 }).label).toBe('Всё чисто');
    expect(computeHealth({ critical: 0, error: 0, warning: 0, info: 0 }, 'en').label).toBe('All clear');
    expect(computeHealth({ critical: 0, error: 0, warning: 0, info: 0 }, 'zh').label).toBe('一切正常');
  });

  it('строит сводку и сообщения для ИИ на выбранном языке', () => {
    const analysis = analyzeLog(sample('missing-dependency'), 'latest.log', undefined, Date.now(), 'en');
    const summary = buildLocalSummary(analysis, 10, 'en');
    expect(summary).toContain('Required mods are missing');
    expect(summary).toContain('Missing: sodium');
    expect(summary).not.toContain('Не хватает');

    const builtEn = buildAiMessages(analysis, 60_000, 'en');
    expect(builtEn.messages[0].content).toContain('## Fix plan');
    expect(builtEn.messages[0].content).toContain('in English');
    expect(builtEn.messages[1].content).toContain('LOCAL PRELIMINARY ANALYSIS');
    expect(builtEn.messages[1].content).toContain('The full log is provided.');
    expect(builtEn.messages[1].content).not.toContain('Русский');

    const analysisZh = analyzeLog(sample('out-of-memory'), 'crash.txt', undefined, Date.now(), 'zh');
    const builtZh = buildAiMessages(analysisZh, 60_000, 'zh');
    expect(builtZh.messages[0].content).toContain('修复方案');
    expect(builtZh.messages[1].content).toContain('本地初步分析');
    expect(builtZh.messages[1].content).toContain('已提供完整日志');

    const builtRu = buildAiMessages(analyzeLog(sample('out-of-memory'), 'crash.txt'), 60_000);
    expect(builtRu.messages[0].content).toContain('## План исправления');
    expect(builtRu.messages[1].content).toContain('Лог передан целиком');
  });

  it('локализует описания провайдеров', () => {
    const base = getProvider('openai');
    expect(localizeProvider(base, 'ru')).toEqual(base);
    const en = localizeProvider(base, 'en');
    const zh = localizeProvider(base, 'zh');
    expect(en.name).toBe(base.name);
    expect(en.tagline).not.toBe(base.tagline);
    expect(en.tagline).not.toMatch(CYRILLIC);
    expect(en.keyHint).not.toMatch(CYRILLIC);
    expect(zh.tagline).not.toBe(base.tagline);
    expect(zh.tagline).not.toBe(en.tagline);
    expect(zh.keyHint).not.toMatch(CYRILLIC);
  });
});

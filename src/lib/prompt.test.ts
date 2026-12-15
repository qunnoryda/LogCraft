import { describe, expect, it } from 'vitest';
import { SAMPLE_LOGS } from '../data/samples';
import { analyzeLog } from './analyzer';
import { AI_SYSTEM_PROMPT, buildAiMessages, buildLocalSummary, buildLogExcerpt } from './prompt';

describe('buildLogExcerpt', () => {
  it('возвращает короткий лог целиком', () => {
    const excerpt = buildLogExcerpt('short log', 60_000);
    expect(excerpt.truncated).toBe(false);
    expect(excerpt.text).toBe('short log');
    expect(excerpt.omittedChars).toBe(0);
    expect(excerpt.includedChars).toBe(9);
  });

  it('сокращает длинный лог, сохраняя начало и конец', () => {
    const lines = Array.from({ length: 800 }, (_, i) => `line ${i + 1}: ${'x'.repeat(60)}`).join('\n');
    const excerpt = buildLogExcerpt(lines, 6000);
    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text).toContain('line 1:');
    expect(excerpt.text).toContain('line 800:');
    expect(excerpt.text).toContain('пропущено');
    expect(excerpt.omittedChars).toBeGreaterThan(0);
    expect(excerpt.includedChars + excerpt.omittedChars).toBe(lines.length);
    expect(excerpt.includedChars).toBeLessThanOrEqual(6000);
  });

  it('учитывает минимальный лимит и не зависает на крошечных значениях', () => {
    const excerpt = buildLogExcerpt('a'.repeat(5000), 10);
    expect(excerpt.truncated).toBe(true);
    expect(excerpt.includedChars).toBeGreaterThan(1000);
  });
});

describe('buildLocalSummary', () => {
  it('описывает окружение, статистику и проблемы', () => {
    const sample = SAMPLE_LOGS.find((s) => s.id === 'missing-dependency')!;
    const analysis = analyzeLog(sample.log, sample.fileName);
    const summary = buildLocalSummary(analysis);
    expect(summary).toContain('Minecraft 1.20.1');
    expect(summary).toContain('Fabric 0.15.11');
    expect(summary).toContain('Java 17.0.11');
    expect(summary).toContain('Не хватает обязательных модов');
    expect(summary).toContain('Не хватает: sodium');
    expect(summary).toContain('строка 21');
  });

  it('сообщает, если проблем не найдено', () => {
    const analysis = analyzeLog('[12:00:00] [main/INFO] Done', 'clean.log');
    const summary = buildLocalSummary(analysis);
    expect(summary).toContain('не нашёл проблем');
  });
});

describe('buildAiMessages', () => {
  it('собирает system и user-сообщения с разбором и фрагментом лога', () => {
    const sample = SAMPLE_LOGS.find((s) => s.id === 'out-of-memory')!;
    const analysis = analyzeLog(sample.log, sample.fileName);
    const built = buildAiMessages(analysis, 60_000);

    expect(built.messages).toHaveLength(2);
    expect(built.messages[0]).toEqual({ role: 'system', content: AI_SYSTEM_PROMPT });
    expect(built.messages[1].role).toBe('user');
    const user = built.messages[1].content;
    expect(user).toContain('crash-out-of-memory.txt');
    expect(user).toContain('Не хватает оперативной памяти');
    expect(user).toContain('OutOfMemoryError');
    expect(user).toContain('Forge 47.2.0');
    expect(user).toContain('Лог передан целиком');
    expect(built.excerpt.truncated).toBe(false);
    expect(AI_SYSTEM_PROMPT).toContain('## План исправления');
    expect(AI_SYSTEM_PROMPT).toContain('## Первопричина');
  });

  it('помечает сокращённый лог и укладывается в лимит', () => {
    const bigLog = Array.from({ length: 1500 }, (_, i) => `[12:00:00] [main/INFO] строка ${i} ${'y'.repeat(80)}`).join('\n');
    const analysis = analyzeLog(bigLog, 'big.log');
    const built = buildAiMessages(analysis, 4000);
    expect(built.excerpt.truncated).toBe(true);
    expect(built.messages[1].content).toContain('Лог слишком большой');
    expect(built.messages[1].content).toContain('пропущено');
    expect(built.excerpt.includedChars).toBeLessThanOrEqual(4000);
  });
});

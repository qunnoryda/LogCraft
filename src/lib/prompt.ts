import { CATEGORY_LABELS, CONFIDENCE_LABELS, SEVERITY_LABELS } from '../data/rules';
import type { AiMessage, LogAnalysis } from '../types';

export const AI_SYSTEM_PROMPT = `Ты — старший инженер поддержки Minecraft Java Edition и эксперт по диагностике логов лаунчеров, загрузчиков модов (Fabric, Forge, NeoForge, Quilt) и краш-репортов.

Твоя задача — на основе лога и предварительного локального разбора дать точный, полезный и структурированный разбор на русском языке.

Правила:
- Опирайся только на факты из лога. Не выдумывай имена модов, версии, номера строк или причины. Если данных не хватает, прямо скажи об этом и напиши, что именно проверить.
- Определи первопричину, а не вторичные симптомы. Учитывай порядок событий и строки «Caused by».
- Ссылайся на конкретные строки и фрагменты лога в обратных кавычках.
- Не повторяй локальный разбор дословно: уточняй, исправляй и дополняй его. Если локальный движок ошибся или что-то важное пропустил — обязательно отметь это.
- Если проблема не смертельная (предупреждение), честно скажи, что игра может работать, и объясни возможные последствия.
- Не советуй удалять мир без резервной копии и не предлагай скачивать файлы с сомнительных сайтов.
- Пиши по-русски, ясно и без воды. Не используй вступление вроде «Конечно, вот разбор».

Формат ответа — Markdown, строго по разделам:
## Краткий вывод
1–2 предложения: что произошло и насколько это критично.

## Первопричина
Главная причина с опорой на улики. Если причин несколько — пронумеруй по важности.

## Что происходит в логе
Короткая цепочка событий или ошибок (списком) с фрагментами в обратных кавычках.

## План исправления
Нумерованные шаги от самого безопасного и вероятного к дополнительным. Для каждого шага — что сделать и какой результат ожидать.

## Если не помогло
2–3 запасных сценария или подсказка, какие данные собрать для дальнейшей диагностики.`;

export interface LogExcerpt {
  text: string;
  truncated: boolean;
  includedChars: number;
  omittedChars: number;
  originalChars: number;
}

/** Берёт начало и конец лога, если он не помещается в лимит. */
export function buildLogExcerpt(logText: string, maxChars: number): LogExcerpt {
  const originalChars = logText.length;
  const limit = Math.max(2_000, Math.floor(maxChars));
  if (originalChars <= limit) {
    return { text: logText, truncated: false, includedChars: originalChars, omittedChars: 0, originalChars };
  }

  const markerBudget = 160;
  const available = limit - markerBudget;
  const headBudget = Math.floor(available * 0.32);
  const tailBudget = available - headBudget;

  const cut = (value: string) => value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const normalized = cut(logText);

  let head = normalized.slice(0, headBudget);
  const lastNewline = head.lastIndexOf('\n');
  if (lastNewline > headBudget * 0.6) head = head.slice(0, lastNewline);

  let tail = normalized.slice(normalized.length - tailBudget);
  const firstNewline = tail.indexOf('\n');
  if (firstNewline >= 0 && firstNewline < tailBudget * 0.4) tail = tail.slice(firstNewline + 1);

  const omittedChars = Math.max(0, normalized.length - head.length - tail.length);
  const omittedLines = normalized.slice(head.length, normalized.length - tail.length).split('\n').length - 1;
  const text = `${head}\n\n[... пропущено ${omittedChars.toLocaleString('ru-RU')} символов (~${omittedLines.toLocaleString('ru-RU')} строк) лога ...]\n\n${tail}`;

  return {
    text,
    truncated: true,
    includedChars: head.length + tail.length,
    omittedChars,
    originalChars,
  };
}

function describeEnvironment(analysis: LogAnalysis): string {
  const env = analysis.environment;
  const parts: string[] = [];
  if (env.minecraftVersion) parts.push(`Minecraft ${env.minecraftVersion}`);
  if (env.loader) parts.push(`${env.loader}${env.loaderVersion ? ` ${env.loaderVersion}` : ''}`);
  if (env.javaVersion) parts.push(`Java ${env.javaVersion}`);
  if (env.os) parts.push(env.os);
  if (env.modsCount !== undefined) parts.push(`модов загружается: ${env.modsCount}`);
  return parts.length > 0 ? parts.join('; ') : 'не определено по строкам лога';
}

/** Текстовая сводка локального разбора — используется в запросе к ИИ. */
export function buildLocalSummary(analysis: LogAnalysis, maxIssues = 10): string {
  const lines: string[] = [];
  lines.push(`Файл: ${analysis.fileName}`);
  lines.push(`Окружение: ${describeEnvironment(analysis)}`);
  lines.push(
    `Статистика: строк — ${analysis.stats.totalLines}, ошибок — ${analysis.stats.errorLines}, предупреждений — ${analysis.stats.warningLines}, найдено проблем — ${analysis.issues.length}, оценка состояния — ${analysis.health.score}/100 (${analysis.health.label}).`,
  );
  lines.push('');

  if (analysis.issues.length === 0) {
    lines.push('Локальный движок не нашёл проблем по своим шаблонам.');
    lines.push('Всё равно проверь лог самостоятельно: возможно, проблема нетипичная или замаскирована.');
    return lines.join('\n');
  }

  lines.push(`Проблемы, найденные локальным движком (отсортированы по важности, показаны первые ${Math.min(analysis.issues.length, maxIssues)} из ${analysis.issues.length}):`);
  analysis.issues.slice(0, maxIssues).forEach((issue, index) => {
    lines.push('');
    lines.push(
      `${index + 1}. [${SEVERITY_LABELS[issue.severity]} · ${CATEGORY_LABELS[issue.category]} · уверенность: ${CONFIDENCE_LABELS[issue.confidence]}] ${issue.title} (совпадений в логе: ${issue.matchCount})`,
    );
    lines.push(`   Суть: ${issue.summary}`);
    if (issue.details.length > 0) lines.push(`   Детали: ${issue.details.join('; ')}`);
    const evidence = issue.evidence.slice(0, 3);
    if (evidence.length > 0) {
      lines.push('   Улики:');
      evidence.forEach((ev) => {
        const text = ev.text.length > 280 ? `${ev.text.slice(0, 279)}…` : ev.text;
        lines.push(`   - строка ${ev.line}: ${text}`);
      });
    }
  });
  if (analysis.issues.length > maxIssues) {
    lines.push('');
    lines.push(`Ещё ${analysis.issues.length - maxIssues} менее важных проблем не перечислены — ищи их в приложенном фрагменте лога.`);
  }
  return lines.join('\n');
}

export interface BuiltPrompt {
  messages: AiMessage[];
  excerpt: LogExcerpt;
  userPromptChars: number;
}

export function buildAiMessages(analysis: LogAnalysis, maxLogChars: number): BuiltPrompt {
  const excerpt = buildLogExcerpt(analysis.logText, maxLogChars);
  const summary = buildLocalSummary(analysis);
  const userContent = [
    'Ниже — данные для разбора. Проанализируй лог и дай ответ по заданному формату.',
    '',
    '=== ЛОКАЛЬНЫЙ ПРЕДВАРИТЕЛЬНЫЙ РАЗБОР ===',
    summary,
    '',
    '=== ФРАГМЕНТ ЛОГА ===',
    excerpt.truncated
      ? `Лог слишком большой, поэтому показаны начало и конец (всего ${excerpt.originalChars.toLocaleString('ru-RU')} символов, пропущено ${excerpt.omittedChars.toLocaleString('ru-RU')}). Локальные улики выше помогают не упустить ошибки из середины.`
      : 'Лог передан целиком.',
    '```text',
    excerpt.text,
    '```',
    '',
    'Проверь выводы локального движка, назови первопричину и дай понятный план исправления на русском языке.',
  ].join('\n');

  return {
    messages: [
      { role: 'system', content: AI_SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    excerpt,
    userPromptChars: userContent.length,
  };
}

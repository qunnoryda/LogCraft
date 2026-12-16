import { interpolate } from '../i18n/interpolate';
import { categoryLabel, confidenceLabel, severityLabel } from '../i18n/labels';
import { promptText } from '../i18n/prompt';
import type { AiMessage, Language, LogAnalysis } from '../types';
import { formatNumber } from './format';

export const AI_SYSTEM_PROMPT = promptText('ru').system;

export interface LogExcerpt {
  text: string;
  truncated: boolean;
  includedChars: number;
  omittedChars: number;
  originalChars: number;
}

/** Берёт начало и конец лога, если он не помещается в лимит. */
export function buildLogExcerpt(logText: string, maxChars: number, lang: Language = 'ru'): LogExcerpt {
  const originalChars = logText.length;
  const limit = Math.max(2_000, Math.floor(maxChars));
  if (originalChars <= limit) {
    return { text: logText, truncated: false, includedChars: originalChars, omittedChars: 0, originalChars };
  }

  const markerBudget = 180;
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
  const marker = interpolate(promptText(lang).excerptMarker, {
    chars: formatNumber(omittedChars, lang),
    lines: formatNumber(omittedLines, lang),
  });
  const text = `${head}\n\n${marker}\n\n${tail}`;

  return {
    text,
    truncated: true,
    includedChars: head.length + tail.length,
    omittedChars,
    originalChars,
  };
}

function describeEnvironment(analysis: LogAnalysis, lang: Language): string {
  const env = analysis.environment;
  const parts: string[] = [];
  if (env.minecraftVersion) parts.push(`Minecraft ${env.minecraftVersion}`);
  if (env.loader) parts.push(`${env.loader}${env.loaderVersion ? ` ${env.loaderVersion}` : ''}`);
  if (env.javaVersion) parts.push(`Java ${env.javaVersion}`);
  if (env.os) parts.push(env.os);
  if (env.modsCount !== undefined) parts.push(interpolate(promptText(lang).envMods, { count: env.modsCount }));
  return parts.length > 0 ? parts.join('; ') : promptText(lang).envUndefined;
}

/** Текстовая сводка локального разбора — используется в запросе к ИИ. */
export function buildLocalSummary(analysis: LogAnalysis, maxIssues = 10, lang: Language = 'ru'): string {
  const text = promptText(lang);
  const lines: string[] = [];
  lines.push(interpolate(text.summaryFile, { name: analysis.fileName }));
  lines.push(interpolate(text.summaryEnv, { env: describeEnvironment(analysis, lang) }));
  lines.push(
    interpolate(text.summaryStats, {
      total: analysis.stats.totalLines,
      errors: analysis.stats.errorLines,
      warnings: analysis.stats.warningLines,
      issues: analysis.issues.length,
      score: analysis.health.score,
      label: analysis.health.label,
    }),
  );
  lines.push('');

  if (analysis.issues.length === 0) {
    lines.push(text.summaryNoIssues1);
    lines.push(text.summaryNoIssues2);
    return lines.join('\n');
  }

  lines.push(
    interpolate(text.summaryIssuesHeader, {
      shown: Math.min(analysis.issues.length, maxIssues),
      total: analysis.issues.length,
    }),
  );
  analysis.issues.slice(0, maxIssues).forEach((issue, index) => {
    lines.push('');
    lines.push(
      interpolate(text.issueHeader, {
        index: index + 1,
        severity: severityLabel(lang, issue.severity),
        category: categoryLabel(lang, issue.category),
        confidence: confidenceLabel(lang, issue.confidence),
        title: issue.title,
        matches: issue.matchCount,
      }),
    );
    lines.push(interpolate(text.issueSummary, { summary: issue.summary }));
    if (issue.details.length > 0) lines.push(interpolate(text.issueDetails, { details: issue.details.join('; ') }));
    const evidence = issue.evidence.slice(0, 3);
    if (evidence.length > 0) {
      lines.push(text.issueEvidence);
      evidence.forEach((ev) => {
        const lineText = ev.text.length > 280 ? `${ev.text.slice(0, 279)}…` : ev.text;
        lines.push(interpolate(text.issueLine, { line: ev.line, text: lineText }));
      });
    }
  });
  if (analysis.issues.length > maxIssues) {
    lines.push('');
    lines.push(interpolate(text.moreIssues, { count: analysis.issues.length - maxIssues }));
  }
  return lines.join('\n');
}

export interface BuiltPrompt {
  messages: AiMessage[];
  excerpt: LogExcerpt;
  userPromptChars: number;
}

export function buildAiMessages(analysis: LogAnalysis, maxLogChars: number, lang: Language = 'ru'): BuiltPrompt {
  const text = promptText(lang);
  const excerpt = buildLogExcerpt(analysis.logText, maxLogChars, lang);
  const summary = buildLocalSummary(analysis, 10, lang);
  const userContent = [
    text.userIntro,
    '',
    text.userLocalHeader,
    summary,
    '',
    text.userLogHeader,
    excerpt.truncated
      ? interpolate(text.userTruncated, {
          original: formatNumber(excerpt.originalChars, lang),
          omitted: formatNumber(excerpt.omittedChars, lang),
        })
      : text.userFull,
    '```text',
    excerpt.text,
    '```',
    '',
    text.userOutro,
  ].join('\n');

  return {
    messages: [
      { role: 'system', content: text.system },
      { role: 'user', content: userContent },
    ],
    excerpt,
    userPromptChars: userContent.length,
  };
}

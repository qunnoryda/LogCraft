import { FALLBACK, RULES, type Rule } from '../data/rules';
import { analyzerText, at } from '../i18n/analyzer';
import { interpolate } from '../i18n/interpolate';
import { getRuleText } from '../i18n/rules';
import type {
  CategoryId,
  Confidence,
  EnvironmentInfo,
  Evidence,
  HealthInfo,
  Issue,
  Language,
  LogAnalysis,
  LogStats,
  Severity,
} from '../types';

const MAX_EVIDENCE = 8;
const MAX_EVIDENCE_CHARS = 700;
const MAX_GENERIC_GROUPS = 3;

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, error: 1, warning: 2, info: 3 };

interface RuleMatch {
  rule: Rule;
  count: number;
  lineIndices: number[];
  evidence: Evidence[];
}

function evidenceText(line: string): string {
  const cleaned = line.trim().replace(/\t/g, '  ').replace(/\s+$/, '');
  if (cleaned.length <= MAX_EVIDENCE_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_EVIDENCE_CHARS - 1)}…`;
}

function uniqueStrings(values: string[], limit = 6): string[] {
  const out: string[] = [];
  for (const value of values) {
    const v = value.trim();
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= limit) break;
  }
  return out;
}

function truncate(value: string, max: number): string {
  const v = value.trim();
  return v.length > max ? `${v.slice(0, max - 1)}…` : v;
}

/* ------------------------------------------------------------------ */
/*  Классификация строк                                                */
/* ------------------------------------------------------------------ */

const ERROR_WORD_RE = /\b(?:ERROR|FATAL|SEVERE)\b/;
const WARN_WORD_RE = /\bWARN(?:ING)?\b/;
const EXCEPTION_LINE_RE = /^(?:Caused by:\s*)?(?:[a-z_$][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error)\b/;
const EXCEPTION_IN_THREAD_RE = /^Exception in thread\b/;

/** 2 — ошибка, 1 — предупреждение, 0 — информация. */
export function classifyLine(line: string): 0 | 1 | 2 {
  const trimmed = line.trim();
  if (!trimmed) return 0;
  if (ERROR_WORD_RE.test(trimmed)) return 2;
  if (EXCEPTION_LINE_RE.test(trimmed) || EXCEPTION_IN_THREAD_RE.test(trimmed)) return 2;
  if (WARN_WORD_RE.test(trimmed)) return 1;
  return 0;
}

/* ------------------------------------------------------------------ */
/*  Определение окружения                                              */
/* ------------------------------------------------------------------ */

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const value = match[1].trim().replace(/[.,;:)\]]+$/, '');
      if (value) return value;
    }
  }
  return undefined;
}

export function extractEnvironment(_lines: string[], logText: string): EnvironmentInfo {
  const sample = logText.length > 400_000 ? `${logText.slice(0, 200_000)}\n${logText.slice(-200_000)}` : logText;
  const env: EnvironmentInfo = {};

  env.minecraftVersion = firstMatch(sample, [
    /Minecraft Version:\s*([0-9][0-9A-Za-z._+-]*)/i,
    /(?:Starting minecraft server version|Loading Minecraft|Minecraft version|Setting version to)\s+([0-9][0-9A-Za-z._+-]*)/i,
    /--fml\.(?:mc|minecraft)Version[,=:\s]+([0-9][0-9A-Za-z._+-]*)/i,
    /--version[,=:\s]+([0-9]+\.[0-9]+(?:\.[0-9]+)?(?:-[A-Za-z0-9.]+)?)/i,
    /Minecraft\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i,
  ]);

  if (/neoforge/i.test(sample)) env.loader = 'NeoForge';
  else if (/fabricloader|fabric-loader|fabric loader|net\.fabricmc/i.test(sample)) env.loader = 'Fabric';
  else if (/quiltloader|quilt loader|org\.quiltmc/i.test(sample)) env.loader = 'Quilt';
  else if (/\bforge\b|net\.minecraftforge|cpw\.mods\.modlauncher|--fml\.|fml\.earlydisplay/i.test(sample)) env.loader = 'Forge';

  if (env.loader === 'Fabric') {
    env.loaderVersion = firstMatch(sample, [
      /Fabric Loader(?:\s+version)?[:\s]+([0-9][^\s,)]*)/i,
      /fabricloader[^\d\n]{0,16}(\d+\.\d+\.\d+[^\s,)]*)/i,
    ]);
  } else if (env.loader === 'Quilt') {
    env.loaderVersion = firstMatch(sample, [/Quilt Loader(?:\s+version)?[:\s]+([0-9][^\s,)]*)/i]);
  } else if (env.loader === 'Forge' || env.loader === 'NeoForge') {
    env.loaderVersion = firstMatch(sample, [
      /--fml\.(?:neoForge|forge)Version[,=:\s]+([0-9][^\s,\]]*)/i,
      /(?:NeoForge|Forge)\s*(?:version)?[:\s]+([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i,
    ]);
  }

  env.javaVersion = firstMatch(sample, [
    /Java Version:\s*([0-9][0-9A-Za-z._+-]*)/i,
    /java\.version\s*[=:]\s*['"]?([0-9][0-9A-Za-z._+-]*)/i,
    /JVM Version:\s*([0-9][^\s,;)]*)/i,
    /Using Java(?:\s+version)?[:\s]+([0-9][0-9A-Za-z._+-]*)/i,
    /Java Runtime(?:\s+version)?[:\s]+([0-9][0-9A-Za-z._+-]*)/i,
  ]);

  const osMatch = sample.match(/Operating System:\s*([^\r\n]+)/i);
  if (osMatch?.[1]) env.os = truncate(osMatch[1].replace(/\s+/g, ' '), 64);

  const modsMatch = sample.match(/(?:Loading|Loaded)\s+(\d+)\s+mods\b/i) ?? sample.match(/Found\s+(\d+)\s+mod files?\b/i);
  if (modsMatch?.[1]) {
    const count = Number.parseInt(modsMatch[1], 10);
    if (Number.isFinite(count)) env.modsCount = count;
  }

  if (!env.minecraftVersion) {
    // Иногда версия есть только в имени файла-пути внутри лога.
    const versionFromPath = sample.match(/(?:^|[\\/])minecraft[\\/](1\.\d+(?:\.\d+)?)(?:[\\/]|$)/i);
    if (versionFromPath?.[1]) env.minecraftVersion = versionFromPath[1];
  }

  return env;
}

/* ------------------------------------------------------------------ */
/*  Извлечение деталей из строк улик                                   */
/* ------------------------------------------------------------------ */

const JAVA_BY_CLASS_MAJOR: Record<number, string> = {
  45: 'Java 1.1',
  46: 'Java 1.2',
  47: 'Java 1.3',
  48: 'Java 1.4',
};

export function javaFromClassMajor(major: number): string {
  if (major >= 49) return `Java ${major - 44}`;
  return JAVA_BY_CLASS_MAJOR[major] ?? `Java (class file ${major})`;
}

function formatJavaVersion(version: string): string {
  const clean = version.trim().replace(/^['"]|['"]$/g, '');
  return /^java/i.test(clean) ? clean : `Java ${clean}`;
}

function extractJarNames(evidence: Evidence[]): string[] {
  const jars: string[] = [];
  for (const item of evidence) {
    for (const match of item.text.matchAll(/([A-Za-z0-9_.+-]+\.jar)/gi)) {
      if (match[1] && !jars.includes(match[1])) jars.push(match[1]);
    }
  }
  return jars.slice(0, 4);
}

function extractDetails(
  ruleId: string,
  evidence: Evidence[],
  env: EnvironmentInfo,
  allLines: string[],
  lang: Language,
): string[] {
  const details: string[] = [];
  const texts = evidence.map((item) => item.text);

  switch (ruleId) {
    case 'java-version': {
      for (const text of texts) {
        const needed = text.match(/class file version (\d+)(?:\.\d+)?/i);
        const supported = text.match(/only recognizes class file versions up to (\d+)/i);
        if (needed?.[1]) {
          details.push(
            at(lang, 'fileCompiledFor', { java: javaFromClassMajor(Number(needed[1])), major: needed[1] }),
          );
        }
        if (supported?.[1]) {
          details.push(
            at(lang, 'javaSupportsUpTo', {
              major: supported[1],
              java: javaFromClassMajor(Number(supported[1])),
            }),
          );
        }
      }
      if (env.javaVersion) details.push(at(lang, 'javaRunning', { java: formatJavaVersion(env.javaVersion) }));
      break;
    }
    case 'java-too-new': {
      for (const text of texts) {
        const major = text.match(/major version (\d+)/i);
        if (major?.[1]) {
          details.push(at(lang, 'classMajor', { java: javaFromClassMajor(Number(major[1])), major: major[1] }));
        }
      }
      if (env.javaVersion) details.push(at(lang, 'javaRunning', { java: formatJavaVersion(env.javaVersion) }));
      break;
    }
    case 'out-of-memory': {
      for (const text of texts) {
        const message = text.match(/OutOfMemoryError(?::\s*([^\r\n]+))?/i);
        if (message?.[1]) details.push(at(lang, 'errorType', { type: truncate(message[1], 110) }));
      }
      break;
    }
    case 'mod-missing-dependency': {
      for (const text of texts) {
        const fabric = text.match(
          /Mod '(.+?)' \(([^)]+)\)\s+\S+\s+requires (?:any version|version ([^,\n]+)) of ([^,\n]+), which is missing/i,
        );
        if (fabric) {
          const versionNote = fabric[3]
            ? at(lang, 'requiresVersion', { version: fabric[3] })
            : at(lang, 'anyVersion');
          details.push(at(lang, 'missingMod', { mod: fabric[4] }));
          details.push(at(lang, 'neededFor', { mod: fabric[1], version: fabric[2], note: versionNote }));
        }
        const forge = text.match(
          /Mod ID:\s*'([^']+)', Requested by:\s*'([^']+)', Expected range:\s*'([^']+)', Actual version:\s*'\[MISSING\]'/i,
        );
        if (forge) {
          details.push(at(lang, 'missingMod', { mod: forge[1] }));
          details.push(at(lang, 'neededForSimple', { mod: forge[2], version: forge[3] }));
        }
      }
      break;
    }
    case 'mod-version-mismatch': {
      for (const text of texts) {
        const fabric = text.match(
          /Mod '(.+?)' \(([^)]+)\)\s+\S+\s+requires (?:any version|version ([^,\n]+)) of ([^,\n]+), but only the wrong version is present:\s*([^!\n]+)/i,
        );
        if (fabric) {
          details.push(
            at(lang, 'conflictInstalled', {
              mod: fabric[4],
              needed: fabric[3] ?? at(lang, 'anyWord'),
              installed: fabric[5].trim(),
            }),
          );
          details.push(at(lang, 'requiresMod', { mod: fabric[1], version: fabric[2] }));
        }
        const forge = text.match(
          /Mod ID:\s*'([^']+)', Requested by:\s*'([^']+)', Expected range:\s*'([^']+)', Actual version:\s*'(?!\[MISSING\])([^']+)'/i,
        );
        if (forge) {
          details.push(at(lang, 'conflictInstalled', { mod: forge[1], needed: forge[3], installed: forge[4] }));
          details.push(at(lang, 'requiresModSimple', { mod: forge[2] }));
        }
      }
      break;
    }
    case 'mod-duplicate': {
      for (const text of texts) {
        const id = text.match(/mod id\s*['"]?([a-z0-9_.-]+)/i) ?? text.match(/duplicate mod:?\s*['"]?([a-z0-9_.-]+)/i);
        if (id?.[1]) details.push(at(lang, 'duplicateModId', { id: id[1] }));
      }
      break;
    }
    case 'corrupt-jar': {
      for (const jar of extractJarNames(evidence)) details.push(at(lang, 'problemFile', { file: jar }));
      break;
    }
    case 'mixin-failed': {
      for (const text of texts) {
        const both = text.match(/Mixin \[([^\]]+)\] from mod \[([^\]]+)\]/i);
        if (both) {
          details.push(at(lang, 'problemMod', { mod: both[2] }));
          details.push(at(lang, 'mixin', { mixin: truncate(both[1], 80) }));
        }
        const applyFor = text.match(/Mixin apply for mod (\S+?)(?:\s+failed|:|\s+\(|$)/i);
        if (applyFor) details.push(at(lang, 'problemMod', { mod: applyFor[1] }));
        const config = text.match(/Mixin config\s+['"]?([^\s'"]+\.json)/i) ?? text.match(/([a-z0-9_.-]+\.mixins\.json)/i);
        if (config?.[1]) details.push(at(lang, 'config', { config: config[1] }));
      }
      break;
    }
    case 'opengl': {
      for (const text of texts) {
        const glfw = text.match(/GLFW error (\d+):\s*([^\r\n]+)/i);
        if (glfw) details.push(`GLFW ${glfw[1]}: ${truncate(glfw[2].replace(/^WGL:\s*/i, ''), 110)}`);
      }
      break;
    }
    case 'native-crash': {
      const modules: string[] = [];
      const collectModules = (text: string) => {
        const frame = text.match(/\[([^\s+\]]+\.(?:dll|so|dylib))/i) ?? text.match(/([A-Za-z0-9_.+-]+\.(?:dll|so|dylib))/i);
        if (frame?.[1] && !modules.some((m) => m.toLowerCase() === frame[1].toLowerCase())) modules.push(frame[1]);
      };
      texts.forEach(collectModules);
      if (modules.length === 0) {
        // Строка «# C  [nvoglv64.dll+0x…]» не всегда попадает в улики напрямую — ищем её рядом.
        const firstIndex = (evidence[0]?.line ?? 1) - 1;
        const from = Math.max(0, firstIndex - 2);
        const to = Math.min(allLines.length, firstIndex + 32);
        for (let i = from; i < to; i += 1) {
          const line = allLines[i];
          if (/\.(?:dll|so|dylib)/i.test(line)) collectModules(line);
        }
      }
      // Сначала показываем модули, которые обычно являются причиной, а не jvm.dll.
      const sorted = modules.sort((a, b) => Number(/jvm\.dll$/i.test(a)) - Number(/jvm\.dll$/i.test(b)));
      for (const module of sorted.slice(0, 2)) details.push(at(lang, 'problemModule', { module }));
      break;
    }
    case 'port-in-use': {
      const portMatch =
        texts.map((t) => t.match(/Port (\d+) is already in use/i)?.[1]).find(Boolean) ??
        (() => {
          const firstIndex = evidence[0]?.line ?? 1;
          const from = Math.max(0, firstIndex - 1 - 8);
          const to = Math.min(allLines.length, firstIndex - 1 + 8);
          const nearby = allLines.slice(from, to).join('\n');
          return (
            nearby.match(/Starting Minecraft server on [^\s:]*:(\d{2,5})/i)?.[1] ??
            nearby.match(/\bport[:\s]+(\d{2,5})\b/i)?.[1]
          );
        })();
      if (portMatch) details.push(at(lang, 'port', { port: portMatch }));
      break;
    }
    case 'datapack-error':
    case 'resourcepack-error': {
      for (const text of texts) {
        const file = text.match(/data file\s+([^\s]+)/i)?.[1] ?? text.match(/([^\s/\\:'"]+\.(?:json|mcfunction|mcmeta))/i)?.[1];
        if (file) details.push(at(lang, 'problemFile', { file: truncate(file, 90) }));
        const pack = text.match(/([^\s/\\:'"]+\.zip)/i)?.[1];
        if (pack) details.push(at(lang, 'packageName', { pack }));
        const packName = text.match(/(?:data|resource)\s?pack\s+['"]([^'"]+)['"]/i)?.[1];
        if (packName) details.push(at(lang, 'packageName', { pack: truncate(packName, 80) }));
      }
      break;
    }
    case 'missing-assets': {
      for (const text of texts) {
        const resource = text.match(
          /(?:Unable to (?:load|find|play) (?:unknown sound ?event|model|texture|sound|particle|shader)|Missing (?:model|texture|sound(?: event)?|particle))[:\s]+([a-z0-9_.-]+:[a-z0-9_./-]+)/i,
        );
        if (resource?.[1]) details.push(at(lang, 'resource', { resource: resource[1] }));
      }
      break;
    }
    default:
      break;
  }

  return uniqueStrings(details, 6);
}

/* ------------------------------------------------------------------ */
/*  Основной разбор                                                    */
/* ------------------------------------------------------------------ */

function buildRuleIssue(match: RuleMatch, env: EnvironmentInfo, allLines: string[], lang: Language): Issue {
  const { rule } = match;
  const text = getRuleText(rule.id, lang, {
    title: rule.title,
    summary: rule.summary,
    explanation: rule.explanation,
    steps: rule.steps,
  });
  return {
    id: rule.id,
    ruleId: rule.id,
    title: text.title,
    category: rule.category,
    severity: rule.severity,
    confidence: rule.confidence,
    summary: text.summary,
    explanation: text.explanation,
    steps: [...text.steps],
    details: extractDetails(rule.id, match.evidence, env, allLines, lang),
    evidence: match.evidence,
    matchCount: match.count,
    tags: [...rule.tags],
  };
}

/* ---------- Запасные правила ---------- */

interface ExceptionGroup {
  key: string;
  fullClass: string;
  simpleName: string;
  message: string;
  lineIndices: number[];
  firstLineIndex: number;
}

const EXCEPTION_FIND_RE = /(?:^|[\s:])((?:[a-z_$][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error))(?::\s*(.*))?$/;

function normalizeExceptionMessage(message: string): string {
  return message
    .replace(/0x[0-9a-f]+/gi, '0x…')
    .replace(/\b\d+\b/g, 'N')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function findException(line: string): { fullClass: string; message: string } | null {
  const trimmed = line.trim();
  if (!trimmed || /^(?:at |\.\.\. |Suppressed:)/.test(trimmed)) return null;
  const match = trimmed.match(EXCEPTION_FIND_RE);
  if (!match?.[1]) return null;
  return { fullClass: match[1], message: (match[2] ?? '').trim() };
}

function buildGenericExceptionIssues(
  lines: string[],
  levelByLine: Uint8Array,
  covered: Set<number>,
  lang: Language,
): { issues: Issue[]; covered: Set<number> } {
  const groups = new Map<string, ExceptionGroup>();

  lines.forEach((line, index) => {
    if (covered.has(index) || levelByLine[index] !== 2) return;
    const found = findException(line);
    if (!found) return;
    const simpleName = found.fullClass.split('.').pop() ?? found.fullClass;
    const key = `${found.fullClass}|${normalizeExceptionMessage(found.message)}`;
    const existing = groups.get(key);
    if (existing) {
      existing.lineIndices.push(index);
      if (!existing.message && found.message) existing.message = found.message;
    } else {
      groups.set(key, {
        key,
        fullClass: found.fullClass,
        simpleName,
        message: found.message,
        lineIndices: [index],
        firstLineIndex: index,
      });
    }
  });

  const genericCovered = new Set<number>();
  const selected = [...groups.values()]
    .sort((a, b) => b.lineIndices.length - a.lineIndices.length || a.firstLineIndex - b.firstLineIndex)
    .slice(0, MAX_GENERIC_GROUPS);

  const t = analyzerText(lang);
  const base = {
    title: t.genericRuTitle,
    summary: t.genericRuSummaryNoMessage,
    explanation: t.genericRuExplanation,
    steps: [t.genericRuStep1, t.genericRuStep2, t.genericRuStep3],
  };
  const text = getRuleText('generic-exception', lang, base);

  const issues: Issue[] = selected.map((group, i) => {
    group.lineIndices.forEach((idx) => genericCovered.add(idx));
    const message = group.message.replace(/\s+/g, ' ').trim();
    return {
      id: `generic-exception-${i + 1}`,
      ruleId: 'generic-exception',
      title: interpolate(text.title, { name: group.simpleName }),
      category: 'other',
      severity: 'error',
      confidence: 'low',
      summary: message
        ? at(lang, 'genericWithMessage', { name: group.simpleName, message: truncate(message, 150) })
        : interpolate(text.summary, { name: group.simpleName }),
      explanation: text.explanation,
      steps: [...text.steps],
      details: uniqueStrings(
        [
          at(lang, 'genericDetailException', { cls: group.fullClass }),
          ...(message ? [at(lang, 'genericDetailMessage', { msg: truncate(message, 220) })] : []),
        ],
        3,
      ),
      evidence: group.lineIndices.slice(0, 4).map((idx) => ({ line: idx + 1, text: evidenceText(lines[idx]) })),
      matchCount: group.lineIndices.length,
      tags: ['exception', group.simpleName],
    };
  });

  return { issues, covered: genericCovered };
}

function buildUnrecognizedErrorIssue(lines: string[], lineIndices: number[], lang: Language): Issue {
  const fallback = FALLBACK.unrecognizedError;
  const text = getRuleText('unrecognized-error', lang, fallback);
  return {
    id: 'unrecognized-error',
    ruleId: 'unrecognized-error',
    title: text.title,
    category: fallback.category,
    severity: fallback.severity,
    confidence: 'low',
    summary: text.summary,
    explanation: text.explanation,
    steps: [...text.steps],
    details: [],
    evidence: lineIndices.slice(0, 6).map((idx) => ({ line: idx + 1, text: evidenceText(lines[idx]) })),
    matchCount: lineIndices.length,
    tags: ['fallback', 'error'],
  };
}

function buildUnrecognizedWarningIssue(lines: string[], lineIndices: number[], lang: Language): Issue {
  const fallback = FALLBACK.unrecognizedWarning;
  const text = getRuleText('unrecognized-warning', lang, fallback);
  return {
    id: 'unrecognized-warning',
    ruleId: 'unrecognized-warning',
    title: text.title,
    category: fallback.category,
    severity: fallback.severity,
    confidence: 'low',
    summary: text.summary,
    explanation: text.explanation,
    steps: [...text.steps],
    details: [],
    evidence: lineIndices.slice(0, 6).map((idx) => ({ line: idx + 1, text: evidenceText(lines[idx]) })),
    matchCount: lineIndices.length,
    tags: ['fallback', 'warning'],
  };
}

/* ---------- Оценка состояния ---------- */

export function computeHealth(severityCounts: Record<Severity, number>, lang: Language = 'ru'): HealthInfo {
  let penalty = 0;
  const add = (count: number, weight: number) => {
    for (let i = 0; i < count; i += 1) penalty += i === 0 ? weight : weight * 0.35;
  };
  add(severityCounts.critical, 42);
  add(severityCounts.error, 20);
  add(severityCounts.warning, 7);
  add(severityCounts.info, 2);
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  if (severityCounts.critical > 0) {
    return {
      score,
      level: 'critical',
      label: at(lang, 'healthCriticalLabel'),
      headline: at(lang, 'healthCriticalHeadline'),
    };
  }
  if (severityCounts.error > 0) {
    return {
      score,
      level: 'warning',
      label: at(lang, 'healthWarningLabel'),
      headline: at(lang, 'healthWarningHeadline'),
    };
  }
  if (severityCounts.warning > 0 || severityCounts.info > 0) {
    if (score >= 88) {
      return {
        score,
        level: 'good',
        label: at(lang, 'healthNotesLabel'),
        headline: at(lang, 'healthNotesGoodHeadline'),
      };
    }
    return {
      score,
      level: 'warning',
      label: at(lang, 'healthNotesLabel'),
      headline: at(lang, 'healthNotesWarnHeadline'),
    };
  }
  return {
    score: 100,
    level: 'good',
    label: at(lang, 'healthCleanLabel'),
    headline: at(lang, 'healthCleanHeadline'),
  };
}

function compareIssues(a: Issue, b: Issue): number {
  return (
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    b.matchCount - a.matchCount ||
    (a.evidence[0]?.line ?? 0) - (b.evidence[0]?.line ?? 0)
  );
}

/* ---------- Публичная функция ---------- */

export function analyzeLog(
  logText: string,
  fileName: string,
  fileSize?: number,
  now = Date.now(),
  lang: Language = 'ru',
): LogAnalysis {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const normalized = logText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  const totalLines = lines.length;

  const levelByLine = new Uint8Array(totalLines);
  const errorLineIndices: number[] = [];
  const warningLineIndices: number[] = [];
  let errorLines = 0;
  let warningLines = 0;

  const matches = new Map<string, RuleMatch>();

  for (let i = 0; i < totalLines; i += 1) {
    const line = lines[i];
    const level = classifyLine(line);
    levelByLine[i] = level;
    if (level === 2) {
      errorLines += 1;
      errorLineIndices.push(i);
    } else if (level === 1) {
      warningLines += 1;
      warningLineIndices.push(i);
    }
    if (!line || !line.trim()) continue;

    for (const rule of RULES) {
      let matched = false;
      for (const pattern of rule.patterns) {
        if (pattern.test(line)) {
          matched = true;
          break;
        }
      }
      if (!matched) continue;

      let entry = matches.get(rule.id);
      if (!entry) {
        entry = { rule, count: 0, lineIndices: [], evidence: [] };
        matches.set(rule.id, entry);
      }
      entry.count += 1;
      entry.lineIndices.push(i);
      if (entry.evidence.length < MAX_EVIDENCE) {
        entry.evidence.push({ line: i + 1, text: evidenceText(line) });
      }
    }
  }

  const env = extractEnvironment(lines, normalized);
  const foundIds = new Set(matches.keys());

  const ruleIssues: Issue[] = [];
  for (const rule of RULES) {
    const match = matches.get(rule.id);
    if (!match) continue;
    if (rule.supersededBy?.some((id) => foundIds.has(id))) continue;
    ruleIssues.push(buildRuleIssue(match, env, lines, lang));
  }

  const covered = new Set<number>();
  for (const issue of ruleIssues) {
    for (const ev of issue.evidence) covered.add(ev.line - 1);
  }
  // Для правил, чьи улики обрезаны до MAX_EVIDENCE, также помечаем все совпавшие строки.
  for (const match of matches.values()) {
    if (ruleIssues.some((issue) => issue.ruleId === match.rule.id)) {
      match.lineIndices.forEach((idx) => covered.add(idx));
    }
  }

  const issues: Issue[] = [...ruleIssues];
  const hasSeriousRuleIssue = ruleIssues.some((issue) => issue.severity === 'critical' || issue.severity === 'error');

  if (!hasSeriousRuleIssue) {
    const generic = buildGenericExceptionIssues(lines, levelByLine, covered, lang);
    generic.issues.forEach((issue) => issues.push(issue));
    generic.covered.forEach((idx) => covered.add(idx));

    const uncoveredErrors = errorLineIndices.filter((idx) => !covered.has(idx));
    if (uncoveredErrors.length > 0) {
      issues.push(buildUnrecognizedErrorIssue(lines, uncoveredErrors, lang));
    }
  }

  if (issues.length === 0 && warningLineIndices.length > 0) {
    issues.push(buildUnrecognizedWarningIssue(lines, warningLineIndices, lang));
  }

  issues.sort(compareIssues);

  const severityCounts: Record<Severity, number> = { critical: 0, error: 0, warning: 0, info: 0 };
  const matchedLineSet = new Set<number>();
  for (const issue of issues) {
    severityCounts[issue.severity] += 1;
    for (const ev of issue.evidence) matchedLineSet.add(ev.line);
  }

  const health = computeHealth(severityCounts, lang);
  const analyzedInMs = Math.max(0, Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt) * 10) / 10);

  const stats: LogStats = {
    totalLines,
    errorLines,
    warningLines,
    infoLines: Math.max(0, totalLines - errorLines - warningLines),
    matchedLines: matchedLineSet.size,
    analyzedInMs,
  };

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `log-${now}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    fileName,
    fileSize: fileSize ?? new Blob([logText]).size,
    analyzedAt: now,
    logText,
    stats,
    health,
    issues,
    environment: env,
    severityCounts,
  };
}

/** Удобный доступ к правилам для интерфейса. */
export function getRuleCount(): number {
  return RULES.length;
}

export type { CategoryId, Confidence };

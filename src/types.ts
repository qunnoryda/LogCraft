export type Severity = 'critical' | 'error' | 'warning' | 'info';

export type CategoryId =
  | 'java'
  | 'memory'
  | 'mods'
  | 'graphics'
  | 'world'
  | 'network'
  | 'auth'
  | 'resources'
  | 'launcher'
  | 'performance'
  | 'other';

export type Confidence = 'high' | 'medium' | 'low';

export interface Evidence {
  line: number;
  text: string;
}

export interface Issue {
  id: string;
  ruleId: string;
  title: string;
  category: CategoryId;
  severity: Severity;
  confidence: Confidence;
  summary: string;
  explanation: string;
  steps: string[];
  /** Конкретные факты, извлечённые из строк лога (имена модов, версии, файлы). */
  details: string[];
  evidence: Evidence[];
  matchCount: number;
  tags: string[];
}

export interface EnvironmentInfo {
  minecraftVersion?: string;
  loader?: string;
  loaderVersion?: string;
  javaVersion?: string;
  os?: string;
  modsCount?: number;
}

export interface LogStats {
  totalLines: number;
  errorLines: number;
  warningLines: number;
  infoLines: number;
  matchedLines: number;
  analyzedInMs: number;
}

export type HealthLevel = 'critical' | 'warning' | 'good';

export interface HealthInfo {
  score: number;
  level: HealthLevel;
  label: string;
  headline: string;
}

export interface LogAnalysis {
  id: string;
  fileName: string;
  fileSize: number;
  analyzedAt: number;
  logText: string;
  stats: LogStats;
  health: HealthInfo;
  issues: Issue[];
  environment: EnvironmentInfo;
  severityCounts: Record<Severity, number>;
}

/* ---------- Настройки ---------- */

export type ThemeId = 'dark' | 'light' | 'midnight' | 'system';
export type ResolvedTheme = 'dark' | 'light' | 'midnight';
export type Language = 'ru' | 'en' | 'zh';

export type ProviderId = 'openai' | 'openrouter' | 'deepseek' | 'groq' | 'ollama' | 'custom';

export interface ConnectionSettings {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface Settings {
  version: 1;
  theme: ThemeId;
  language: Language;
  provider: ProviderId;
  connections: Record<ProviderId, ConnectionSettings>;
  /** Сколько символов лога максимум отправлять ИИ. */
  aiContextChars: number;
}

/* ---------- ИИ ---------- */

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type AiStatus = 'idle' | 'streaming' | 'done' | 'error' | 'stopped';

export interface AiState {
  status: AiStatus;
  content: string;
  error?: string;
  model?: string;
  provider?: ProviderId;
  startedAt?: number;
  finishedAt?: number;
}

export type PageId = 'analysis' | 'settings';

import { AlertTriangle, Box, Coffee, Layers, ListChecks, Monitor, Package, Sparkles } from 'lucide-react';
import { formatNumber, pluralize } from '../lib/format';
import type { LogAnalysis } from '../types';

interface OverviewProps {
  analysis: LogAnalysis;
  onImprove: () => void;
  improveLabel: string;
  aiStreaming: boolean;
}

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function buildSummary(analysis: LogAnalysis): string {
  const { issues, severityCounts, health } = analysis;
  if (issues.length === 0) {
    return 'В логе нет строк с ошибками и предупреждениями. Если игра всё равно не запускается, проверьте, что выбран правильный файл, или запустите ИИ-разбор.';
  }
  const first = issues[0];
  if (severityCounts.critical > 0) {
    const count = severityCounts.critical;
    return `Критических проблем: ${count}. Начните с «${first.title}» — скорее всего, именно она мешает игре запуститься или работать стабильно.`;
  }
  if (severityCounts.error > 0) {
    return `Ошибок: ${severityCounts.error}. Главная из них — «${first.title}». Исправьте её первой, затем проверьте оставшиеся пункты.`;
  }
  if (health.level === 'good') {
    return 'Серьёзных ошибок нет. Найдены только предупреждения — обычно они не мешают игре, но могут указывать на мелкие неполадки.';
  }
  return 'Ошибок нет, но предупреждений довольно много. Стоит проверить их, если вы замечаете странное поведение игры.';
}

export function Overview({ analysis, onImprove, improveLabel, aiStreaming }: OverviewProps) {
  const { health, severityCounts, stats, environment, issues } = analysis;
  const summary = buildSummary(analysis);
  const dashOffset = CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, health.score)) / 100);

  const envChips: Array<{ key: string; icon: typeof Box; label: string; value: string; title?: string }> = [];
  if (environment.minecraftVersion) {
    envChips.push({
      key: 'mc',
      icon: Box,
      label: 'Minecraft',
      value: environment.minecraftVersion,
    });
  }
  if (environment.loader) {
    envChips.push({
      key: 'loader',
      icon: Layers,
      label: 'Загрузчик',
      value: `${environment.loader}${environment.loaderVersion ? ` ${environment.loaderVersion}` : ''}`,
    });
  }
  if (environment.javaVersion) {
    envChips.push({ key: 'java', icon: Coffee, label: 'Java', value: environment.javaVersion });
  }
  if (environment.modsCount !== undefined) {
    envChips.push({
      key: 'mods',
      icon: Package,
      label: 'Моды',
      value: environment.modsCount === 0 ? 'без модов' : pluralize(environment.modsCount, ['мод', 'мода', 'модов']),
    });
  }
  if (environment.os) {
    envChips.push({ key: 'os', icon: Monitor, label: 'Система', value: environment.os, title: environment.os });
  }

  return (
    <section className={`overview card health-${health.level}`} aria-labelledby="overview-headline" data-testid="overview">
      <div className="overview-top">
        <div
          className="score-ring"
          role="img"
          aria-label={`Оценка состояния лога: ${health.score} из 100. ${health.label}`}
        >
          <svg viewBox="0 0 128 128" width="128" height="128" aria-hidden="true">
            <circle className="score-track" cx="64" cy="64" r={RADIUS} />
            <circle
              className="score-progress"
              cx="64"
              cy="64"
              r={RADIUS}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="score-center" aria-hidden="true">
            <span className="score-num" data-testid="health-score">
              {health.score}
            </span>
            <span className="score-den">из 100</span>
          </div>
        </div>

        <div className="overview-copy">
          <div className="overview-badges">
            <span className={`status-pill is-${health.level}`}>
              {health.level === 'critical' ? (
                <AlertTriangle size={13} aria-hidden="true" />
              ) : health.level === 'warning' ? (
                <AlertTriangle size={13} aria-hidden="true" />
              ) : (
                <ListChecks size={13} aria-hidden="true" />
              )}
              {health.label}
            </span>
            <span className="overview-analyzed">
              Проанализировано за {stats.analyzedInMs < 1 ? 'меньше 1 мс' : `${formatNumber(Math.round(stats.analyzedInMs))} мс`}
            </span>
          </div>
          <h2 className="overview-headline" id="overview-headline">
            {health.headline}
          </h2>
          <p className="overview-summary">{summary}</p>
        </div>

        <div className="overview-actions">
          <button
            type="button"
            className="btn btn-ai"
            onClick={onImprove}
            disabled={aiStreaming}
            data-testid="improve-ai"
          >
            <Sparkles size={17} aria-hidden="true" />
            {improveLabel}
          </button>
        </div>
      </div>

      <div className="overview-bottom">
        <dl className="metrics">
          <div className="metric">
            <dt>Проблем найдено</dt>
            <dd>
              <strong>{issues.length}</strong>
              <span className="metric-note">
                {issues.length === 0 ? 'чисто' : pluralize(issues.length, ['шаблон', 'шаблона', 'шаблонов'])}
              </span>
            </dd>
          </div>
          <div className="metric">
            <dt>Критических</dt>
            <dd>
              <strong className={severityCounts.critical > 0 ? 'text-danger' : undefined}>{severityCounts.critical}</strong>
              <span className="metric-note">ошибок</span>
            </dd>
          </div>
          <div className="metric">
            <dt>Ошибок в логе</dt>
            <dd>
              <strong>{formatNumber(stats.errorLines)}</strong>
              <span className="metric-note">{pluralize(stats.warningLines, ['предупреждение', 'предупреждения', 'предупреждений'])}</span>
            </dd>
          </div>
          <div className="metric">
            <dt>Строк в файле</dt>
            <dd>
              <strong>{formatNumber(stats.totalLines)}</strong>
              <span className="metric-note">совпадений: {formatNumber(stats.matchedLines)}</span>
            </dd>
          </div>
        </dl>

        {envChips.length > 0 ? (
          <div className="env-panel" aria-label="Окружение из лога">
            <div className="env-label">Окружение</div>
            <div className="env-chips">
              {envChips.map((chip) => {
                const Icon = chip.icon;
                return (
                  <span key={chip.key} className="env-chip" title={chip.title ?? `${chip.label}: ${chip.value}`}>
                    <Icon size={14} aria-hidden="true" />
                    <span className="env-chip-label">{chip.label}</span>
                    <span className="env-chip-value">{chip.value}</span>
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

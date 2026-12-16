import { AlertTriangle, Box, Coffee, Layers, ListChecks, Monitor, Package, Sparkles } from 'lucide-react';
import { useI18n, type I18n } from '../i18n';
import type { LogAnalysis } from '../types';

interface OverviewProps {
  analysis: LogAnalysis;
  onImprove: () => void;
  improveLabel: string;
  aiStreaming: boolean;
}

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function buildSummary(analysis: LogAnalysis, i18n: I18n): string {
  const { t, n } = i18n;
  const { issues, severityCounts, health } = analysis;
  if (issues.length === 0) {
    return t('overview.summaryClean');
  }
  const first = issues[0];
  if (severityCounts.critical > 0) {
    return t('overview.summaryCritical', { count: n(severityCounts.critical), title: first.title });
  }
  if (severityCounts.error > 0) {
    return t('overview.summaryError', { count: n(severityCounts.error), title: first.title });
  }
  if (health.level === 'good') {
    return t('overview.summaryGood');
  }
  return t('overview.summaryWarnings');
}

export function Overview({ analysis, onImprove, improveLabel, aiStreaming }: OverviewProps) {
  const i18n = useI18n();
  const { t, n, plural } = i18n;
  const { health, severityCounts, stats, environment, issues } = analysis;
  const summary = buildSummary(analysis, i18n);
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
      label: t('overview.loader'),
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
      label: t('overview.mods'),
      value: environment.modsCount === 0 ? t('overview.modsNone') : plural(environment.modsCount, 'noun.mod'),
    });
  }
  if (environment.os) {
    envChips.push({ key: 'os', icon: Monitor, label: t('overview.system'), value: environment.os, title: environment.os });
  }

  const analyzedFor =
    stats.analyzedInMs < 1 ? t('overview.lessThanMs') : `${n(Math.round(stats.analyzedInMs))} ${t('common.ms')}`;

  return (
    <section className={`overview card health-${health.level}`} aria-labelledby="overview-headline" data-testid="overview">
      <div className="overview-top">
        <div
          className="score-ring"
          role="img"
          aria-label={t('overview.scoreAria', { score: health.score, label: health.label })}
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
            <span className="score-den">{t('overview.scoreOutOf')}</span>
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
            <span className="overview-analyzed">{t('overview.analyzedIn', { time: analyzedFor })}</span>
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
            <dt>{t('overview.metricProblems')}</dt>
            <dd>
              <strong>{n(issues.length)}</strong>
              <span className="metric-note">
                {issues.length === 0 ? t('overview.metricClean') : plural(issues.length, 'noun.pattern')}
              </span>
            </dd>
          </div>
          <div className="metric">
            <dt>{t('overview.metricCritical')}</dt>
            <dd>
              <strong className={severityCounts.critical > 0 ? 'text-danger' : undefined}>{n(severityCounts.critical)}</strong>
              <span className="metric-note">{t('overview.errorsNoun')}</span>
            </dd>
          </div>
          <div className="metric">
            <dt>{t('overview.metricErrors')}</dt>
            <dd>
              <strong>{n(stats.errorLines)}</strong>
              <span className="metric-note">{plural(stats.warningLines, 'noun.warning')}</span>
            </dd>
          </div>
          <div className="metric">
            <dt>{t('overview.metricLines')}</dt>
            <dd>
              <strong>{n(stats.totalLines)}</strong>
              <span className="metric-note">{t('overview.metricMatches', { count: n(stats.matchedLines) })}</span>
            </dd>
          </div>
        </dl>

        {envChips.length > 0 ? (
          <div className="env-panel" aria-label={t('overview.envAria')}>
            <div className="env-label">{t('overview.envLabel')}</div>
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

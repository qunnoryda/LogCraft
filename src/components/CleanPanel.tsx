import { FileCode2, ShieldCheck, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import { getRuleCount } from '../lib/analyzer';
import type { LogAnalysis } from '../types';

interface CleanPanelProps {
  analysis: LogAnalysis;
  onImprove: () => void;
  onOpenRaw: () => void;
}

export function CleanPanel({ analysis, onImprove, onOpenRaw }: CleanPanelProps) {
  const { t, n, plural } = useI18n();
  const { stats } = analysis;
  const timeLabel =
    stats.analyzedInMs < 1 ? t('overview.lessThanMs') : `${n(Math.round(stats.analyzedInMs))} ${t('common.ms')}`;
  return (
    <section className="clean-card card" aria-labelledby="clean-title" data-testid="clean-panel">
      <div className="clean-icon" aria-hidden="true">
        <ShieldCheck size={36} />
      </div>
      <h2 className="clean-title" id="clean-title">
        {t('clean.title')}
      </h2>
      <p className="clean-text">{t('clean.text', { count: n(getRuleCount()) })}</p>
      <div className="clean-stats">
        <div className="clean-stat">
          <span>{t('clean.lines')}</span>
          <strong>{n(stats.totalLines)}</strong>
        </div>
        <div className="clean-stat">
          <span>{t('clean.errors')}</span>
          <strong>{n(0)}</strong>
        </div>
        <div className="clean-stat">
          <span>{t('clean.time')}</span>
          <strong>{timeLabel}</strong>
        </div>
      </div>
      <p className="clean-note">{t('clean.note', { lines: plural(stats.totalLines, 'noun.line') })}</p>
      <div className="clean-actions">
        <button type="button" className="btn btn-ai" onClick={onImprove}>
          <Sparkles size={17} aria-hidden="true" />
          {t('app.improveIdle')}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onOpenRaw}>
          <FileCode2 size={17} aria-hidden="true" />
          {t('clean.openRaw')}
        </button>
      </div>
    </section>
  );
}

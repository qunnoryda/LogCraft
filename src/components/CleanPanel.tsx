import { FileCode2, ShieldCheck, Sparkles } from 'lucide-react';
import { getRuleCount } from '../lib/analyzer';
import { formatNumber, pluralize } from '../lib/format';
import type { LogAnalysis } from '../types';

interface CleanPanelProps {
  analysis: LogAnalysis;
  onImprove: () => void;
  onOpenRaw: () => void;
}

export function CleanPanel({ analysis, onImprove, onOpenRaw }: CleanPanelProps) {
  const { stats } = analysis;
  return (
    <section className="clean-card card" aria-labelledby="clean-title" data-testid="clean-panel">
      <div className="clean-icon" aria-hidden="true">
        <ShieldCheck size={36} />
      </div>
      <h2 className="clean-title" id="clean-title">
        Проблем не найдено
      </h2>
      <p className="clean-text">
        Локальный движок не нашёл в этом логе ошибок и предупреждений, которым соответствуют его {getRuleCount()} шаблонов. Если игра
        всё равно не запускается или ведёт себя странно, проверьте, тот ли это файл, или попросите ИИ посмотреть на лог
        целиком.
      </p>
      <div className="clean-stats">
        <div className="clean-stat">
          <span>Строк в логе</span>
          <strong>{formatNumber(stats.totalLines)}</strong>
        </div>
        <div className="clean-stat">
          <span>Ошибок и предупреждений</span>
          <strong>0</strong>
        </div>
        <div className="clean-stat">
          <span>Время анализа</span>
          <strong>{stats.analyzedInMs < 1 ? '< 1 мс' : `${Math.round(stats.analyzedInMs)} мс`}</strong>
        </div>
      </div>
      <p className="clean-note">
        Проверено {pluralize(stats.totalLines, ['строка', 'строки', 'строк'])} · оценка состояния 100 из 100
      </p>
      <div className="clean-actions">
        <button type="button" className="btn btn-ai" onClick={onImprove}>
          <Sparkles size={17} aria-hidden="true" />
          Улучшить с ИИ
        </button>
        <button type="button" className="btn btn-secondary" onClick={onOpenRaw}>
          <FileCode2 size={17} aria-hidden="true" />
          Открыть исходный лог
        </button>
      </div>
    </section>
  );
}

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, CornerDownRight } from 'lucide-react';
import { useI18n } from '../i18n';
import { classifyLine } from '../lib/analyzer';
import type { LogAnalysis } from '../types';
import { Modal } from './Modal';

interface RawLogModalProps {
  analysis: LogAnalysis;
  highlightLine?: number | null;
  onClose: () => void;
}

const CHUNK = 500;

export function RawLogModal({ analysis, highlightLine, onClose }: RawLogModalProps) {
  const { t, n, bytes, plural } = useI18n();
  const lines = useMemo(() => {
    const normalized = analysis.logText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const result = normalized.split('\n');
    if (result.length > 1 && result[result.length - 1] === '') result.pop();
    return result;
  }, [analysis.logText]);

  const total = lines.length;
  const target = highlightLine && highlightLine >= 1 && highlightLine <= total ? Math.round(highlightLine) : null;

  const initialStart = target && target > CHUNK - 80 ? Math.max(0, target - 180) : 0;
  const [start, setStart] = useState(initialStart);
  const [count, setCount] = useState(() => (target ? Math.max(CHUNK, target - initialStart + 180) : CHUNK));
  const [highlight, setHighlight] = useState<{ line: number; nonce: number } | null>(
    target ? { line: target, nonce: 0 } : null,
  );
  const [jumpValue, setJumpValue] = useState('');
  const [jumpError, setJumpError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const end = Math.min(total, start + count);
  const visible = lines.slice(start, end);

  useEffect(() => {
    if (!highlight) return;
    const frame = requestAnimationFrame(() => {
      const container = logRef.current;
      const element = container?.querySelector<HTMLElement>('.log-line.is-highlight');
      if (container && element) {
        const top = element.offsetTop - container.clientHeight / 2 + element.clientHeight / 2;
        container.scrollTop = Math.max(0, top);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [highlight]);

  const jumpToLine = (line: number) => {
    if (!Number.isFinite(line) || line < 1 || line > total) {
      setJumpError(t('raw.jumpError', { total: n(total) }));
      return;
    }
    const rounded = Math.round(line);
    const newStart = Math.max(0, rounded - 61);
    setStart(newStart);
    setCount(Math.max(420, rounded - newStart + 120));
    setHighlight({ line: rounded, nonce: Date.now() });
    setJumpError(null);
  };

  const handleJumpSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = Number(jumpValue.replace(/\s/g, '').replace(',', '.'));
    if (!jumpValue.trim() || !Number.isFinite(parsed)) {
      setJumpError(t('raw.jumpError', { total: n(total) }));
      return;
    }
    jumpToLine(parsed);
  };

  const showMore = () => {
    setHighlight(null);
    setCount((value) => value + CHUNK);
  };

  const showTop = () => {
    setHighlight(null);
    setStart(0);
    setCount(CHUNK);
  };

  return (
    <Modal
      title={t('raw.title')}
      subtitle={
        <>
          {analysis.fileName} · {plural(total, 'noun.line')} · {bytes(analysis.fileSize)}
        </>
      }
      onClose={onClose}
      size="xl"
      className="raw-log-modal"
      testId="raw-log-modal"
    >
      <div className="raw-toolbar">
        <div className="raw-legend">
          <span className="legend-item">
            <i className="legend-dot is-error" aria-hidden="true" />
            {t('raw.errors')}
          </span>
          <span className="legend-item">
            <i className="legend-dot is-warn" aria-hidden="true" />
            {t('raw.warnings')}
          </span>
          <span className="legend-item">
            <i className="legend-dot is-highlight" aria-hidden="true" />
            {t('raw.evidence')}
          </span>
          <span className="raw-range" data-testid="raw-range">
            {t('raw.range', { start: n(start + 1), end: n(end), total: n(total) })}
          </span>
        </div>
        <form className="log-jump" onSubmit={handleJumpSubmit}>
          <label className="sr-only" htmlFor="log-jump-input">
            {t('raw.lineNumber')}
          </label>
          <input
            id="log-jump-input"
            className="input input-sm mono jump-input"
            type="text"
            inputMode="numeric"
            placeholder={t('raw.linePlaceholder')}
            value={jumpValue}
            onChange={(event) => {
              setJumpValue(event.target.value);
              setJumpError(null);
            }}
            data-testid="log-jump-input"
          />
          <button type="submit" className="btn btn-secondary btn-sm" data-testid="log-jump-submit">
            <CornerDownRight size={14} aria-hidden="true" />
            {t('raw.go')}
          </button>
        </form>
      </div>
      {jumpError ? (
        <p className="field-error raw-jump-error" role="alert">
          {jumpError}
        </p>
      ) : null}

      <div className="log-viewer" ref={logRef} tabIndex={0} aria-label={t('raw.viewerAria')} data-testid="log-viewer">
        {total === 0 ? (
          <div className="log-empty">{t('raw.empty')}</div>
        ) : (
          visible.map((line, index) => {
            const lineNumber = start + index + 1;
            const level = classifyLine(line);
            const highlighted = highlight?.line === lineNumber;
            const classes = ['log-line'];
            if (level === 2) classes.push('is-error');
            else if (level === 1) classes.push('is-warn');
            if (highlighted) classes.push('is-highlight');
            return (
              <div key={lineNumber} className={classes.join(' ')} data-line={lineNumber}>
                <span className="log-ln" aria-hidden="true">
                  {lineNumber}
                </span>
                <code className="log-code">{line || ' '}</code>
              </div>
            );
          })
        )}
      </div>

      {total > CHUNK ? (
        <div className="log-more">
          <span className="log-more-info">
            {t('raw.moreInfo', { start: n(start + 1), end: n(end), total: n(total) })}
          </span>
          <div className="log-more-actions">
            {start > 0 ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={showTop} data-testid="log-top">
                <ArrowUp size={14} aria-hidden="true" />
                {t('raw.top')}
              </button>
            ) : null}
            {end < total ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={showMore} data-testid="log-more">
                <ArrowDown size={14} aria-hidden="true" />
                {t('raw.showMore', { count: n(Math.min(CHUNK, total - end)) })}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

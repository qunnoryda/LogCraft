import type { ReactNode } from 'react';
import { CircleAlert, Eye, Info, Lightbulb, ListChecks, ShieldAlert } from 'lucide-react';
import { CATEGORY_LABELS, CONFIDENCE_LABELS, SEVERITY_LABELS } from '../data/rules';
import { formatNumber } from '../lib/format';
import type { Issue } from '../types';

interface IssueDetailProps {
  issue: Issue;
  onOpenRaw: (line: number) => void;
}

/** Превращает `код` внутри текста в <code>. */
function renderWithInlineCode(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={index} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export function IssueDetail({ issue, onOpenRaw }: IssueDetailProps) {
  const lowConfidence = issue.confidence === 'low';
  return (
    <article className={`detail-card card sev-${issue.severity}`} id="issue-detail" data-testid="issue-detail">
      <header className="detail-head">
        <div className="detail-badges">
          <span className={`badge badge-sev is-${issue.severity}`}>
            <span className={`sev-dot is-${issue.severity}`} aria-hidden="true" />
            {SEVERITY_LABELS[issue.severity]}
          </span>
          <span className="badge badge-neutral">{CATEGORY_LABELS[issue.category]}</span>
          <span className={`badge badge-confidence is-${issue.confidence}`}>
            Уверенность: {CONFIDENCE_LABELS[issue.confidence].toLowerCase()}
          </span>
          {issue.matchCount > 1 ? (
            <span className="badge badge-neutral">Совпадений в логе: {formatNumber(issue.matchCount)}</span>
          ) : null}
        </div>
        <h2 className="detail-title">{issue.title}</h2>
        <p className="detail-summary">{issue.summary}</p>
      </header>

      {issue.details.length > 0 ? (
        <section className="facts-box" aria-label="Что удалось выяснить из лога">
          <div className="facts-title">
            <Lightbulb size={16} aria-hidden="true" />
            Что удалось выяснить из лога
          </div>
          <ul className="facts-list">
            {issue.details.map((detail, index) => (
              <li key={`${detail}-${index}`} className="fact-item">
                <span className="fact-bullet" aria-hidden="true" />
                <span>{detail}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="detail-section">
        <h3 className="section-label">
          <Info size={16} aria-hidden="true" />
          Почему это происходит
        </h3>
        <p className="prose">{issue.explanation}</p>
      </section>

      {issue.evidence.length > 0 ? (
        <section className="detail-section">
          <div className="section-label-row">
            <h3 className="section-label">
              <CircleAlert size={16} aria-hidden="true" />
              Улики в логе
            </h3>
            <span className="section-hint">Нажмите на строку, чтобы открыть её в исходном логе</span>
          </div>
          <div className="evidence-list">
            {issue.evidence.map((item) => (
              <button
                key={`${item.line}-${item.text.slice(0, 24)}`}
                type="button"
                className="evidence-item"
                onClick={() => onOpenRaw(item.line)}
                aria-label={`Открыть строку ${item.line} в исходном логе: ${item.text}`}
                data-testid={`evidence-${item.line}`}
              >
                <span className="evidence-line mono">строка {formatNumber(item.line)}</span>
                <code className="evidence-code">{item.text}</code>
                <span className="evidence-open" aria-hidden="true">
                  <Eye size={16} />
                </span>
              </button>
            ))}
          </div>
          {issue.matchCount > issue.evidence.length ? (
            <p className="evidence-more">
              Показаны первые {issue.evidence.length} совпадений из {formatNumber(issue.matchCount)}. Остальные можно найти
              в исходном логе.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="detail-section">
        <h3 className="section-label">
          <ListChecks size={16} aria-hidden="true" />
          Что делать
        </h3>
        <ol className="steps">
          {issue.steps.map((step, index) => (
            <li key={index} className="step">
              <span className="step-num" aria-hidden="true">
                {index + 1}
              </span>
              <span className="step-text">{renderWithInlineCode(step)}</span>
            </li>
          ))}
        </ol>
      </section>

      {lowConfidence ? (
        <div className="confidence-note" role="note">
          <ShieldAlert size={18} aria-hidden="true" />
          <p>
            Правило сработало по общему шаблону, поэтому возможны неточности. Проверьте улики вручную или запустите
            ИИ-разбор — модель посмотрит на контекст вокруг ошибки.
          </p>
        </div>
      ) : null}
    </article>
  );
}

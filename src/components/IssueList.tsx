import { ChevronRight, ListChecks } from 'lucide-react';
import { CATEGORY_LABELS, SEVERITY_LABELS } from '../data/rules';
import { formatNumber, pluralize } from '../lib/format';
import type { Issue } from '../types';

interface IssueListProps {
  issues: Issue[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function IssueList({ issues, selectedId, onSelect }: IssueListProps) {
  return (
    <section className="issues-card card" aria-labelledby="issues-title">
      <div className="panel-head">
        <h2 className="panel-title" id="issues-title">
          <ListChecks size={18} aria-hidden="true" />
          Найденные проблемы
        </h2>
        <span className="panel-count">{issues.length}</span>
      </div>

      <div className="issue-list" role="list">
        {issues.map((issue) => {
          const active = issue.id === selectedId;
          const firstLine = issue.evidence[0]?.line;
          return (
            <div key={issue.id} role="listitem">
              <button
                type="button"
                className={`issue-item sev-${issue.severity}${active ? ' is-active' : ''}`}
                onClick={() => onSelect(issue.id)}
                aria-pressed={active}
                aria-controls="issue-detail"
                data-testid={`issue-item-${issue.ruleId}`}
              >
                <span className="issue-item-top">
                  <span className={`sev-dot is-${issue.severity}`} aria-hidden="true" />
                  <span className="issue-title">{issue.title}</span>
                  <ChevronRight size={16} aria-hidden="true" className="issue-chevron" />
                </span>
                <span className="issue-meta">
                  <span className={`sev-text is-${issue.severity}`}>{SEVERITY_LABELS[issue.severity]}</span>
                  <span className="meta-sep" aria-hidden="true">
                    ·
                  </span>
                  <span>{CATEGORY_LABELS[issue.category]}</span>
                  {firstLine !== undefined ? (
                    <>
                      <span className="meta-sep" aria-hidden="true">
                        ·
                      </span>
                      <span className="mono">строка {formatNumber(firstLine)}</span>
                    </>
                  ) : null}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      <div className="issues-note">
        Выберите проблему, чтобы увидеть объяснение, улики и план исправления.
        {issues.length > 1 ? ` Всего ${pluralize(issues.length, ['проблема', 'проблемы', 'проблем'])}.` : ''}
      </div>
    </section>
  );
}

import { ChevronRight, ListChecks } from 'lucide-react';
import { useI18n } from '../i18n';
import { categoryLabel, severityLabel } from '../i18n/labels';
import type { Issue } from '../types';

interface IssueListProps {
  issues: Issue[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function IssueList({ issues, selectedId, onSelect }: IssueListProps) {
  const { t, lang, n, plural } = useI18n();
  return (
    <section className="issues-card card" aria-labelledby="issues-title">
      <div className="panel-head">
        <h2 className="panel-title" id="issues-title">
          <ListChecks size={18} aria-hidden="true" />
          {t('issueList.title')}
        </h2>
        <span className="panel-count">{n(issues.length)}</span>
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
                  <span className={`sev-text is-${issue.severity}`}>{severityLabel(lang, issue.severity)}</span>
                  <span className="meta-sep" aria-hidden="true">
                    ·
                  </span>
                  <span>{categoryLabel(lang, issue.category)}</span>
                  {firstLine !== undefined ? (
                    <>
                      <span className="meta-sep" aria-hidden="true">
                        ·
                      </span>
                      <span className="mono">{t('issueList.line', { line: n(firstLine) })}</span>
                    </>
                  ) : null}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      <div className="issues-note">
        {t('issueList.note')}
        {issues.length > 1 ? t('issueList.total', { count: plural(issues.length, 'noun.problem') }) : ''}
      </div>
    </section>
  );
}

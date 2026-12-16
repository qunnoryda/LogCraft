import { Activity, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { getRuleCount } from '../lib/analyzer';
import type { PageId } from '../types';
import { Logo } from './Logo';

interface SidebarProps {
  page: PageId;
  onNavigate: (page: PageId) => void;
  issueCount: number | null;
  aiConfigured: boolean;
}

export function Sidebar({ page, onNavigate, issueCount, aiConfigured }: SidebarProps) {
  const { t } = useI18n();
  return (
    <aside className="sidebar" aria-label={t('sidebar.navAria')}>
      <div className="sidebar-brand">
        <Logo />
      </div>

      <div className="sidebar-label" id="nav-label">
        {t('sidebar.sections')}
      </div>
      <nav className="sidebar-nav" aria-labelledby="nav-label">
        <button
          type="button"
          className={`nav-item${page === 'analysis' ? ' is-active' : ''}`}
          onClick={() => onNavigate('analysis')}
          aria-current={page === 'analysis' ? 'page' : undefined}
          data-testid="nav-analysis"
        >
          <Activity size={19} aria-hidden="true" className="nav-icon" />
          <span className="nav-label">
            <span className="nav-label-long">{t('sidebar.analysisLong')}</span>
            <span className="nav-label-short">{t('sidebar.analysisShort')}</span>
          </span>
          {issueCount !== null && issueCount > 0 ? (
            <span className="nav-badge" aria-label={t('sidebar.issuesFound', { count: issueCount })}>
              {issueCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className={`nav-item${page === 'settings' ? ' is-active' : ''}`}
          onClick={() => onNavigate('settings')}
          aria-current={page === 'settings' ? 'page' : undefined}
          data-testid="nav-settings"
        >
          <SettingsIcon size={19} aria-hidden="true" className="nav-icon" />
          <span className="nav-label">{t('sidebar.settings')}</span>
          <span
            className={`nav-status-dot${aiConfigured ? ' is-on' : ''}`}
            title={aiConfigured ? t('sidebar.aiConfigured') : t('sidebar.aiNotConfigured')}
            aria-hidden="true"
          />
        </button>
      </nav>

      <div className="sidebar-spacer" />

      <div className="sidebar-note">
        <span className="sidebar-note-icon" aria-hidden="true">
          <ShieldCheck size={18} />
        </span>
        <div>
          <div className="sidebar-note-title">{t('sidebar.offlineTitle')}</div>
          <p className="sidebar-note-text">{t('sidebar.offlineText')}</p>
        </div>
      </div>

      <div className="sidebar-foot">
        <span>LogCraft 1.0</span>
        <span className="sidebar-foot-sep" aria-hidden="true" />
        <span>{t('sidebar.rulesCount', { count: getRuleCount() })}</span>
      </div>
    </aside>
  );
}

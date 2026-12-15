import { Activity, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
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
  return (
    <aside className="sidebar" aria-label="Навигация LogCraft">
      <div className="sidebar-brand">
        <Logo />
      </div>

      <div className="sidebar-label" id="nav-label">
        Разделы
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
            <span className="nav-label-long">Анализ лога</span>
            <span className="nav-label-short">Анализ</span>
          </span>
          {issueCount !== null && issueCount > 0 ? (
            <span className="nav-badge" aria-label={`Найдено проблем: ${issueCount}`}>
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
          <span className="nav-label">Настройки</span>
          <span
            className={`nav-status-dot${aiConfigured ? ' is-on' : ''}`}
            title={aiConfigured ? 'ИИ подключён' : 'ИИ не настроен'}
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
          <div className="sidebar-note-title">Работает офлайн</div>
          <p className="sidebar-note-text">Логи остаются на этом компьютере. ИИ подключается только по вашему запросу.</p>
        </div>
      </div>

      <div className="sidebar-foot">
        <span>LogCraft 1.0</span>
        <span className="sidebar-foot-sep" aria-hidden="true" />
        <span>{getRuleCount()} правил</span>
      </div>
    </aside>
  );
}

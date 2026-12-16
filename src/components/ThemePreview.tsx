import { useI18n } from '../i18n';
import { resolveTheme } from '../lib/settings';
import type { ThemeId } from '../types';

interface ThemePreviewProps {
  theme: ThemeId;
  systemDark: boolean;
}

/** Миниатюра интерфейса в выбранной теме. Цвета берутся из CSS-переменных через data-theme. */
export function ThemePreview({ theme, systemDark }: ThemePreviewProps) {
  const { t } = useI18n();
  const resolved = resolveTheme(theme, systemDark);
  return (
    <div className="theme-preview" data-theme={resolved} aria-hidden="true">
      <div className="tp-side">
        <span className="tp-logo" />
        <span className="tp-nav is-active" />
        <span className="tp-nav" />
        <span className="tp-nav tp-nav-short" />
      </div>
      <div className="tp-main">
        <div className="tp-bar">
          <span className="tp-dot" />
          <span className="tp-bar-line" />
          <span className="tp-pill" />
        </div>
        <div className="tp-panel">
          <span className="tp-title" />
          <span className="tp-text" />
          <span className="tp-text tp-text-short" />
        </div>
        <div className="tp-cards">
          <span className="tp-tile tp-tile-danger" />
          <span className="tp-tile" />
          <span className="tp-tile tp-tile-accent" />
        </div>
      </div>
      {theme === 'system' ? <span className="tp-system-badge">{t('common.auto')}</span> : null}
    </div>
  );
}

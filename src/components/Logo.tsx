import { useI18n } from '../i18n';

interface LogoProps {
  compact?: boolean;
}

export function Logo({ compact = false }: LogoProps) {
  const { t } = useI18n();
  return (
    <div className={`brand${compact ? ' brand-compact' : ''}`}>
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="28" height="28" fill="none">
          <path
            d="M16 4.5 26 10v12L16 27.5 6 22V10L16 4.5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M9 16h4l2.2-4 3.2 8 2-4H24"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="brand-text">
        <span className="brand-name">LogCraft</span>
        <span className="brand-tag">{t('brand.tag')}</span>
      </span>
    </div>
  );
}

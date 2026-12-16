import {
  ArrowRight,
  ClipboardPaste,
  Coffee,
  Layers,
  MemoryStick,
  Monitor,
  ShieldCheck,
  Sparkles,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { SAMPLE_LOGS, type SampleLog } from '../data/samples';
import { useI18n, type MessageKey } from '../i18n';
import { getRuleCount } from '../lib/analyzer';

interface EmptyStateProps {
  onPickFile: () => void;
  onOpenPaste: () => void;
  onExample: (sample: SampleLog) => void;
}

const SAMPLE_ICONS: Record<string, { icon: LucideIcon; tone: string }> = {
  'java-version': { icon: Coffee, tone: 'amber' },
  'missing-dependency': { icon: Layers, tone: 'rose' },
  'out-of-memory': { icon: MemoryStick, tone: 'violet' },
  opengl: { icon: Monitor, tone: 'sky' },
};

const SAMPLE_TEXT: Record<string, { title: MessageKey; subject: MessageKey }> = {
  'java-version': { title: 'sample.java.title', subject: 'sample.java.subject' },
  'missing-dependency': { title: 'sample.missing.title', subject: 'sample.missing.subject' },
  'out-of-memory': { title: 'sample.memory.title', subject: 'sample.memory.subject' },
  opengl: { title: 'sample.opengl.title', subject: 'sample.opengl.subject' },
};

export function EmptyState({ onPickFile, onOpenPaste, onExample }: EmptyStateProps) {
  const { t, n } = useI18n();
  return (
    <div className="empty" data-testid="empty-state">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            {t('empty.eyebrow')}
          </span>
          <h1 className="hero-title" id="hero-title">
            {t('empty.titleBefore')}
            <span className="text-gradient">{t('empty.titleGradient')}</span>
            {t('empty.titleAfter')}
          </h1>
          <p className="hero-lead">
            {t('empty.leadBefore')}
            <code className="inline-code">latest.log</code>
            {t('empty.leadAfter')}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={onPickFile} data-testid="hero-pick-file">
              <Upload size={18} aria-hidden="true" />
              {t('empty.upload')}
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={onOpenPaste} data-testid="hero-paste">
              <ClipboardPaste size={18} aria-hidden="true" />
              {t('empty.pasteText')}
            </button>
          </div>
          <ul className="hero-points">
            <li className="hero-point">
              <span className="point-icon" aria-hidden="true">
                <ShieldCheck size={16} />
              </span>
              <span>
                <strong>{t('empty.pointOfflineBold')}</strong>
                {t('empty.pointOfflineRest')}
              </span>
            </li>
            <li className="hero-point">
              <span className="point-icon" aria-hidden="true">
                <Layers size={16} />
              </span>
              <span>
                <strong>{t('empty.pointPatternsBold', { count: n(getRuleCount()) })}</strong>
                {t('empty.pointPatternsRest')}
              </span>
            </li>
            <li className="hero-point">
              <span className="point-icon" aria-hidden="true">
                <Sparkles size={16} />
              </span>
              <span>
                <strong>{t('empty.pointAiBold')}</strong>
                {t('empty.pointAiRest')}
              </span>
            </li>
          </ul>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="hero-glow" />
          <div className="hero-terminal">
            <div className="terminal-head">
              <span className="terminal-dots">
                <i />
                <i />
                <i />
              </span>
              <span className="terminal-title">latest.log</span>
              <span className="terminal-chip">{t('empty.terminalLocal')}</span>
            </div>
            <div className="terminal-body">
              <div className="t-line">
                <span className="t-time">14:15:22</span>
                <span className="t-level">INFO</span>
                <span className="t-msg">Loading Minecraft 1.21.1 with Fabric Loader 0.16.5</span>
              </div>
              <div className="t-line">
                <span className="t-time">14:15:22</span>
                <span className="t-level">INFO</span>
                <span className="t-msg">Loading 48 mods:</span>
              </div>
              <div className="t-line t-dim">
                <span className="t-time">14:15:22</span>
                <span className="t-level">INFO</span>
                <span className="t-msg t-indent">- sodium 0.6.0+mc1.21.1</span>
              </div>
              <div className="t-line t-dim">
                <span className="t-time">14:15:22</span>
                <span className="t-level">INFO</span>
                <span className="t-msg t-indent">- iris 1.8.0+mc1.21.1</span>
              </div>
              <div className="t-line t-warn">
                <span className="t-time">14:15:23</span>
                <span className="t-level">WARN</span>
                <span className="t-msg">Mixin config mixins.iris.json could not be applied</span>
              </div>
              <div className="t-line t-error">
                <span className="t-time">14:15:24</span>
                <span className="t-level">ERROR</span>
                <span className="t-msg">java.lang.UnsupportedClassVersionError: class file 65.0</span>
              </div>
              <div className="t-line t-dim">
                <span className="t-time">14:15:24</span>
                <span className="t-level">INFO</span>
                <span className="t-msg">\tat net.fabricmc.loader.impl.launch.knot.Knot…</span>
              </div>
              <div className="t-line t-dim">
                <span className="t-time">14:15:24</span>
                <span className="t-level">ERROR</span>
                <span className="t-msg">Minecraft crashed before the game could start.</span>
              </div>
            </div>
          </div>

          <div className="float-card float-top">
            <span className="float-check">
              <ShieldCheck size={15} />
            </span>
            <div>
              <div className="float-title">{t('empty.floatChecked')}</div>
              <div className="float-sub">{t('empty.floatTime')}</div>
            </div>
          </div>

          <div className="float-card float-bottom">
            <span className="float-score">58</span>
            <div>
              <div className="float-kicker">{t('empty.floatCause')}</div>
              <div className="float-title">{t('empty.floatCauseTitle')}</div>
              <div className="float-sub">{t('empty.floatCauseSub')}</div>
            </div>
          </div>
        </div>
      </section>

      <button type="button" className="dropzone" onClick={onPickFile} data-testid="dropzone">
        <span className="dropzone-icon" aria-hidden="true">
          <Upload size={24} />
        </span>
        <span className="dropzone-copy">
          <span className="dropzone-title">{t('empty.dropzoneTitle')}</span>
          <span className="dropzone-text">
            {t('empty.dropzoneBefore')}
            <code className="inline-code">latest.log</code>, <code className="inline-code">crash-report.txt</code>
            {t('empty.dropzoneAfter')}
          </span>
        </span>
        <span className="dropzone-side">
          <span className="dropzone-btn">
            <Upload size={16} aria-hidden="true" />
            {t('empty.chooseFile')}
          </span>
          <span className="dropzone-hints">
            <span className="hint-chip">.log</span>
            <span className="hint-chip">.txt</span>
            <span className="hint-chip">{t('empty.upTo8mb')}</span>
          </span>
        </span>
      </button>

      <section className="examples" aria-labelledby="examples-title">
        <div className="section-head">
          <div>
            <h2 className="section-title" id="examples-title">
              {t('empty.examplesTitle')}
            </h2>
            <p className="section-sub">{t('empty.examplesSub')}</p>
          </div>
        </div>
        <div className="example-grid">
          {SAMPLE_LOGS.map((sample) => {
            const meta = SAMPLE_ICONS[sample.id] ?? { icon: Layers, tone: 'amber' };
            const Icon = meta.icon;
            const text = SAMPLE_TEXT[sample.id];
            return (
              <button
                key={sample.id}
                type="button"
                className="example-card"
                onClick={() => onExample(sample)}
                data-testid={`example-${sample.id}`}
              >
                <span className={`example-icon tone-${meta.tone}`} aria-hidden="true">
                  <Icon size={20} />
                </span>
                <span className="example-copy">
                  <span className="example-title">{text ? t(text.title) : sample.title}</span>
                  <span className="example-subject">{text ? t(text.subject) : sample.subject}</span>
                </span>
                <span className="example-go" aria-hidden="true">
                  <ArrowRight size={17} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <p className="empty-foot">
        <ShieldCheck size={15} aria-hidden="true" />
        {t('empty.foot')}
      </p>
    </div>
  );
}

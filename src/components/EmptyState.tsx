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

export function EmptyState({ onPickFile, onOpenPaste, onExample }: EmptyStateProps) {
  return (
    <div className="empty" data-testid="empty-state">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Локальная диагностика Minecraft
          </span>
          <h1 className="hero-title" id="hero-title">
            Найдите причину <span className="text-gradient">краша</span> за несколько секунд
          </h1>
          <p className="hero-lead">
            Загрузите <code className="inline-code">latest.log</code> или краш-репорт — LogCraft найдёт ключевые ошибки,
            объяснит их простыми словами и подскажет, что делать дальше. Без интернета и регистрации.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={onPickFile} data-testid="hero-pick-file">
              <Upload size={18} aria-hidden="true" />
              Загрузить лог
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={onOpenPaste} data-testid="hero-paste">
              <ClipboardPaste size={18} aria-hidden="true" />
              Вставить текст
            </button>
          </div>
          <ul className="hero-points">
            <li className="hero-point">
              <span className="point-icon" aria-hidden="true">
                <ShieldCheck size={16} />
              </span>
              <span>
                <strong>100% офлайн</strong> — анализ идёт в приложении
              </span>
            </li>
            <li className="hero-point">
              <span className="point-icon" aria-hidden="true">
                <Layers size={16} />
              </span>
              <span>
                <strong>{getRuleCount()} шаблонов</strong> типичных ошибок и крашей
              </span>
            </li>
            <li className="hero-point">
              <span className="point-icon" aria-hidden="true">
                <Sparkles size={16} />
              </span>
              <span>
                <strong>ИИ-разбор</strong> по кнопке, если нужен второй взгляд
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
              <span className="terminal-chip">локально</span>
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
              <div className="float-title">Файл проверен</div>
              <div className="float-sub">за 0,2 секунды · офлайн</div>
            </div>
          </div>

          <div className="float-card float-bottom">
            <span className="float-score">58</span>
            <div>
              <div className="float-kicker">Причина найдена</div>
              <div className="float-title">Неподходящая версия Java</div>
              <div className="float-sub">Нужна Java 21 вместо Java 17</div>
            </div>
          </div>
        </div>
      </section>

      <button type="button" className="dropzone" onClick={onPickFile} data-testid="dropzone">
        <span className="dropzone-icon" aria-hidden="true">
          <Upload size={24} />
        </span>
        <span className="dropzone-copy">
          <span className="dropzone-title">Перетащите лог сюда или выберите файл</span>
          <span className="dropzone-text">
            Подойдут <code className="inline-code">latest.log</code>, <code className="inline-code">crash-report.txt</code>{' '}
            и другие текстовые логи
          </span>
        </span>
        <span className="dropzone-side">
          <span className="dropzone-btn">
            <Upload size={16} aria-hidden="true" />
            Выбрать файл
          </span>
          <span className="dropzone-hints">
            <span className="hint-chip">.log</span>
            <span className="hint-chip">.txt</span>
            <span className="hint-chip">до 8 МБ</span>
          </span>
        </span>
      </button>

      <section className="examples" aria-labelledby="examples-title">
        <div className="section-head">
          <div>
            <h2 className="section-title" id="examples-title">
              Нет лога под рукой?
            </h2>
            <p className="section-sub">Посмотрите, как LogCraft разбирает четыре типичные ситуации.</p>
          </div>
        </div>
        <div className="example-grid">
          {SAMPLE_LOGS.map((sample) => {
            const meta = SAMPLE_ICONS[sample.id] ?? { icon: Layers, tone: 'amber' };
            const Icon = meta.icon;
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
                  <span className="example-title">{sample.title}</span>
                  <span className="example-subject">{sample.subject}</span>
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
        Все примеры и ваши логи обрабатываются прямо в приложении — файлы никуда не загружаются.
      </p>
    </div>
  );
}

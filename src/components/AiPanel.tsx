import { useMemo, type ComponentProps } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CheckCheck,
  CircleAlert,
  CircleCheck,
  Copy,
  Info,
  KeyRound,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  WandSparkles,
} from 'lucide-react';
import { getProvider } from '../data/providers';
import { formatContextChars, getConnection, isAiConfigured } from '../lib/settings';
import { formatDuration, formatNumber } from '../lib/format';
import { buildAiMessages } from '../lib/prompt';
import type { AiState, LogAnalysis, Settings } from '../types';
import type { ToastKind } from './Toasts';

interface AiPanelProps {
  analysis: LogAnalysis;
  ai: AiState;
  settings: Settings;
  onRun: () => void;
  onStop: () => void;
  onOpenSettings: () => void;
  onNotify: (kind: ToastKind, message: string) => void;
}

const markdownComponents = {
  a({ node, ...props }: ComponentProps<'a'> & { node?: unknown }) {
    void node;
    return <a {...props} target="_blank" rel="noopener noreferrer" />;
  },
  table({ node, ...props }: ComponentProps<'table'> & { node?: unknown }) {
    void node;
    return (
      <div className="md-table-wrap">
        <table {...props} />
      </div>
    );
  },
};

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // переходим к запасному способу
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function AiMarkdown({ content }: { content: string }) {
  return (
    <div className="markdown" data-testid="ai-content">
      <Markdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </Markdown>
    </div>
  );
}

export function AiPanel({ analysis, ai, settings, onRun, onStop, onOpenSettings, onNotify }: AiPanelProps) {
  const built = useMemo(
    () => buildAiMessages(analysis, settings.aiContextChars),
    [analysis, settings.aiContextChars],
  );
  const configured = isAiConfigured(settings);
  const connection = getConnection(settings, settings.provider);
  const preset = getProvider(settings.provider);

  const handleCopy = async () => {
    const ok = await copyToClipboard(ai.content);
    if (ok) onNotify('success', 'ИИ-разбор скопирован в буфер обмена.');
    else onNotify('error', 'Не удалось скопировать текст. Выделите его вручную.');
  };

  if (ai.status === 'idle') {
    return (
      <section className="ai-intro card" aria-labelledby="ai-intro-title" data-testid="ai-intro">
        <div className="ai-intro-copy">
          <span className="eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            ИИ-разбор
          </span>
          <h2 className="ai-intro-title" id="ai-intro-title">
            Второе мнение от языковой модели
          </h2>
          <p className="ai-intro-text">
            Локальный движок уже разобрал лог по шаблонам. ИИ посмотрит на контекст целиком, проверит его выводы, найдёт
            первопричину и составит понятный план исправления.
          </p>
          <ul className="ai-feature-list">
            <li className="ai-feature">
              <span className="ai-feature-icon" aria-hidden="true">
                <WandSparkles size={17} />
              </span>
              <span>
                <strong>Проверит локальный разбор.</strong> Если движок ошибся или что-то упустил, модель скажет об этом
                прямо.
              </span>
            </li>
            <li className="ai-feature">
              <span className="ai-feature-icon" aria-hidden="true">
                <Sparkles size={17} />
              </span>
              <span>
                <strong>Объяснит простыми словами.</strong> Что именно сломалось, какие строки лога это подтверждают и
                почему.
              </span>
            </li>
            <li className="ai-feature">
              <span className="ai-feature-icon" aria-hidden="true">
                <CircleCheck size={17} />
              </span>
              <span>
                <strong>Даст пошаговый план.</strong> От самых безопасных действий к запасным вариантам — с указанием,
                какого результата ждать.
              </span>
            </li>
          </ul>
          <div className="ai-send-note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              <strong>Что уйдёт в запрос:</strong> локальный разбор, статистика и{' '}
              {built.excerpt.truncated
                ? `начало и конец лога (${formatNumber(built.excerpt.includedChars)} символов из ${formatNumber(built.excerpt.originalChars)}; середина не отправляется)`
                : `лог целиком (${formatNumber(built.excerpt.includedChars)} символов)`}
              . Запрос отправляется только после нажатия кнопки.
            </p>
          </div>
        </div>

        <div className="ai-launch-card">
          <div className="ai-launch-glow" aria-hidden="true" />
          <div className="ai-launch-label">Выбранное подключение</div>
          <div className="ai-provider">
            <span className="provider-mark provider-mark-lg" aria-hidden="true">
              {preset.mark}
            </span>
            <div>
              <div className="ai-launch-name">{preset.name}</div>
              <div className="ai-launch-tag">{preset.tagline}</div>
            </div>
          </div>

          <dl className="ai-launch-rows">
            <div className="ai-row">
              <dt>Модель</dt>
              <dd className="mono">{connection.model || 'не выбрана'}</dd>
            </div>
            <div className="ai-row">
              <dt>Лимит лога</dt>
              <dd>{formatContextChars(settings.aiContextChars)} символов</dd>
            </div>
            <div className="ai-row">
              <dt>Передаётся</dt>
              <dd>
                {formatNumber(built.excerpt.includedChars)} симв. · {built.excerpt.truncated ? 'начало и конец' : 'весь лог'}
              </dd>
            </div>
            <div className="ai-row">
              <dt>Окружение</dt>
              <dd>
                {[analysis.environment.minecraftVersion ? `Minecraft ${analysis.environment.minecraftVersion}` : null, analysis.environment.loader]
                  .filter(Boolean)
                  .join(' · ') || 'не определено'}
              </dd>
            </div>
          </dl>

          {configured ? (
            <button type="button" className="btn btn-ai btn-lg btn-block" onClick={onRun} data-testid="ai-run-intro">
              <Sparkles size={18} aria-hidden="true" />
              Запустить ИИ-разбор
            </button>
          ) : (
            <div className="ai-not-configured">
              <p>
                <CircleAlert size={16} aria-hidden="true" />
                ИИ пока не настроен: добавьте API-ключ и проверьте модель.
              </p>
              <button type="button" className="btn btn-secondary btn-block" onClick={onOpenSettings} data-testid="ai-configure">
                <KeyRound size={17} aria-hidden="true" />
                Настроить ИИ
              </button>
            </div>
          )}

          <p className="ai-launch-foot">
            {configured
              ? 'Запрос уходит напрямую выбранному провайдеру. API-ключ хранится только на этом компьютере.'
              : 'После сохранения ключа ИИ-разбор запустится автоматически.'}
          </p>
        </div>
      </section>
    );
  }

  const isStreaming = ai.status === 'streaming';
  const providerInfo = getProvider(ai.provider ?? settings.provider);
  const duration =
    ai.startedAt && ai.finishedAt ? formatDuration(Math.max(0, ai.finishedAt - ai.startedAt)) : null;
  const hasContent = ai.content.trim().length > 0;

  return (
    <section className={`ai-result card ai-status-${ai.status}`} aria-labelledby="ai-result-title" data-testid="ai-result">
      <header className="ai-result-head">
        <div className="ai-result-id">
          <span className="provider-mark" aria-hidden="true">
            {providerInfo.mark}
          </span>
          <div className="ai-result-titles">
            <h2 className="ai-result-title" id="ai-result-title">
              ИИ-разбор лога
            </h2>
            <p className="ai-result-sub">
              {providerInfo.name}
              {ai.model ? (
                <>
                  {' · '}
                  <span className="mono">{ai.model}</span>
                </>
              ) : null}
              {duration ? ` · ${duration}` : null}
            </p>
          </div>
        </div>
        <div className="ai-result-actions">
          <span className={`ai-status-pill is-${ai.status}`} data-testid="ai-status">
            {isStreaming ? (
              <>
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
                Генерирует…
              </>
            ) : ai.status === 'done' ? (
              <>
                <CheckCheck size={14} aria-hidden="true" />
                Готово
              </>
            ) : ai.status === 'stopped' ? (
              <>
                <Square size={13} aria-hidden="true" />
                Остановлено
              </>
            ) : (
              <>
                <CircleAlert size={14} aria-hidden="true" />
                Ошибка
              </>
            )}
          </span>
          {hasContent ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy} data-testid="ai-copy">
              <Copy size={15} aria-hidden="true" />
              Копировать
            </button>
          ) : null}
          {isStreaming ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onStop} data-testid="ai-stop">
              <Square size={13} aria-hidden="true" />
              Остановить
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRun} data-testid="ai-rerun">
              <RotateCcw size={15} aria-hidden="true" />
              Повторить
            </button>
          )}
        </div>
      </header>

      <div className="ai-body">
        {isStreaming && !hasContent ? (
          <div className="ai-thinking" role="status" data-testid="ai-thinking">
            <span className="thinking-orbit" aria-hidden="true">
              <Sparkles size={22} />
            </span>
            <div>
              <div className="ai-thinking-title">Модель читает лог и готовит разбор…</div>
              <div className="ai-thinking-sub">
                Обычно это занимает от нескольких секунд до полуминуты. Ответ появится здесь по мере генерации.
              </div>
            </div>
            <span className="thinking-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : null}

        {ai.status === 'error' ? (
          <div className="ai-error" role="alert" data-testid="ai-error">
            <span className="ai-error-icon" aria-hidden="true">
              <CircleAlert size={20} />
            </span>
            <div>
              <div className="ai-error-title">Не удалось получить ИИ-разбор</div>
              <p className="ai-error-text">{ai.error || 'Произошла неизвестная ошибка при обращении к провайдеру.'}</p>
              <div className="ai-error-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={onRun}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Попробовать снова
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
                  <KeyRound size={15} aria-hidden="true" />
                  Проверить настройки
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {ai.status === 'stopped' ? (
          <div className="ai-stopped-note" role="status">
            <Square size={14} aria-hidden="true" />
            {hasContent
              ? 'Генерация остановлена. Ниже — то, что модель успела написать.'
              : 'Генерация остановлена до появления текста.'}
          </div>
        ) : null}

        {ai.status === 'streaming' && hasContent ? (
          <div className="ai-streaming-note" role="status">
            <LoaderCircle size={14} className="spin" aria-hidden="true" />
            Ответ печатается… Текст ниже уже можно читать.
          </div>
        ) : null}

        {hasContent ? (
          <div className={isStreaming ? 'ai-stream-wrap is-streaming' : 'ai-stream-wrap'}>
            <AiMarkdown content={ai.content} />
            {isStreaming ? <span className="stream-caret" aria-hidden="true" /> : null}
          </div>
        ) : null}
      </div>

      {hasContent ? (
        <footer className="ai-foot-note">
          <Info size={15} aria-hidden="true" />
          Ответ сгенерирован языковой моделью и может содержать неточности. Перед удалением файлов или мира сделайте
          резервную копию.
        </footer>
      ) : null}
    </section>
  );
}

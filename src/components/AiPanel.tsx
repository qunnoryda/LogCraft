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
import { getProvider, localizeProvider } from '../data/providers';
import { useI18n } from '../i18n';
import { formatContextChars, getConnection, isAiConfigured } from '../lib/settings';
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
  const { t, lang, n, duration: formatDur } = useI18n();
  const built = useMemo(
    () => buildAiMessages(analysis, settings.aiContextChars, lang),
    [analysis, settings.aiContextChars, lang],
  );
  const configured = isAiConfigured(settings);
  const connection = getConnection(settings, settings.provider);
  const preset = localizeProvider(getProvider(settings.provider), lang);

  const handleCopy = async () => {
    const ok = await copyToClipboard(ai.content);
    if (ok) onNotify('success', t('aiPanel.copied'));
    else onNotify('error', t('aiPanel.copyFailed'));
  };

  if (ai.status === 'idle') {
    return (
      <section className="ai-intro card" aria-labelledby="ai-intro-title" data-testid="ai-intro">
        <div className="ai-intro-copy">
          <span className="eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            {t('app.tabAi')}
          </span>
          <h2 className="ai-intro-title" id="ai-intro-title">
            {t('aiPanel.introTitle')}
          </h2>
          <p className="ai-intro-text">{t('aiPanel.introText')}</p>
          <ul className="ai-feature-list">
            <li className="ai-feature">
              <span className="ai-feature-icon" aria-hidden="true">
                <WandSparkles size={17} />
              </span>
              <span>
                <strong>{t('aiPanel.feature1Bold')}</strong>
                {t('aiPanel.feature1Rest')}
              </span>
            </li>
            <li className="ai-feature">
              <span className="ai-feature-icon" aria-hidden="true">
                <Sparkles size={17} />
              </span>
              <span>
                <strong>{t('aiPanel.feature2Bold')}</strong>
                {t('aiPanel.feature2Rest')}
              </span>
            </li>
            <li className="ai-feature">
              <span className="ai-feature-icon" aria-hidden="true">
                <CircleCheck size={17} />
              </span>
              <span>
                <strong>{t('aiPanel.feature3Bold')}</strong>
                {t('aiPanel.feature3Rest')}
              </span>
            </li>
          </ul>
          <div className="ai-send-note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              <strong>{t('aiPanel.sendNoteBold')}</strong>
              {t('aiPanel.sendNoteBefore')}
              {built.excerpt.truncated
                ? t('aiPanel.sentTruncated', {
                    included: n(built.excerpt.includedChars),
                    original: n(built.excerpt.originalChars),
                  })
                : t('aiPanel.sentFull', { included: n(built.excerpt.includedChars) })}
              {t('aiPanel.sendNoteAfter')}
            </p>
          </div>
        </div>

        <div className="ai-launch-card">
          <div className="ai-launch-glow" aria-hidden="true" />
          <div className="ai-launch-label">{t('aiPanel.launchLabel')}</div>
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
              <dt>{t('aiPanel.model')}</dt>
              <dd className="mono">{connection.model || t('aiPanel.notSelected')}</dd>
            </div>
            <div className="ai-row">
              <dt>{t('aiPanel.logLimit')}</dt>
              <dd>
                {formatContextChars(settings.aiContextChars, lang)} {t('aiPanel.chars')}
              </dd>
            </div>
            <div className="ai-row">
              <dt>{t('aiPanel.sending')}</dt>
              <dd>
                {n(built.excerpt.includedChars)} {t('aiPanel.charsAbbr')} ·{' '}
                {built.excerpt.truncated ? t('aiPanel.headTail') : t('aiPanel.wholeLog')}
              </dd>
            </div>
            <div className="ai-row">
              <dt>{t('aiPanel.environment')}</dt>
              <dd>
                {[
                  analysis.environment.minecraftVersion
                    ? `Minecraft ${analysis.environment.minecraftVersion}`
                    : null,
                  analysis.environment.loader,
                ]
                  .filter(Boolean)
                  .join(' · ') || t('aiPanel.envUndefined')}
              </dd>
            </div>
          </dl>

          {configured ? (
            <button type="button" className="btn btn-ai btn-lg btn-block" onClick={onRun} data-testid="ai-run-intro">
              <Sparkles size={18} aria-hidden="true" />
              {t('aiPanel.run')}
            </button>
          ) : (
            <div className="ai-not-configured">
              <p>
                <CircleAlert size={16} aria-hidden="true" />
                {t('aiPanel.notConfigured')}
              </p>
              <button type="button" className="btn btn-secondary btn-block" onClick={onOpenSettings} data-testid="ai-configure">
                <KeyRound size={17} aria-hidden="true" />
                {t('aiPanel.configure')}
              </button>
            </div>
          )}

          <p className="ai-launch-foot">
            {configured ? t('aiPanel.footConfigured') : t('aiPanel.footNotConfigured')}
          </p>
        </div>
      </section>
    );
  }

  const isStreaming = ai.status === 'streaming';
  const providerInfo = localizeProvider(getProvider(ai.provider ?? settings.provider), lang);
  const elapsed = ai.startedAt && ai.finishedAt ? formatDur(Math.max(0, ai.finishedAt - ai.startedAt)) : null;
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
              {t('aiPanel.resultTitle')}
            </h2>
            <p className="ai-result-sub">
              {providerInfo.name}
              {ai.model ? (
                <>
                  {' · '}
                  <span className="mono">{ai.model}</span>
                </>
              ) : null}
              {elapsed ? ` · ${elapsed}` : null}
            </p>
          </div>
        </div>
        <div className="ai-result-actions">
          <span className={`ai-status-pill is-${ai.status}`} data-testid="ai-status">
            {isStreaming ? (
              <>
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
                {t('aiPanel.statusGenerating')}
              </>
            ) : ai.status === 'done' ? (
              <>
                <CheckCheck size={14} aria-hidden="true" />
                {t('aiPanel.statusDone')}
              </>
            ) : ai.status === 'stopped' ? (
              <>
                <Square size={13} aria-hidden="true" />
                {t('aiPanel.statusStopped')}
              </>
            ) : (
              <>
                <CircleAlert size={14} aria-hidden="true" />
                {t('aiPanel.statusError')}
              </>
            )}
          </span>
          {hasContent ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy} data-testid="ai-copy">
              <Copy size={15} aria-hidden="true" />
              {t('common.copy')}
            </button>
          ) : null}
          {isStreaming ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onStop} data-testid="ai-stop">
              <Square size={13} aria-hidden="true" />
              {t('aiPanel.stop')}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRun} data-testid="ai-rerun">
              <RotateCcw size={15} aria-hidden="true" />
              {t('aiPanel.retry')}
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
              <div className="ai-thinking-title">{t('aiPanel.thinkingTitle')}</div>
              <div className="ai-thinking-sub">{t('aiPanel.thinkingSub')}</div>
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
              <div className="ai-error-title">{t('aiPanel.errorTitle')}</div>
              <p className="ai-error-text">{ai.error || t('aiPanel.errorUnknown')}</p>
              <div className="ai-error-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={onRun}>
                  <RotateCcw size={15} aria-hidden="true" />
                  {t('aiPanel.tryAgain')}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
                  <KeyRound size={15} aria-hidden="true" />
                  {t('aiPanel.checkSettings')}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {ai.status === 'stopped' ? (
          <div className="ai-stopped-note" role="status">
            <Square size={14} aria-hidden="true" />
            {hasContent ? t('aiPanel.stoppedWithContent') : t('aiPanel.stoppedEmpty')}
          </div>
        ) : null}

        {ai.status === 'streaming' && hasContent ? (
          <div className="ai-streaming-note" role="status">
            <LoaderCircle size={14} className="spin" aria-hidden="true" />
            {t('aiPanel.streamingNote')}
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
          {t('aiPanel.disclaimer')}
        </footer>
      ) : null}
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import {
  Activity,
  CircleAlert,
  CircleCheck,
  Clock,
  FileCode2,
  FileText,
  HardDrive,
  ListChecks,
  LoaderCircle,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { AiPanel } from './components/AiPanel';
import { CleanPanel } from './components/CleanPanel';
import { EmptyState } from './components/EmptyState';
import { IssueDetail } from './components/IssueDetail';
import { IssueList } from './components/IssueList';
import { Overview } from './components/Overview';
import { PasteModal } from './components/PasteModal';
import { RawLogModal } from './components/RawLogModal';
import { SettingsPage } from './components/SettingsPage';
import { Sidebar } from './components/Sidebar';
import { Toasts, type ToastItem, type ToastKind } from './components/Toasts';
import type { SampleLog } from './data/samples';
import { HTML_LANG, I18nProvider, createI18n } from './i18n';
import { streamChat } from './lib/aiClient';
import { analyzeLog } from './lib/analyzer';
import { shortenFileName } from './lib/format';
import { buildAiMessages } from './lib/prompt';
import {
  getConnection,
  isAiConfigured,
  isProviderConfigured,
  loadSettings,
  resolveTheme,
  saveSettingsToStorage,
} from './lib/settings';
import type { AiState, Language, LogAnalysis, PageId, Settings, ThemeId } from './types';

const MAX_LOG_BYTES = 8 * 1024 * 1024;
const EMPTY_AI: AiState = { status: 'idle', content: '' };

type ModalState = { type: 'paste' } | { type: 'raw'; line: number | null; nonce: number } | null;
type AnalysisTab = 'local' | 'ai';

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function hasDraggedFiles(event: { dataTransfer: DataTransfer | null }): boolean {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [systemDark, setSystemDark] = useState<boolean>(getSystemDark);
  const [page, setPage] = useState<PageId>('analysis');
  const [analysis, setAnalysis] = useState<LogAnalysis | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [tab, setTab] = useState<AnalysisTab>('local');
  const [ai, setAi] = useState<AiState>(EMPTY_AI);
  const [modal, setModal] = useState<ModalState>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingAi, setPendingAi] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiRunIdRef = useRef(0);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const dragDepthRef = useRef(0);

  const lang = settings.language;
  const i18n = useMemo(() => createI18n(lang), [lang]);
  const { t, n, plural, bytes, dateTime } = i18n;

  /* ---------------- Уведомления ---------------- */

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (kind: ToastKind, message: string) => {
      const id = toastIdRef.current + 1;
      toastIdRef.current = id;
      setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
      const timer = window.setTimeout(
        () => {
          toastTimersRef.current.delete(id);
          setToasts((prev) => prev.filter((toast) => toast.id !== id));
        },
        kind === 'error' ? 7500 : 4800,
      );
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  /* ---------------- Тема ---------------- */

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  const effectiveTheme = resolveTheme(settings.theme, systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', effectiveTheme === 'light' ? '#f1f3ed' : effectiveTheme === 'midnight' ? '#060819' : '#070c0b');
    }
  }, [effectiveTheme]);

  useEffect(() => {
    document.documentElement.lang = HTML_LANG[lang] ?? lang;
  }, [lang]);

  useEffect(() => {
    document.title =
      page === 'settings'
        ? t('app.titleSettings')
        : analysis
          ? `${analysis.fileName} — LogCraft`
          : t('app.titleEmpty');
  }, [page, analysis, lang, t]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [page, analysis?.id]);

  /* ---------------- Пересборка анализа при смене языка ---------------- */

  const prevLangRef = useRef(lang);
  useEffect(() => {
    if (prevLangRef.current === lang) return;
    prevLangRef.current = lang;
    setAnalysis((prev) =>
      prev ? analyzeLog(prev.logText, prev.fileName, prev.fileSize, prev.analyzedAt, lang) : prev,
    );
  }, [lang]);

  /* ---------------- Очистка при закрытии ---------------- */

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      aiRunIdRef.current += 1;
      aiAbortRef.current?.abort();
    };
  }, []);

  /* ---------------- Drag & drop ---------------- */

  useEffect(() => {
    const handleWindowDragOver = (event: DragEvent) => {
      if (hasDraggedFiles(event)) event.preventDefault();
    };
    const handleWindowDrop = (event: DragEvent) => {
      if (hasDraggedFiles(event)) event.preventDefault();
    };
    const handleWindowDragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) {
        dragDepthRef.current = 0;
        setDragActive(false);
      }
    };
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', handleWindowDrop);
    window.addEventListener('dragleave', handleWindowDragLeave);
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', handleWindowDrop);
      window.removeEventListener('dragleave', handleWindowDragLeave);
    };
  }, []);

  useEffect(() => {
    dragDepthRef.current = 0;
    setDragActive(false);
  }, [page]);

  /* ---------------- Загрузка и анализ логов ---------------- */

  const resetAi = useCallback(() => {
    aiRunIdRef.current += 1;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAi(EMPTY_AI);
  }, []);

  const loadLog = useCallback(
    (rawText: string, fileName: string, fileSize?: number): boolean => {
      const text = rawText.replace(/^\uFEFF/, '');
      if (!text.trim()) {
        notify('error', t('app.toastEmptyLog'));
        return false;
      }
      const size = fileSize ?? new Blob([text]).size;
      if (size > MAX_LOG_BYTES) {
        notify('error', t('app.toastTooBig'));
        return false;
      }

      let result: LogAnalysis;
      try {
        result = analyzeLog(text, fileName, size, Date.now(), lang);
      } catch {
        notify('error', t('app.toastAnalyzeFailed'));
        return false;
      }

      resetAi();
      setAnalysis(result);
      setSelectedIssueId(result.issues[0]?.id ?? null);
      setTab('local');
      setPage('analysis');
      setPendingAi(false);
      setModal(null);
      if (result.issues.length === 0) {
        notify('success', t('app.toastClean'));
      } else {
        notify(
          'info',
          t('app.toastFound', { count: plural(result.issues.length, 'noun.problemFound') }),
        );
      }
      return true;
    },
    [lang, notify, plural, resetAi, t],
  );

  const handleFile = useCallback(
    async (file: File) => {
      const textLike = /\.(log|txt)$/i.test(file.name) || file.type === 'text/plain';
      if (!textLike) {
        notify('error', t('app.toastUnsupportedFile'));
        return;
      }
      if (file.size > MAX_LOG_BYTES) {
        notify('error', t('app.toastTooBig'));
        return;
      }
      const showBusy = file.size > 256 * 1024;
      if (showBusy) setFileBusy(true);
      try {
        const text = await file.text();
        loadLog(text, file.name, file.size);
      } catch {
        notify('error', t('app.toastReadFailed'));
      } finally {
        if (showBusy) setFileBusy(false);
      }
    },
    [loadLog, notify, t],
  );

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void handleFile(file);
  };

  const handleExample = (sample: SampleLog) => {
    loadLog(sample.log, sample.fileName);
  };

  const handlePasteAnalyze = (text: string, fileName: string): boolean => loadLog(text, fileName);

  /* ---------------- ИИ ---------------- */

  const runAi = useCallback(
    async (targetAnalysis: LogAnalysis, currentSettings: Settings) => {
      const provider = currentSettings.provider;
      const connection = getConnection(currentSettings, provider);
      if (!isProviderConfigured(provider, connection)) {
        setPendingAi(true);
        setPage('settings');
        setTab('local');
        notify('info', t('app.toastAiNeedKey'));
        return;
      }

      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;
      const runId = aiRunIdRef.current + 1;
      aiRunIdRef.current = runId;

      const built = buildAiMessages(targetAnalysis, currentSettings.aiContextChars, currentSettings.language);
      setTab('ai');
      setPage('analysis');
      setAi({
        status: 'streaming',
        content: '',
        model: connection.model.trim(),
        provider,
        startedAt: Date.now(),
      });

      try {
        await streamChat(
          {
            baseUrl: connection.baseUrl,
            apiKey: connection.apiKey,
            model: connection.model,
            messages: built.messages,
            lang: currentSettings.language,
          },
          {
            signal: controller.signal,
            onDelta: (text) => {
              if (aiRunIdRef.current !== runId) return;
              setAi((prev) => (prev.status === 'streaming' ? { ...prev, content: prev.content + text } : prev));
            },
          },
        );
        if (aiRunIdRef.current !== runId) return;
        setAi((prev) => {
          if (prev.status !== 'streaming') return prev;
          if (!prev.content.trim()) {
            return {
              ...prev,
              status: 'error',
              error: translateMessage(currentSettings.language, 'app.aiEmptyAnswer'),
              finishedAt: Date.now(),
            };
          }
          return { ...prev, status: 'done', finishedAt: Date.now() };
        });
      } catch (error) {
        if (aiRunIdRef.current !== runId) return;
        const errorName = (error as { name?: string } | null)?.name;
        if (controller.signal.aborted || errorName === 'AbortError') {
          setAi((prev) =>
            prev.status === 'streaming' ? { ...prev, status: 'stopped', finishedAt: Date.now() } : prev,
          );
          return;
        }
        const message =
          error instanceof Error && error.message
            ? error.message
            : translateMessage(currentSettings.language, 'app.aiGenericError');
        setAi((prev) => ({ ...prev, status: 'error', error: message, finishedAt: Date.now() }));
      } finally {
        if (aiRunIdRef.current === runId && aiAbortRef.current === controller) {
          aiAbortRef.current = null;
        }
      }
    },
    [notify, t],
  );

  const stopAi = useCallback(() => {
    aiRunIdRef.current += 1;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAi((prev) =>
      prev.status === 'streaming' ? { ...prev, status: 'stopped', finishedAt: Date.now() } : prev,
    );
  }, []);

  const handleImprove = () => {
    if (!analysis) return;
    if (ai.status === 'streaming') {
      setPage('analysis');
      setTab('ai');
      return;
    }
    if (!isAiConfigured(settings)) {
      setPendingAi(true);
      setPage('settings');
      notify('info', t('app.toastAiNeedKey'));
      return;
    }
    void runAi(analysis, settings);
  };

  const handleOpenAiSettings = () => {
    setPendingAi(Boolean(analysis));
    setPage('settings');
    if (analysis) {
      notify('info', t('app.toastAiConfigure'));
    }
  };

  /* ---------------- Навигация и настройки ---------------- */

  const handleNavigate = (next: PageId) => {
    if (next === page) return;
    setPendingAi(false);
    setPage(next);
  };

  const handleThemeChange = (theme: ThemeId) => {
    setSettings((prev) => {
      if (prev.theme === theme) return prev;
      const next = { ...prev, theme };
      saveSettingsToStorage(next);
      return next;
    });
  };

  const handleLanguageChange = (language: Language) => {
    setSettings((prev) => {
      if (prev.language === language) return prev;
      const next = { ...prev, language };
      saveSettingsToStorage(next);
      return next;
    });
  };

  const handleSaveSettings = (next: Settings) => {
    const shouldRunAi = pendingAi && Boolean(analysis) && isAiConfigured(next);
    const nextI18n = createI18n(next.language);
    setSettings(next);
    saveSettingsToStorage(next);
    setPendingAi(false);
    if (shouldRunAi && analysis) {
      notify('success', nextI18n.t('app.toastSettingsSavedRun'));
      void runAi(analysis, next);
    } else {
      notify('success', nextI18n.t('app.toastSettingsSaved'));
    }
  };

  /* ---------------- Производные значения ---------------- */

  const selectedIssue = analysis?.issues.find((issue) => issue.id === selectedIssueId) ?? analysis?.issues[0] ?? null;

  const improveLabel =
    ai.status === 'streaming'
      ? t('app.improveStreaming')
      : ai.status === 'done'
        ? t('app.improveDone')
        : ai.status === 'error'
          ? t('app.improveError')
          : ai.status === 'stopped'
            ? t('app.improveStopped')
            : t('app.improveIdle');

  const aiTabBadge = (() => {
    if (!analysis) return null;
    if (ai.status === 'streaming') {
      return (
        <span className="tab-badge is-streaming" aria-label={t('app.aiBadgeStreaming')}>
          <LoaderCircle size={12} className="spin" aria-hidden="true" />
        </span>
      );
    }
    if (ai.status === 'done') {
      return (
        <span className="tab-badge is-done" aria-label={t('app.aiBadgeDone')}>
          <CircleCheck size={12} aria-hidden="true" />
        </span>
      );
    }
    if (ai.status === 'error') {
      return (
        <span className="tab-badge is-error" aria-label={t('app.aiBadgeError')}>
          <CircleAlert size={12} aria-hidden="true" />
        </span>
      );
    }
    if (ai.status === 'stopped') {
      return (
        <span className="tab-badge is-stopped" aria-label={t('app.aiBadgeStopped')}>
          <Square size={10} aria-hidden="true" />
        </span>
      );
    }
    return null;
  })();

  /* ---------------- Drag-события основной области ---------------- */

  const handleDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (page !== 'analysis' || !hasDraggedFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (page !== 'analysis' || !hasDraggedFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (page !== 'analysis' || !hasDraggedFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (page !== 'analysis' || !hasDraggedFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const openRaw = (line: number | null) => setModal({ type: 'raw', line, nonce: Date.now() });

  return (
    <I18nProvider lang={lang}>
      <div className="app-shell">
        <a className="skip-link" href="#main-content">
          {t('app.skipLink')}
        </a>

        <Sidebar
          page={page}
          onNavigate={handleNavigate}
          issueCount={analysis ? analysis.issues.length : null}
          aiConfigured={isAiConfigured(settings)}
        />

        <div
          className={`main-wrap page-${page}`}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <main className="main" id="main-content" tabIndex={-1}>
            {page === 'settings' ? (
              <SettingsPage
                settings={settings}
                systemDark={systemDark}
                pendingAi={pendingAi}
                onSave={handleSaveSettings}
                onThemeChange={handleThemeChange}
                onLanguageChange={handleLanguageChange}
                onNotify={notify}
              />
            ) : analysis ? (
              <div className="analysis-page" data-testid="analysis-page">
                <header className="analysis-head">
                  <div className="analysis-head-main">
                    <span className="eyebrow">
                      <Activity size={14} aria-hidden="true" />
                      {t('app.analysisResult')}
                    </span>
                    <h1 className="analysis-title" title={analysis.fileName}>
                      {shortenFileName(analysis.fileName, 64)}
                    </h1>
                    <div className="file-meta">
                      <span className="meta-item">
                        <HardDrive size={14} aria-hidden="true" />
                        {bytes(analysis.fileSize)}
                      </span>
                      <span className="meta-item">
                        <FileText size={14} aria-hidden="true" />
                        {plural(analysis.stats.totalLines, 'noun.line')}
                      </span>
                      <span className="meta-item">
                        <Clock size={14} aria-hidden="true" />
                        {dateTime(analysis.analyzedAt)}
                      </span>
                    </div>
                  </div>
                  <div className="analysis-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openRaw(null)}
                      data-testid="open-raw-log"
                    >
                      <FileCode2 size={17} aria-hidden="true" />
                      {t('app.rawLog')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={openFilePicker}
                      data-testid="pick-another"
                    >
                      <Upload size={16} aria-hidden="true" />
                      {t('app.anotherLog')}
                    </button>
                  </div>
                </header>

                <Overview
                  analysis={analysis}
                  onImprove={handleImprove}
                  improveLabel={improveLabel}
                  aiStreaming={ai.status === 'streaming'}
                />

                <div className="tabs-row">
                  <div className="tabs" role="tablist" aria-label={t('app.tabsAria')}>
                    <button
                      type="button"
                      role="tab"
                      id="tab-local"
                      aria-selected={tab === 'local'}
                      aria-controls="panel-local"
                      className={`tab${tab === 'local' ? ' is-active' : ''}`}
                      onClick={() => setTab('local')}
                      data-testid="tab-local"
                    >
                      <ListChecks size={17} aria-hidden="true" />
                      {t('app.tabLocal')}
                      <span className="tab-count">{n(analysis.issues.length)}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      id="tab-ai"
                      aria-selected={tab === 'ai'}
                      aria-controls="panel-ai"
                      className={`tab${tab === 'ai' ? ' is-active' : ''}`}
                      onClick={() => setTab('ai')}
                      data-testid="tab-ai"
                    >
                      <Sparkles size={17} aria-hidden="true" />
                      {t('app.tabAi')}
                      {aiTabBadge}
                    </button>
                  </div>
                </div>

                {tab === 'local' ? (
                  <div className="local-panel" id="panel-local" role="tabpanel" aria-labelledby="tab-local">
                    {analysis.issues.length > 0 && selectedIssue ? (
                      <div className="issues-layout">
                        <IssueList
                          issues={analysis.issues}
                          selectedId={selectedIssue.id}
                          onSelect={setSelectedIssueId}
                        />
                        <IssueDetail
                          key={`${analysis.id}-${selectedIssue.id}`}
                          issue={selectedIssue}
                          onOpenRaw={(line) => openRaw(line)}
                        />
                      </div>
                    ) : (
                      <CleanPanel
                        analysis={analysis}
                        onImprove={handleImprove}
                        onOpenRaw={() => openRaw(null)}
                      />
                    )}
                  </div>
                ) : (
                  <div className="ai-panel" id="panel-ai" role="tabpanel" aria-labelledby="tab-ai">
                    <AiPanel
                      analysis={analysis}
                      ai={ai}
                      settings={settings}
                      onRun={handleImprove}
                      onStop={stopAi}
                      onOpenSettings={handleOpenAiSettings}
                      onNotify={notify}
                    />
                  </div>
                )}
              </div>
            ) : (
              <EmptyState onPickFile={openFilePicker} onOpenPaste={() => setModal({ type: 'paste' })} onExample={handleExample} />
            )}
          </main>

          {dragActive && page === 'analysis' ? (
            <div className="drop-overlay" role="status" aria-live="assertive">
              <div className="drop-overlay-card">
                <span className="drop-overlay-icon" aria-hidden="true">
                  <Upload size={30} />
                </span>
                <strong>{t('app.dropOverlayTitle')}</strong>
                <span>{t('app.dropOverlaySub')}</span>
              </div>
            </div>
          ) : null}

          {fileBusy ? (
            <div className="busy-overlay" role="status" aria-live="polite">
              <div className="busy-card">
                <LoaderCircle size={24} className="spin" aria-hidden="true" />
                <div>
                  <strong>{t('app.busyTitle')}</strong>
                  <span>{t('app.busySub')}</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".log,.txt,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileInputChange}
          data-testid="file-input"
        />

        {modal?.type === 'paste' ? (
          <PasteModal onClose={() => setModal(null)} onAnalyze={handlePasteAnalyze} />
        ) : null}

        {modal?.type === 'raw' && analysis ? (
          <RawLogModal
            key={`${analysis.id}-${modal.line ?? 'top'}-${modal.nonce}`}
            analysis={analysis}
            highlightLine={modal.line}
            onClose={() => setModal(null)}
          />
        ) : null}

        <Toasts items={toasts} onDismiss={dismissToast} />
      </div>
    </I18nProvider>
  );
}

function translateMessage(lang: Language, key: 'app.aiEmptyAnswer' | 'app.aiGenericError'): string {
  return createI18n(lang).t(key);
}

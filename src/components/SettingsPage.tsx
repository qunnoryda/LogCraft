import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Languages,
  LoaderCircle,
  Palette,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PROVIDERS, getProvider, localizeProvider } from '../data/providers';
import { useI18n, translate, type MessageKey } from '../i18n';
import { fetchProviderModels } from '../lib/aiClient';
import {
  AI_CONTEXT_OPTIONS,
  LANGUAGE_IDS,
  THEME_OPTIONS,
  cloneSettings,
  getConnection,
  isProviderConfigured,
  isValidHttpUrl,
  updateConnection,
} from '../lib/settings';
import type { ConnectionSettings, Language, ProviderId, Settings, ThemeId } from '../types';
import { ThemePreview } from './ThemePreview';
import type { ToastKind } from './Toasts';

interface SettingsPageProps {
  settings: Settings;
  systemDark: boolean;
  pendingAi: boolean;
  onSave: (next: Settings) => void;
  onThemeChange: (theme: ThemeId) => void;
  onLanguageChange: (language: Language) => void;
  onNotify: (kind: ToastKind, message: string) => void;
}

interface FieldErrors {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

interface CheckResult {
  ok: boolean;
  message: string;
}

function validateUrl(baseUrl: string, lang: Language): string | undefined {
  if (!baseUrl.trim()) return translate(lang, 'settings.urlRequired');
  if (!isValidHttpUrl(baseUrl)) return translate(lang, 'settings.urlInvalid');
  return undefined;
}

function validateProbe(provider: ProviderId, connection: ConnectionSettings, lang: Language): FieldErrors {
  const errors: FieldErrors = {};
  const urlError = validateUrl(connection.baseUrl, lang);
  if (urlError) errors.baseUrl = urlError;
  const preset = getProvider(provider);
  if (preset.keyRequired && !connection.apiKey.trim()) {
    errors.apiKey = translate(lang, 'settings.keyRequiredCheck');
  }
  return errors;
}

function validateForSave(provider: ProviderId, connection: ConnectionSettings, lang: Language): FieldErrors {
  const errors = validateProbe(provider, connection, lang);
  if (!connection.model.trim()) errors.model = translate(lang, 'settings.modelRequired');
  return errors;
}

function friendlyModelLabel(provider: ProviderId): string {
  switch (provider) {
    case 'openai':
      return 'gpt-4o-mini';
    case 'openrouter':
      return 'openai/gpt-4o-mini';
    case 'deepseek':
      return 'deepseek-chat';
    case 'groq':
      return 'llama-3.3-70b-versatile';
    case 'ollama':
      return 'llama3.1';
    default:
      return '';
  }
}

export function SettingsPage({
  settings,
  systemDark,
  pendingAi,
  onSave,
  onThemeChange,
  onLanguageChange,
  onNotify,
}: SettingsPageProps) {
  const { t, lang, n } = useI18n();
  const listboxId = useId();
  const [draft, setDraft] = useState<Settings>(() => cloneSettings(settings));
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<Partial<Record<ProviderId, string[]>>>({});
  const [busy, setBusy] = useState<'check' | 'models' | null>(null);
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [modelsOpen, setModelsOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState<string | null>(null);
  const [activeModelIndex, setActiveModelIndex] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const modelBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft((prev) => (prev.theme === settings.theme ? prev : { ...prev, theme: settings.theme }));
  }, [settings.theme]);

  useEffect(() => {
    setDraft((prev) => (prev.language === settings.language ? prev : { ...prev, language: settings.language }));
  }, [settings.language]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!modelsOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (!modelBoxRef.current?.contains(event.target as Node)) {
        setModelsOpen(false);
        setModelQuery(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [modelsOpen]);

  const provider = draft.provider;
  const providerPreset = getProvider(provider);
  const preset = useMemo(() => localizeProvider(providerPreset, lang), [providerPreset, lang]);
  const connection = getConnection(draft, provider);
  const providerReady = isProviderConfigured(provider, connection);
  const modelList = useMemo(() => models[provider] ?? [], [models, provider]);
  const modelExample = friendlyModelLabel(provider) || t('settings.modelCustomExample');

  const filteredModels = useMemo(() => {
    const query = (modelQuery ?? '').trim().toLowerCase();
    if (!query) return modelList;
    return modelList.filter((name) => name.toLowerCase().includes(query));
  }, [modelList, modelQuery]);

  useEffect(() => {
    setActiveModelIndex(0);
  }, [modelQuery, modelsOpen, provider]);

  const clearError = (field: keyof FieldErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const patchConnection = (patch: Partial<ConnectionSettings>) => {
    setDraft((prev) => updateConnection(prev, prev.provider, patch));
    setCheckResult(null);
  };

  const handleProviderSelect = (id: ProviderId) => {
    if (id === draft.provider) return;
    abortRef.current?.abort();
    requestIdRef.current += 1;
    setBusy(null);
    setShowKey(false);
    setErrors({});
    setCheckResult(null);
    setModelsOpen(false);
    setModelQuery(null);
    setDraft((prev) => ({ ...prev, provider: id }));
  };

  const handleThemeSelect = (theme: ThemeId) => {
    setDraft((prev) => ({ ...prev, theme }));
    onThemeChange(theme);
  };

  const handleLanguageSelect = (language: Language) => {
    setDraft((prev) => ({ ...prev, language }));
    onLanguageChange(language);
  };

  const openModels = (query: string | null) => {
    if (modelList.length === 0) return;
    setModelQuery(query);
    setModelsOpen(true);
  };

  const closeModels = () => {
    setModelsOpen(false);
    setModelQuery(null);
  };

  const selectModel = (name: string) => {
    patchConnection({ model: name });
    clearError('model');
    closeModels();
  };

  const toggleModels = () => {
    if (modelsOpen) {
      closeModels();
    } else {
      openModels(null);
    }
  };

  const handleModelKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (modelsOpen) {
        event.preventDefault();
        closeModels();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      if (modelList.length === 0) return;
      event.preventDefault();
      if (!modelsOpen) {
        openModels(null);
        return;
      }
      if (filteredModels.length > 0) {
        setActiveModelIndex((index) => (index + 1) % filteredModels.length);
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      if (!modelsOpen || filteredModels.length === 0) return;
      event.preventDefault();
      setActiveModelIndex((index) => (index - 1 + filteredModels.length) % filteredModels.length);
      return;
    }
    if (event.key === 'Enter' && modelsOpen && filteredModels.length > 0) {
      event.preventDefault();
      const picked = filteredModels[Math.min(activeModelIndex, filteredModels.length - 1)];
      if (picked) selectModel(picked);
      return;
    }
    if (event.key === 'Tab' && modelsOpen) {
      closeModels();
    }
  };

  const probe = async (mode: 'check' | 'models') => {
    const current = getConnection(draft, draft.provider);
    const providerAtRequest = draft.provider;
    const probeErrors = validateProbe(providerAtRequest, current, lang);
    if (probeErrors.baseUrl || probeErrors.apiKey) {
      setErrors((prev) => ({
        ...prev,
        baseUrl: probeErrors.baseUrl,
        apiKey: probeErrors.apiKey,
      }));
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;

    setBusy(mode);
    setCheckResult(null);

    try {
      const list = await fetchProviderModels(
        {
          baseUrl: current.baseUrl.trim(),
          apiKey: current.apiKey.trim(),
        },
        controller.signal,
        lang,
      );
      if (requestId !== requestIdRef.current) return;

      setModels((prev) => ({ ...prev, [providerAtRequest]: list }));
      const message =
        list.length > 0
          ? translate(lang, 'settings.checkOk', { count: n(list.length) })
          : translate(lang, 'settings.checkNoModels');
      setCheckResult({ ok: true, message });
      if (list.length > 0) {
        setDraft((prev) => {
          if (prev.provider !== providerAtRequest) return prev;
          const conn = getConnection(prev, prev.provider);
          if (conn.model.trim()) return prev;
          return updateConnection(prev, prev.provider, { model: list[0] });
        });
      }
      if (mode === 'models') {
        onNotify(
          list.length > 0 ? 'success' : 'info',
          translate(lang, 'settings.modelsToast', { count: n(list.length) }),
        );
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if ((error as { name?: string })?.name === 'AbortError') return;
      const message =
        error instanceof Error && error.message
          ? error.message
          : translate(lang, 'settings.probeFailed');
      setCheckResult({ ok: false, message });
      if (mode === 'models') onNotify('error', message);
    } finally {
      if (requestId === requestIdRef.current) setBusy(null);
    }
  };

  const handleReset = () => {
    abortRef.current?.abort();
    requestIdRef.current += 1;
    setBusy(null);
    setDraft(cloneSettings(settings));
    setShowKey(false);
    setErrors({});
    setCheckResult(null);
    setModelsOpen(false);
    setModelQuery(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = cloneSettings(draft);
    const conn = next.connections[next.provider];
    conn.apiKey = conn.apiKey.trim();
    conn.model = conn.model.trim();
    conn.baseUrl = conn.baseUrl.trim().replace(/\/+$/, '');

    const nextErrors = validateForSave(next.provider, conn, lang);
    setErrors(nextErrors);
    if (nextErrors.apiKey || nextErrors.model || nextErrors.baseUrl) {
      onNotify('error', t('settings.fieldsError'));
      return;
    }
    onSave(next);
  };

  const trimmedBaseUrl = connection.baseUrl.trim().replace(/\/+$/, '');
  const defaultBaseUrl = preset.baseUrl.replace(/\/+$/, '');
  const baseUrlChanged = preset.baseUrl !== '' && trimmedBaseUrl !== defaultBaseUrl;
  const modelHint = errors.model
    ? errors.model
    : modelList.length > 0
      ? t('settings.modelsLoaded', { count: n(modelList.length) })
      : t('settings.modelHint');

  return (
    <div className="settings-page" data-testid="settings-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <SettingsIcon size={14} aria-hidden="true" />
            {t('settings.eyebrow')}
          </span>
          <h1 className="page-title">{t('settings.title')}</h1>
          <p className="page-lead">{t('settings.lead')}</p>
        </div>
      </header>

      {pendingAi ? (
        <div className="pending-banner" role="status" data-testid="pending-ai-banner">
          <span className="pending-banner-icon" aria-hidden="true">
            <Sparkles size={19} />
          </span>
          <div>
            <strong>{t('settings.pendingTitle')}</strong>
            <p>{t('settings.pendingText')}</p>
          </div>
        </div>
      ) : null}

      <form className="settings-stack" onSubmit={handleSubmit} noValidate>
        {/* ---------------- Тема ---------------- */}
        <section className="settings-card card" aria-labelledby="theme-title">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <Palette size={19} />
            </span>
            <div>
              <h2 className="settings-card-title" id="theme-title">
                {t('settings.themeTitle')}
              </h2>
              <p className="settings-card-sub">{t('settings.themeSub')}</p>
            </div>
          </div>

          <div className="theme-grid" role="radiogroup" aria-labelledby="theme-title">
            {THEME_OPTIONS.map((option) => {
              const active = draft.theme === option.id;
              return (
                <label
                  key={option.id}
                  className={`theme-option${active ? ' is-active' : ''}`}
                  data-testid={`theme-option-${option.id}`}
                >
                  <input
                    type="radio"
                    name="theme"
                    value={option.id}
                    checked={active}
                    onChange={() => handleThemeSelect(option.id)}
                    className="sr-only"
                    data-testid={`theme-${option.id}`}
                  />
                  <ThemePreview theme={option.id} systemDark={systemDark} />
                  <span className="theme-option-foot">
                    <span className="theme-option-copy">
                      <span className="theme-name">
                        {t(option.nameKey)}
                        <span className="theme-sub">{t(option.subKey)}</span>
                      </span>
                      <span className="theme-desc">{t(option.descKey)}</span>
                    </span>
                    <span className="theme-radio" aria-hidden="true">
                      {active ? <Check size={14} /> : null}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        {/* ---------------- Язык ---------------- */}
        <section className="settings-card card" aria-labelledby="language-title">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <Languages size={19} />
            </span>
            <div>
              <h2 className="settings-card-title" id="language-title">
                {t('settings.languageTitle')}
              </h2>
              <p className="settings-card-sub">{t('settings.languageSub')}</p>
            </div>
          </div>

          <div className="language-grid" role="radiogroup" aria-labelledby="language-title">
            {LANGUAGE_IDS.map((id) => {
              const active = draft.language === id;
              const name = t(`language.${id}.name` as MessageKey);
              const sub = t(`language.${id}.sub` as MessageKey);
              const desc = t(`language.${id}.desc` as MessageKey);
              return (
                <label
                  key={id}
                  className={`language-option${active ? ' is-active' : ''}`}
                  data-testid={`language-option-${id}`}
                >
                  <input
                    type="radio"
                    name="language"
                    value={id}
                    checked={active}
                    onChange={() => handleLanguageSelect(id)}
                    className="sr-only"
                    data-testid={`language-${id}`}
                  />
                  <span className="language-mark" aria-hidden="true">
                    {id === 'ru' ? 'RU' : id === 'en' ? 'EN' : '中文'}
                  </span>
                  <span className="language-copy">
                    <span className="language-name">
                      {name}
                      <span className="language-sub">{sub}</span>
                    </span>
                    <span className="language-desc">{desc}</span>
                  </span>
                  <span className="language-radio" aria-hidden="true">
                    {active ? <Check size={13} /> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        {/* ---------------- ИИ ---------------- */}
        <section className="settings-card card" aria-labelledby="ai-title">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <Bot size={19} />
            </span>
            <div>
              <h2 className="settings-card-title" id="ai-title">
                {t('settings.aiTitle')}
              </h2>
              <p className="settings-card-sub">{t('settings.aiSub')}</p>
            </div>
          </div>

          <div className="provider-grid" role="radiogroup" aria-label={t('settings.providerAria')}>
            {PROVIDERS.map((item) => {
              const active = draft.provider === item.id;
              const conn = getConnection(draft, item.id);
              const ready = isProviderConfigured(item.id, conn);
              const localized = localizeProvider(item, lang);
              return (
                <label
                  key={item.id}
                  className={`provider-option${active ? ' is-active' : ''}`}
                  data-testid={`provider-${item.id}`}
                >
                  <input
                    type="radio"
                    name="provider"
                    value={item.id}
                    checked={active}
                    onChange={() => handleProviderSelect(item.id)}
                    className="sr-only"
                  />
                  <span className="provider-mark" aria-hidden="true">
                    {item.mark}
                  </span>
                  <span className="provider-info">
                    <span className="provider-name">
                      {localized.name}
                      {ready ? <span className="provider-ready-dot" title={t('settings.configuredTitle')} /> : null}
                    </span>
                    <span className="provider-tag">{localized.tagline}</span>
                  </span>
                  <span className="provider-radio" aria-hidden="true">
                    {active ? <Check size={13} /> : null}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="connection-card">
            <div className="connection-head">
              <div className="connection-head-info">
                <span className="provider-mark provider-mark-lg" aria-hidden="true">
                  {preset.mark}
                </span>
                <div>
                  <div className="connection-title">{preset.name}</div>
                  <div className="connection-sub">{preset.tagline}</div>
                </div>
              </div>
              <span className={`pill ${providerReady ? 'pill-success' : 'pill-muted'}`} data-testid="provider-status">
                {providerReady ? (
                  <>
                    <CircleCheck size={14} aria-hidden="true" />
                    {t('settings.configured')}
                  </>
                ) : (
                  <>
                    <CircleAlert size={14} aria-hidden="true" />
                    {t('settings.notConfigured')}
                  </>
                )}
              </span>
            </div>

            <div className="form-grid">
              <div className={`field field-full${errors.apiKey ? ' is-invalid' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="api-key-input">
                    {t('settings.apiKey')}
                    {preset.keyRequired ? (
                      <span className="field-req" title={t('settings.required')}>
                        *
                      </span>
                    ) : (
                      <span className="field-optional">{t('settings.optional')}</span>
                    )}
                  </label>
                  {preset.keyUrl ? (
                    <a
                      className="field-link"
                      href={preset.keyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="key-link"
                    >
                      {preset.keyLinkLabel ?? t('settings.getKey')}
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
                <div className="input-wrap">
                  <input
                    id="api-key-input"
                    data-testid="api-key-input"
                    className="input input-with-btn mono"
                    type={showKey ? 'text' : 'password'}
                    value={connection.apiKey}
                    onChange={(event) => {
                      patchConnection({ apiKey: event.target.value });
                      clearError('apiKey');
                    }}
                    placeholder={preset.keyPlaceholder}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.apiKey)}
                    aria-describedby={errors.apiKey ? 'api-key-error' : 'api-key-hint'}
                  />
                  <button
                    type="button"
                    className="input-icon-btn"
                    onClick={() => setShowKey((value) => !value)}
                    aria-label={showKey ? t('settings.hideKey') : t('settings.showKey')}
                    aria-pressed={showKey}
                    data-testid="toggle-key"
                  >
                    {showKey ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
                {errors.apiKey ? (
                  <p className="field-error" id="api-key-error" role="alert">
                    <CircleAlert size={14} aria-hidden="true" />
                    {errors.apiKey}
                  </p>
                ) : (
                  <p className="field-hint" id="api-key-hint">
                    {preset.keyHint}
                  </p>
                )}
              </div>

              <div className={`field${errors.baseUrl ? ' is-invalid' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="base-url-input">
                    {t('settings.urlLabel')}
                    <span className="field-req" title={t('settings.required')}>
                      *
                    </span>
                  </label>
                  {baseUrlChanged ? (
                    <button
                      type="button"
                      className="field-link field-link-btn"
                      onClick={() => {
                        patchConnection({ baseUrl: preset.baseUrl });
                        clearError('baseUrl');
                      }}
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      {t('settings.defaultValue')}
                    </button>
                  ) : null}
                </div>
                <div className="input-wrap">
                  <input
                    id="base-url-input"
                    data-testid="base-url-input"
                    className="input mono"
                    type="url"
                    inputMode="url"
                    value={connection.baseUrl}
                    onChange={(event) => {
                      patchConnection({ baseUrl: event.target.value });
                      clearError('baseUrl');
                    }}
                    placeholder={preset.baseUrl || 'http://localhost:1234/v1'}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.baseUrl)}
                    aria-describedby={errors.baseUrl ? 'base-url-error' : 'base-url-hint'}
                  />
                </div>
                {errors.baseUrl ? (
                  <p className="field-error" id="base-url-error" role="alert">
                    <CircleAlert size={14} aria-hidden="true" />
                    {errors.baseUrl}
                  </p>
                ) : (
                  <p className="field-hint" id="base-url-hint">
                    {t('settings.urlHintBefore')}
                    <code className="inline-code">/models</code>
                    {t('settings.urlHintMiddle')}
                    <code className="inline-code">/chat/completions</code>
                    {t('settings.urlHintAfter')}
                  </p>
                )}
              </div>

              <div className={`field field-full${errors.model ? ' is-invalid' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="model-input">
                    {t('settings.model')}
                    <span className="field-req" title={t('settings.required')}>
                      *
                    </span>
                  </label>
                  <span className="field-note">{t('settings.modelExample', { example: modelExample })}</span>
                </div>
                <div className="model-row">
                  <div className="model-combo" ref={modelBoxRef}>
                    <div className="input-wrap">
                      <input
                        id="model-input"
                        data-testid="model-input"
                        className="input model-input mono"
                        type="text"
                        role="combobox"
                        value={connection.model}
                        onChange={(event) => {
                          const value = event.target.value;
                          patchConnection({ model: value });
                          clearError('model');
                          openModels(value);
                        }}
                        onFocus={() => openModels(null)}
                        onClick={() => openModels(null)}
                        onKeyDown={handleModelKeyDown}
                        placeholder={modelExample}
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        aria-invalid={Boolean(errors.model)}
                        aria-autocomplete="list"
                        aria-expanded={modelsOpen}
                        aria-controls={listboxId}
                        aria-activedescendant={
                          modelsOpen && filteredModels[activeModelIndex]
                            ? `${listboxId}-option-${activeModelIndex}`
                            : undefined
                        }
                        aria-describedby={errors.model ? 'model-error' : 'model-hint'}
                      />
                      <button
                        type="button"
                        className="model-toggle"
                        onClick={toggleModels}
                        aria-label={t('settings.modelsToggleAria')}
                        aria-expanded={modelsOpen}
                        aria-controls={listboxId}
                        tabIndex={-1}
                        data-testid="model-toggle"
                      >
                        <ChevronDown size={17} aria-hidden="true" className={modelsOpen ? 'is-open' : undefined} />
                      </button>
                    </div>
                    {modelsOpen ? (
                      <div
                        className="model-dropdown"
                        id={listboxId}
                        role="listbox"
                        aria-label={t('settings.modelsListAria')}
                        data-testid="model-dropdown"
                      >
                        {filteredModels.length > 0 ? (
                          filteredModels.map((name, index) => (
                            <button
                              key={name}
                              id={`${listboxId}-option-${index}`}
                              type="button"
                              role="option"
                              aria-selected={connection.model === name}
                              className={`model-option${index === activeModelIndex ? ' is-active' : ''}${
                                connection.model === name ? ' is-selected' : ''
                              }`}
                              onMouseDown={(event) => event.preventDefault()}
                              onMouseEnter={() => setActiveModelIndex(index)}
                              onClick={() => selectModel(name)}
                              aria-label={t('settings.modelsOptionAria', { name })}
                              data-testid={`model-option-${name}`}
                            >
                              <span className="model-option-name mono">{name}</span>
                              {connection.model === name ? (
                                <Check size={15} aria-hidden="true" className="model-option-check" />
                              ) : null}
                            </button>
                          ))
                        ) : (
                          <div className="model-dropdown-empty" role="status">
                            {t('settings.modelsFilterEmpty', { query: (modelQuery ?? '').trim() })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void probe('models')}
                    disabled={busy !== null}
                    data-testid="load-models"
                  >
                    {busy === 'models' ? (
                      <LoaderCircle size={16} className="spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw size={15} aria-hidden="true" />
                    )}
                    {t('settings.loadModels')}
                  </button>
                </div>
                {errors.model ? (
                  <p className="field-error" id="model-error" role="alert">
                    <CircleAlert size={14} aria-hidden="true" />
                    {modelHint}
                  </p>
                ) : (
                  <p className="field-hint" id="model-hint">
                    {modelHint}
                  </p>
                )}
              </div>
            </div>

            <div className="connection-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void probe('check')}
                disabled={busy !== null}
                data-testid="check-connection"
              >
                {busy === 'check' ? (
                  <LoaderCircle size={16} className="spin" aria-hidden="true" />
                ) : (
                  <PlugZap size={16} aria-hidden="true" />
                )}
                {busy === 'check' ? t('settings.checking') : t('settings.check')}
              </button>
              <div className="connection-status" role="status" aria-live="polite">
                {checkResult ? (
                  <div
                    className={`status-box ${checkResult.ok ? 'is-ok' : 'is-error'}`}
                    data-testid="connection-status"
                  >
                    {checkResult.ok ? (
                      <CircleCheck size={17} aria-hidden="true" />
                    ) : (
                      <CircleAlert size={17} aria-hidden="true" />
                    )}
                    <span>{checkResult.message}</span>
                  </div>
                ) : (
                  <p className="connection-tip">
                    <KeyRound size={14} aria-hidden="true" />
                    {t('settings.checkTip')}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- Контекст ---------------- */}
        <section className="settings-card card" aria-labelledby="context-title">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <Info size={19} />
            </span>
            <div>
              <h2 className="settings-card-title" id="context-title">
                {t('settings.contextTitle')}
              </h2>
              <p className="settings-card-sub">{t('settings.contextSub')}</p>
            </div>
          </div>

          <div className="context-grid" role="radiogroup" aria-labelledby="context-title">
            {AI_CONTEXT_OPTIONS.map((option) => {
              const active = draft.aiContextChars === option.value;
              return (
                <label
                  key={option.value}
                  className={`context-option${active ? ' is-active' : ''}`}
                  data-testid={`context-option-${option.value}`}
                >
                  <input
                    type="radio"
                    name="ai-context"
                    value={option.value}
                    checked={active}
                    onChange={() => setDraft((prev) => ({ ...prev, aiContextChars: option.value }))}
                    className="sr-only"
                  />
                  <span className="context-name">{t(option.labelKey)}</span>
                  <span className="context-hint">
                    {t(option.hintKey)}
                    {option.value === 60_000 ? <span className="context-badge">{t('context.badge')}</span> : null}
                  </span>
                  <span className="context-radio" aria-hidden="true">
                    {active ? <Check size={13} /> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        <div className="security-note">
          <span className="security-note-icon" aria-hidden="true">
            <ShieldCheck size={19} />
          </span>
          <div>
            <strong>{t('settings.securityTitle')}</strong>
            <p>{t('settings.securityText')}</p>
          </div>
        </div>

        <div className="savebar">
          <div className="savebar-info">
            {pendingAi ? (
              <Sparkles size={17} aria-hidden="true" />
            ) : (
              <Info size={17} aria-hidden="true" />
            )}
            <p>
              {pendingAi ? (
                <>
                  <strong>{t('settings.savebarPendingBold')}</strong>
                  {t('settings.savebarPendingRest')}
                </>
              ) : (
                <>{t('settings.savebarNormal')}</>
              )}
            </p>
          </div>
          <div className="savebar-actions">
            <button type="button" className="btn btn-ghost" onClick={handleReset} data-testid="reset-settings">
              <RotateCcw size={16} aria-hidden="true" />
              {t('settings.reset')}
            </button>
            <button type="submit" className="btn btn-primary" data-testid="save-settings">
              <Save size={17} aria-hidden="true" />
              {pendingAi ? t('settings.saveAndRun') : t('settings.save')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

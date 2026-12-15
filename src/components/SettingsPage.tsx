import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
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
import { PROVIDERS, getProvider } from '../data/providers';
import { fetchProviderModels } from '../lib/aiClient';
import {
  AI_CONTEXT_OPTIONS,
  THEME_OPTIONS,
  cloneSettings,
  getConnection,
  isProviderConfigured,
  isValidHttpUrl,
  updateConnection,
} from '../lib/settings';
import type { ConnectionSettings, ProviderId, Settings, ThemeId } from '../types';
import { ThemePreview } from './ThemePreview';
import type { ToastKind } from './Toasts';

interface SettingsPageProps {
  settings: Settings;
  systemDark: boolean;
  pendingAi: boolean;
  onSave: (next: Settings) => void;
  onThemeChange: (theme: ThemeId) => void;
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

function validateUrl(baseUrl: string): string | undefined {
  if (!baseUrl.trim()) return 'Укажите URL API.';
  if (!isValidHttpUrl(baseUrl)) return 'Некорректный URL. Пример: https://api.openai.com/v1';
  return undefined;
}

function validateProbe(provider: ProviderId, connection: ConnectionSettings): FieldErrors {
  const errors: FieldErrors = {};
  const urlError = validateUrl(connection.baseUrl);
  if (urlError) errors.baseUrl = urlError;
  const preset = getProvider(provider);
  if (preset.keyRequired && !connection.apiKey.trim()) {
    errors.apiKey = 'Введите API-ключ, чтобы проверить подключение.';
  }
  return errors;
}

function validateForSave(provider: ProviderId, connection: ConnectionSettings): FieldErrors {
  const errors = validateProbe(provider, connection);
  if (!connection.model.trim()) errors.model = 'Укажите название модели.';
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
      return 'название модели из вашего API';
  }
}

export function SettingsPage({
  settings,
  systemDark,
  pendingAi,
  onSave,
  onThemeChange,
  onNotify,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<Settings>(() => cloneSettings(settings));
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<Partial<Record<ProviderId, string[]>>>({});
  const [busy, setBusy] = useState<'check' | 'models' | null>(null);
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    setDraft((prev) => (prev.theme === settings.theme ? prev : { ...prev, theme: settings.theme }));
  }, [settings.theme]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const provider = draft.provider;
  const preset = getProvider(provider);
  const connection = getConnection(draft, provider);
  const providerReady = isProviderConfigured(provider, connection);
  const modelList = useMemo(() => models[provider] ?? [], [models, provider]);
  const datalistId = `models-${provider}`;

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
    setDraft((prev) => ({ ...prev, provider: id }));
  };

  const handleThemeSelect = (theme: ThemeId) => {
    setDraft((prev) => ({ ...prev, theme }));
    onThemeChange(theme);
  };

  const probe = async (mode: 'check' | 'models') => {
    const current = getConnection(draft, draft.provider);
    const providerAtRequest = draft.provider;
    const probeErrors = validateProbe(providerAtRequest, current);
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
      );
      if (requestId !== requestIdRef.current) return;

      setModels((prev) => ({ ...prev, [providerAtRequest]: list }));
      const message =
        list.length > 0
          ? `Подключение работает. Доступно моделей: ${list.length.toLocaleString('ru-RU')}.`
          : 'Сервер ответил, но не вернул список моделей. Название модели можно ввести вручную.';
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
        onNotify(list.length > 0 ? 'success' : 'info', `Список моделей загружен: ${list.length.toLocaleString('ru-RU')}.`);
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if ((error as { name?: string })?.name === 'AbortError') return;
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Не удалось подключиться к провайдеру. Проверьте URL и ключ.';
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
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = cloneSettings(draft);
    const conn = next.connections[next.provider];
    conn.apiKey = conn.apiKey.trim();
    conn.model = conn.model.trim();
    conn.baseUrl = conn.baseUrl.trim().replace(/\/+$/, '');

    const nextErrors = validateForSave(next.provider, conn);
    setErrors(nextErrors);
    if (nextErrors.apiKey || nextErrors.model || nextErrors.baseUrl) {
      onNotify('error', 'Проверьте выделенные поля — в настройках есть ошибки.');
      return;
    }
    onSave(next);
  };

  const trimmedBaseUrl = connection.baseUrl.trim().replace(/\/+$/, '');
  const defaultBaseUrl = preset.baseUrl.replace(/\/+$/, '');
  const baseUrlChanged = preset.baseUrl !== '' && trimmedBaseUrl !== defaultBaseUrl;

  return (
    <div className="settings-page" data-testid="settings-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <SettingsIcon size={14} aria-hidden="true" />
            Настройки приложения
          </span>
          <h1 className="page-title">Настройки</h1>
          <p className="page-lead">
            Оформление, подключение ИИ и объём лога для анализа. Всё хранится локально на этом компьютере.
          </p>
        </div>
      </header>

      {pendingAi ? (
        <div className="pending-banner" role="status" data-testid="pending-ai-banner">
          <span className="pending-banner-icon" aria-hidden="true">
            <Sparkles size={19} />
          </span>
          <div>
            <strong>ИИ-разбор ждёт настройки</strong>
            <p>
              Выберите провайдера, введите API-ключ и модель, затем нажмите «Сохранить и запустить ИИ». Разбор
              стартует автоматически, как только настройки будут сохранены.
            </p>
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
                Тема оформления
              </h2>
              <p className="settings-card-sub">Тема применяется сразу после выбора и запоминается на этом устройстве.</p>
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
                        {option.name}
                        <span className="theme-sub">{option.subtitle}</span>
                      </span>
                      <span className="theme-desc">{option.description}</span>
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

        {/* ---------------- ИИ ---------------- */}
        <section className="settings-card card" aria-labelledby="ai-title">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <Bot size={19} />
            </span>
            <div>
              <h2 className="settings-card-title" id="ai-title">
                Подключение ИИ
              </h2>
              <p className="settings-card-sub">
                Выберите провайдера и подключение. Ключи разных провайдеров хранятся независимо.
              </p>
            </div>
          </div>

          <div className="provider-grid" role="radiogroup" aria-label="Провайдер ИИ">
            {PROVIDERS.map((item) => {
              const active = draft.provider === item.id;
              const conn = getConnection(draft, item.id);
              const ready = isProviderConfigured(item.id, conn);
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
                      {item.name}
                      {ready ? <span className="provider-ready-dot" title="Подключение настроено" /> : null}
                    </span>
                    <span className="provider-tag">{item.tagline}</span>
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
                    Настроено
                  </>
                ) : (
                  <>
                    <CircleAlert size={14} aria-hidden="true" />
                    Не настроено
                  </>
                )}
              </span>
            </div>

            <div className="form-grid">
              <div className={`field field-full${errors.apiKey ? ' is-invalid' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="api-key-input">
                    API-ключ
                    {preset.keyRequired ? (
                      <span className="field-req" title="Обязательное поле">
                        *
                      </span>
                    ) : (
                      <span className="field-optional">необязательно</span>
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
                      {preset.keyLinkLabel ?? 'Получить ключ'}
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
                    aria-label={showKey ? 'Скрыть API-ключ' : 'Показать API-ключ'}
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
                    URL API
                    <span className="field-req" title="Обязательное поле">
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
                      Значение по умолчанию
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
                    Базовый адрес OpenAI-совместимого API. Пути <code className="inline-code">/models</code> и{' '}
                    <code className="inline-code">/chat/completions</code> добавляются автоматически.
                  </p>
                )}
              </div>

              <div className={`field field-full${errors.model ? ' is-invalid' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="model-input">
                    Модель
                    <span className="field-req" title="Обязательное поле">
                      *
                    </span>
                  </label>
                  <span className="field-note">Например: {friendlyModelLabel(provider)}</span>
                </div>
                <div className="model-row">
                  <input
                    id="model-input"
                    data-testid="model-input"
                    className="input mono"
                    type="text"
                    value={connection.model}
                    onChange={(event) => {
                      patchConnection({ model: event.target.value });
                      clearError('model');
                    }}
                    placeholder={friendlyModelLabel(provider)}
                    list={datalistId}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.model)}
                    aria-describedby={errors.model ? 'model-error' : 'model-hint'}
                  />
                  <datalist id={datalistId}>
                    {modelList.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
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
                    Загрузить модели
                  </button>
                </div>
                {errors.model ? (
                  <p className="field-error" id="model-error" role="alert">
                    <CircleAlert size={14} aria-hidden="true" />
                    {errors.model}
                  </p>
                ) : (
                  <p className="field-hint" id="model-hint">
                    Нажмите «Загрузить модели», чтобы получить список из API, или введите название вручную.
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
                {busy === 'check' ? 'Проверяю…' : 'Проверить подключение'}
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
                    Проверка запрашивает список моделей у провайдера. Ключ при этом не сохраняется.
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
                Объём лога для ИИ
              </h2>
              <p className="settings-card-sub">
                Сколько символов лога максимум отправлять модели. Если лог больше лимита, уйдут начало и конец, а
                локальные улики из середины — в текстовой сводке.
              </p>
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
                  <span className="context-name">{option.label}</span>
                  <span className="context-hint">
                    {option.hint}
                    {option.value === 60_000 ? <span className="context-badge">советуем</span> : null}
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
            <strong>Где хранятся ключи и логи</strong>
            <p>
              API-ключ и настройки хранятся только на этом компьютере, в профиле LogCraft. Ключ передаётся выбранному
              провайдеру лишь во время запроса и не записывается в логи. Логи Minecraft никуда не отправляются, пока вы
              сами не запустите ИИ-разбор. На общем компьютере учитывайте, что ключ останется в профиле приложения.
            </p>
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
                  <strong>ИИ-разбор запустится сразу после сохранения.</strong> Проверьте ключ и модель перед нажатием
                  кнопки.
                </>
              ) : (
                <>Тема применяется сразу, остальные изменения — после сохранения.</>
              )}
            </p>
          </div>
          <div className="savebar-actions">
            <button type="button" className="btn btn-ghost" onClick={handleReset} data-testid="reset-settings">
              <RotateCcw size={16} aria-hidden="true" />
              Сбросить
            </button>
            <button type="submit" className="btn btn-primary" data-testid="save-settings">
              <Save size={17} aria-hidden="true" />
              {pendingAi ? 'Сохранить и запустить ИИ' : 'Сохранить настройки'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

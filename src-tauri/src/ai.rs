//! Запросы к OpenAI-совместимым API из нативного процесса LogCraft.
//!
//! Повторяет поведение shared/aiCore.mjs: те же проверки, понятные русские
//! сообщения об ошибках и потоковый разбор SSE. Ключи не сохраняются.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const MODELS_TIMEOUT: Duration = Duration::from_secs(20);
const BODY_TIMEOUT: Duration = Duration::from_secs(60);

/* ------------------------------------------------------------------ */
/*  Состояние активных генераций                                       */
/* ------------------------------------------------------------------ */

#[derive(Default)]
pub struct ChatState {
    active: Mutex<HashMap<String, Arc<CancellationToken>>>,
}

/* ------------------------------------------------------------------ */
/*  Типы команд и событий                                              */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone)]
struct ProxyError {
    status: u16,
    message: String,
}

impl ProxyError {
    fn new(status: u16, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ModelsResponse {
    ok: bool,
    models: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    status: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    role: String,
    content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPayload {
    #[serde(default)]
    base_url: Option<String>,
    #[serde(default)]
    api_key: Option<String>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    messages: Option<Vec<ChatMessage>>,
}

struct ValidChat {
    base_url: String,
    api_key: String,
    model: String,
    messages: Vec<ChatMessage>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ChatEvent {
    Delta { text: String },
    Done,
    Error { message: String },
}

/* ------------------------------------------------------------------ */
/*  Адреса, заголовки и понятные сообщения об ошибках                  */
/* ------------------------------------------------------------------ */

fn truncate_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let mut out: String = text.chars().take(max_chars.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn normalize_base_url(input: Option<&str>) -> Result<String, ProxyError> {
    let raw_input = input.unwrap_or("").trim();
    if raw_input.is_empty() {
        return Err(ProxyError::new(400, "Укажите URL API в настройках ИИ."));
    }
    let mut raw = raw_input.trim_end_matches('/').to_string();
    let parsed = reqwest::Url::parse(&raw).map_err(|_| {
        ProxyError::new(
            400,
            "Некорректный URL API. Пример: https://api.openai.com/v1",
        )
    })?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err(ProxyError::new(
            400,
            "URL API должен начинаться с http:// или https://.",
        ));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(ProxyError::new(
            400,
            "Не указывайте логин и пароль в URL API — используйте поле для ключа.",
        ));
    }

    loop {
        let lower = raw.to_lowercase();
        if lower.ends_with("/chat/completions") {
            let cut = raw.len() - "/chat/completions".len();
            raw.truncate(cut);
            raw = raw.trim_end_matches('/').to_string();
            continue;
        }
        if lower.ends_with("/models") {
            let cut = raw.len() - "/models".len();
            raw.truncate(cut);
            raw = raw.trim_end_matches('/').to_string();
            continue;
        }
        break;
    }
    Ok(raw)
}

fn host_label(base_url: &str) -> String {
    match reqwest::Url::parse(base_url) {
        Ok(url) => match url.host_str() {
            Some(host) => match url.port() {
                Some(port) => format!("{host}:{port}"),
                None => host.to_string(),
            },
            None => "провайдер".to_string(),
        },
        Err(_) => "провайдер".to_string(),
    }
}

fn extract_upstream_detail(raw_body: &str) -> String {
    if raw_body.trim().is_empty() {
        return String::new();
    }
    let text = raw_body.trim();
    let mut detail = String::new();

    match serde_json::from_str::<Value>(text) {
        Ok(json) => {
            let candidate = match json.get("error") {
                Some(Value::String(value)) => Some(value.clone()),
                Some(error) => error
                    .get("message")
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .or_else(|| Some(error.to_string())),
                None => None,
            }
            .or_else(|| json.get("message").and_then(Value::as_str).map(str::to_string))
            .or_else(|| json.get("detail").and_then(Value::as_str).map(str::to_string))
            .or_else(|| match json.get("detail") {
                Some(Value::Null) | None => None,
                Some(other) => Some(other.to_string()),
            });
            if let Some(value) = candidate {
                detail = value;
            }
        }
        Err(_) => {
            if !text.starts_with('<') {
                detail = text.to_string();
            }
        }
    }

    let collapsed = detail.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() || collapsed.starts_with('<') {
        return String::new();
    }
    truncate_chars(&collapsed, 220)
}

fn friendly_provider_error(status: u16, raw_body: &str, hostname: &str) -> String {
    let detail = extract_upstream_detail(raw_body);
    let base = match status {
        400 => "Провайдер отклонил запрос. Проверьте название модели и URL API.".to_string(),
        401 => "Неверный API-ключ. Проверьте ключ в настройках ИИ.".to_string(),
        402 => "Закончились средства на балансе API-провайдера.".to_string(),
        403 => "Доступ запрещён. Возможно, ключ не имеет прав на эту модель или регион ограничен.".to_string(),
        404 => "Модель или URL API не найдены. Проверьте название модели и адрес в настройках.".to_string(),
        422 => "Провайдер не принял параметры запроса. Проверьте название модели.".to_string(),
        429 => "Слишком много запросов или закончилась квота. Подождите немного и попробуйте снова.".to_string(),
        500..=599 => format!("Сервер ИИ временно недоступен (HTTP {status}). Попробуйте ещё раз чуть позже."),
        _ => format!("Провайдер вернул ошибку HTTP {status}."),
    };
    let combined = if detail.is_empty() {
        base
    } else {
        format!("{base} Ответ {hostname}: {detail}")
    };
    truncate_chars(&combined, 700)
}

fn network_error_message(error: &reqwest::Error, hostname: &str, timed_out: bool) -> String {
    if timed_out {
        return format!(
            "Превышено время ожидания ответа от {hostname}. Проверьте интернет-соединение и повторите попытку."
        );
    }

    let mut chain = String::new();
    let mut source: Option<&(dyn std::error::Error + 'static)> = Some(error);
    while let Some(item) = source {
        chain.push_str(&item.to_string());
        chain.push(' ');
        source = item.source();
    }
    let debug = format!("{error:?} {chain}").to_lowercase();

    if debug.contains("dns")
        || debug.contains("failed to lookup address")
        || debug.contains("name or service not known")
        || debug.contains("no such host")
    {
        return format!(
            "Не удалось найти сервер {hostname}. Проверьте URL API и подключение к интернету."
        );
    }
    if debug.contains("connection refused")
        || debug.contains("10061")
        || debug.contains("actively refused")
        || debug.contains("tcp connect error")
    {
        return format!(
            "Не удалось подключиться к {hostname}: соединение отклонено. Если это локальный сервер (например, Ollama), убедитесь, что он запущен."
        );
    }
    if debug.contains("certificate")
        || debug.contains("self-signed")
        || debug.contains("self signed")
        || debug.contains("unknown issuer")
        || debug.contains("cert")
    {
        return format!(
            "Не удалось проверить SSL-сертификат {hostname}. Проверьте системное время или используйте корректный https-адрес."
        );
    }
    format!(
        "Не удалось подключиться к {hostname}. Проверьте интернет-соединение, URL API и повторите попытку."
    )
}

fn build_client() -> Result<reqwest::Client, ProxyError> {
    reqwest::Client::builder()
        .user_agent("LogCraft/1.0")
        .connect_timeout(CONNECT_TIMEOUT)
        .build()
        .map_err(|error| {
            ProxyError::new(
                502,
                format!(
                    "Не удалось подготовить сетевой запрос: {}",
                    truncate_chars(&error.to_string(), 160)
                ),
            )
        })
}

fn apply_auth(
    builder: reqwest::RequestBuilder,
    api_key: &str,
    base_url: &str,
) -> reqwest::RequestBuilder {
    let mut builder = builder.header(reqwest::header::CONTENT_TYPE, "application/json");
    if !api_key.is_empty() {
        builder = builder.header(reqwest::header::AUTHORIZATION, format!("Bearer {api_key}"));
    }
    if let Ok(url) = reqwest::Url::parse(base_url) {
        if let Some(host) = url.host_str() {
            if host.ends_with("openrouter.ai") {
                builder = builder
                    .header("HTTP-Referer", "http://localhost")
                    .header("X-Title", "LogCraft");
            }
        }
    }
    builder
}

/* ------------------------------------------------------------------ */
/*  Команда ai_models: список моделей через GET {baseUrl}/models      */
/* ------------------------------------------------------------------ */

#[tauri::command(rename_all = "snake_case")]
pub async fn ai_models(base_url: Option<String>, api_key: Option<String>) -> ModelsResponse {
    match fetch_models(base_url.as_deref(), api_key.as_deref().unwrap_or("")).await {
        Ok(models) => ModelsResponse {
            ok: true,
            models,
            status: None,
            message: None,
        },
        Err(error) => ModelsResponse {
            ok: false,
            models: Vec::new(),
            status: Some(error.status),
            message: Some(error.message),
        },
    }
}

async fn fetch_models(raw_base_url: Option<&str>, raw_api_key: &str) -> Result<Vec<String>, ProxyError> {
    let base_url = normalize_base_url(raw_base_url)?;
    let api_key = raw_api_key.trim();
    let hostname = host_label(&base_url);
    let client = build_client()?;

    let request = apply_auth(client.get(format!("{base_url}/models")), api_key, &base_url)
        .header(reqwest::header::ACCEPT, "application/json");

    let response = match tokio::time::timeout(MODELS_TIMEOUT, request.send()).await {
        Err(_) => {
            return Err(ProxyError::new(
                504,
                format!(
                    "Превышено время ожидания ответа от {hostname}. Проверьте интернет-соединение и повторите попытку."
                ),
            ))
        }
        Ok(Err(error)) => {
            return Err(ProxyError::new(
                502,
                network_error_message(&error, &hostname, false),
            ))
        }
        Ok(Ok(response)) => response,
    };

    let status = response.status();
    let text = match tokio::time::timeout(MODELS_TIMEOUT, response.text()).await {
        Err(_) => {
            return Err(ProxyError::new(
                504,
                format!(
                    "Превышено время ожидания ответа от {hostname}. Проверьте интернет-соединение и повторите попытку."
                ),
            ))
        }
        Ok(Err(error)) => {
            return Err(ProxyError::new(
                502,
                network_error_message(&error, &hostname, false),
            ))
        }
        Ok(Ok(text)) => text,
    };

    if !status.is_success() {
        let code = status.as_u16();
        let mut message = friendly_provider_error(code, &text, &hostname);
        if code == 404 {
            message = format!(
                "Провайдер {hostname} не поддерживает получение списка моделей через /models. Вы можете ввести название модели вручную."
            );
        }
        return Err(ProxyError::new(code, message));
    }

    let data: Value = serde_json::from_str(&text).map_err(|_| {
        ProxyError::new(
            502,
            format!("Провайдер {hostname} вернул неожиданный ответ вместо списка моделей."),
        )
    })?;

    let raw_list = data
        .get("data")
        .and_then(Value::as_array)
        .or_else(|| data.get("models").and_then(Value::as_array))
        .cloned()
        .unwrap_or_default();

    let mut seen = HashSet::new();
    let mut models = Vec::new();
    for item in raw_list {
        let id = match item {
            Value::String(value) => Some(value),
            Value::Object(map) => map
                .get("id")
                .or_else(|| map.get("name"))
                .or_else(|| map.get("model"))
                .and_then(Value::as_str)
                .map(str::to_string),
            _ => None,
        };
        if let Some(id) = id {
            let cleaned = id.strip_prefix("models/").unwrap_or(&id).to_string();
            if seen.insert(cleaned.clone()) {
                models.push(cleaned);
                if models.len() >= 1000 {
                    break;
                }
            }
        }
    }

    Ok(models)
}

/* ------------------------------------------------------------------ */
/*  Команды ai_chat_start / ai_chat_abort                              */
/* ------------------------------------------------------------------ */

#[tauri::command(rename_all = "snake_case")]
pub async fn ai_chat_start(
    app: AppHandle,
    id: String,
    payload: ChatPayload,
    channel: Channel<ChatEvent>,
) -> Result<(), String> {
    let token = Arc::new(CancellationToken::new());
    {
        let state = app.state::<ChatState>();
        let mut active = state.active.lock().await;
        if let Some(previous) = active.insert(id.clone(), token.clone()) {
            previous.cancel();
        }
    }

    let task_app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = run_chat(payload, &channel, &token).await {
            if !token.is_cancelled() {
                let _ = channel.send(ChatEvent::Error {
                    message: error.message,
                });
            }
        }
        let state = task_app.state::<ChatState>();
        let mut active = state.active.lock().await;
        if let Some(current) = active.get(&id) {
            if Arc::ptr_eq(current, &token) {
                active.remove(&id);
            }
        }
    });

    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn ai_chat_abort(app: AppHandle, id: String) {
    let state = app.state::<ChatState>();
    let token = { state.active.lock().await.remove(&id) };
    if let Some(token) = token {
        token.cancel();
    }
}

/* ------------------------------------------------------------------ */
/*  Разбор ответа модели                                               */
/* ------------------------------------------------------------------ */

fn content_to_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts
            .iter()
            .map(|part| match part {
                Value::String(text) => text.clone(),
                Value::Object(_) => part
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                _ => String::new(),
            })
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

fn error_text_from_value(error: &Value, fallback: &str) -> String {
    match error {
        Value::String(text) if !text.is_empty() => text.clone(),
        Value::String(_) => fallback.to_string(),
        _ => error
            .get("message")
            .and_then(Value::as_str)
            .filter(|text| !text.is_empty())
            .unwrap_or(fallback)
            .to_string(),
    }
}

fn extract_delta_from_chunk(json: &Value) -> Result<(String, bool), String> {
    if let Some(error) = json.get("error") {
        if !error.is_null() {
            return Err(error_text_from_value(
                error,
                "Провайдер вернул ошибку во время генерации.",
            ));
        }
    }
    let Some(choice) = json
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
    else {
        return Ok((String::new(), false));
    };

    let delta_text = choice
        .get("delta")
        .and_then(|delta| delta.get("content"))
        .map(content_to_text)
        .unwrap_or_default();
    let message_text = choice
        .get("message")
        .and_then(|message| message.get("content"))
        .map(content_to_text)
        .unwrap_or_default();
    let text = if !delta_text.is_empty() {
        delta_text
    } else if !message_text.is_empty() {
        message_text
    } else {
        choice
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let done = choice
        .get("finish_reason")
        .map(|reason| !reason.is_null())
        .unwrap_or(false);
    Ok((text, done))
}

fn extract_message_from_json(json: &Value) -> Result<String, String> {
    if let Some(error) = json.get("error") {
        if !error.is_null() {
            return Err(error_text_from_value(error, "Провайдер вернул ошибку."));
        }
    }
    let Some(choice) = json
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
    else {
        return Ok(String::new());
    };
    let message_text = choice
        .get("message")
        .and_then(|message| message.get("content"))
        .map(content_to_text)
        .unwrap_or_default();
    if !message_text.is_empty() {
        return Ok(message_text);
    }
    Ok(choice
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string())
}

fn validate_chat_payload(payload: ChatPayload) -> Result<ValidChat, ProxyError> {
    let base_url = normalize_base_url(payload.base_url.as_deref())?;
    let api_key = payload
        .api_key
        .unwrap_or_default()
        .trim()
        .to_string();
    let model = payload.model.unwrap_or_default().trim().to_string();
    if model.is_empty() {
        return Err(ProxyError::new(400, "Укажите название модели в настройках ИИ."));
    }
    let messages = payload.messages.unwrap_or_default();
    if messages.is_empty() {
        return Err(ProxyError::new(400, "В запросе нет сообщений для ИИ."));
    }
    for message in &messages {
        if !matches!(message.role.as_str(), "system" | "user" | "assistant") {
            return Err(ProxyError::new(400, "Некорректный формат сообщений для ИИ."));
        }
    }
    Ok(ValidChat {
        base_url,
        api_key,
        model,
        messages,
    })
}

/// Достаёт из буфера корректный UTF-8-префикс, оставляя недописанный символ на следующий чанк.
fn drain_utf8(buffer: &mut Vec<u8>) -> String {
    let mut out = String::new();
    loop {
        match std::str::from_utf8(buffer) {
            Ok(text) => {
                out.push_str(text);
                buffer.clear();
                break;
            }
            Err(error) => {
                let valid = error.valid_up_to();
                if valid > 0 {
                    if let Ok(text) = std::str::from_utf8(&buffer[..valid]) {
                        out.push_str(text);
                    }
                }
                match error.error_len() {
                    Some(invalid_len) => {
                        out.push('\u{FFFD}');
                        buffer.drain(..valid + invalid_len);
                    }
                    None => {
                        buffer.drain(..valid);
                        break;
                    }
                }
            }
        }
    }
    out
}

fn send_delta(channel: &Channel<ChatEvent>, text: &str) {
    if !text.is_empty() {
        let _ = channel.send(ChatEvent::Delta {
            text: text.to_string(),
        });
    }
}

fn process_sse_event(
    raw_event: &str,
    hostname: &str,
    channel: &Channel<ChatEvent>,
    finished: &mut bool,
    stream_error: &mut Option<String>,
) {
    if *finished || stream_error.is_some() {
        return;
    }

    let data_lines: Vec<&str> = raw_event
        .split('\n')
        .filter(|line| line.starts_with("data:"))
        .map(|line| line[5..].trim_start())
        .collect();
    if data_lines.is_empty() {
        return;
    }
    let raw = data_lines.join("\n").trim().to_string();
    if raw.is_empty() {
        return;
    }
    if raw == "[DONE]" {
        *finished = true;
        return;
    }
    let Ok(json) = serde_json::from_str::<Value>(&raw) else {
        return;
    };
    match extract_delta_from_chunk(&json) {
        Ok((text, _done)) => {
            if !text.is_empty() {
                send_delta(channel, &text);
            }
        }
        Err(message) => {
            *stream_error = Some(format!("Провайдер {hostname} прервал генерацию: {message}"));
            *finished = true;
        }
    }
}

async fn read_body_cancellable(
    response: reqwest::Response,
    token: &CancellationToken,
    timeout: Duration,
) -> Option<String> {
    tokio::select! {
        _ = token.cancelled() => None,
        result = tokio::time::timeout(timeout, response.text()) => match result {
            Ok(Ok(text)) => Some(text),
            _ => None,
        },
    }
}

async fn run_chat(
    payload: ChatPayload,
    channel: &Channel<ChatEvent>,
    token: &CancellationToken,
) -> Result<(), ProxyError> {
    let valid = validate_chat_payload(payload)?;
    let hostname = host_label(&valid.base_url);
    let target_url = format!("{}/chat/completions", valid.base_url);
    let client = build_client()?;

    let body = json!({
        "model": valid.model,
        "messages": valid.messages,
        "stream": true,
    });
    let request = apply_auth(client.post(&target_url), &valid.api_key, &valid.base_url)
        .header(reqwest::header::ACCEPT, "text/event-stream")
        .json(&body);

    let response = tokio::select! {
        _ = token.cancelled() => return Ok(()),
        result = tokio::time::timeout(CONNECT_TIMEOUT, request.send()) => {
            match result {
                Err(_) => {
                    return Err(ProxyError::new(
                        504,
                        format!("Превышено время ожидания ответа от {hostname}. Проверьте интернет-соединение и повторите попытку."),
                    ));
                }
                Ok(Err(error)) => {
                    return Err(ProxyError::new(502, network_error_message(&error, &hostname, false)));
                }
                Ok(Ok(response)) => response,
            }
        }
    };

    let status = response.status();
    if !status.is_success() {
        let raw = read_body_cancellable(response, token, BODY_TIMEOUT)
            .await
            .unwrap_or_default();
        if token.is_cancelled() {
            return Ok(());
        }
        return Err(ProxyError::new(
            status.as_u16(),
            friendly_provider_error(status.as_u16(), &raw, &hostname),
        ));
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    // Некоторые OpenAI-совместимые серверы игнорируют stream:true и возвращают обычный JSON.
    if !content_type.contains("text/event-stream") {
        let raw = match read_body_cancellable(response, token, BODY_TIMEOUT).await {
            Some(text) => text,
            None => {
                if token.is_cancelled() {
                    return Ok(());
                }
                return Err(ProxyError::new(
                    502,
                    format!("Не удалось прочитать ответ {hostname}."),
                ));
            }
        };
        let json: Value = match serde_json::from_str(&raw) {
            Ok(value) => value,
            Err(_) => {
                return Err(ProxyError::new(
                    502,
                    format!(
                        "Провайдер {hostname} вернул неожиданный ответ. Попробуйте другую модель или проверьте URL API."
                    ),
                ))
            }
        };
        match extract_message_from_json(&json) {
            Ok(content) => {
                send_delta(channel, &content);
                let _ = channel.send(ChatEvent::Done);
                Ok(())
            }
            Err(message) => Err(ProxyError::new(
                502,
                format!("Провайдер {hostname} вернул ошибку: {message}"),
            )),
        }
    } else {
        let mut stream = response.bytes_stream();
        let mut byte_buffer: Vec<u8> = Vec::new();
        let mut text_buffer = String::new();
        let mut finished = false;
        let mut stream_error: Option<String> = None;

        while !finished && stream_error.is_none() {
            let next_chunk = tokio::select! {
                _ = token.cancelled() => return Ok(()),
                chunk = stream.next() => chunk,
            };

            let chunk = match next_chunk {
                None => break,
                Some(Err(_error)) => {
                    if token.is_cancelled() {
                        return Ok(());
                    }
                    stream_error = Some(format!(
                        "Соединение с {hostname} прервалось во время ответа. Попробуйте ещё раз."
                    ));
                    break;
                }
                Some(Ok(bytes)) => bytes,
            };

            byte_buffer.extend_from_slice(&chunk);
            let decoded = drain_utf8(&mut byte_buffer).replace("\r\n", "\n");
            text_buffer.push_str(&decoded);

            while let Some(separator) = text_buffer.find("\n\n") {
                let mut raw_event: String = text_buffer.drain(..separator + 2).collect();
                raw_event.truncate(raw_event.len() - 2);
                process_sse_event(
                    &raw_event,
                    &hostname,
                    channel,
                    &mut finished,
                    &mut stream_error,
                );
                if finished || stream_error.is_some() {
                    break;
                }
            }
        }

        if !finished && stream_error.is_none() && !text_buffer.trim().is_empty() {
            let remainder = text_buffer.trim().to_string();
            process_sse_event(
                &remainder,
                &hostname,
                channel,
                &mut finished,
                &mut stream_error,
            );
        }

        if token.is_cancelled() {
            return Ok(());
        }
        if let Some(message) = stream_error {
            let _ = channel.send(ChatEvent::Error { message });
        } else {
            let _ = channel.send(ChatEvent::Done);
        }
        Ok(())
    }
}

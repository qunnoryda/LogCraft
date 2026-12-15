#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;

use tauri::window::Color;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const WINDOW_TITLE: &str = "LogCraft — диагностика логов Minecraft";
const DEFAULT_BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

fn main() {
    // Отдельный профиль WebView2 для автотестов и переносимого запуска.
    if let Ok(dir) = std::env::var("LOGCRAFT_USER_DATA") {
        let trimmed = dir.trim();
        if !trimmed.is_empty() {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", trimmed);
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .manage(ai::ChatState::default())
        .invoke_handler(tauri::generate_handler![
            ai::ai_models,
            ai::ai_chat_start,
            ai::ai_chat_abort,
            open_external
        ])
        .setup(|app| {
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title(WINDOW_TITLE)
                .inner_size(1440.0, 920.0)
                .min_inner_size(380.0, 600.0)
                .center()
                .resizable(true)
                .fullscreen(false)
                .visible(false)
                .background_color(Color(8, 13, 12, 255))
                .disable_drag_drop_handler();

            // Порт отладки включается только в автотестах через переменную окружения.
            if let Ok(port) = std::env::var("LOGCRAFT_DEBUG_PORT") {
                let port = port.trim();
                if !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
                    builder = builder.additional_browser_args(&format!(
                        "{DEFAULT_BROWSER_ARGS} --remote-debugging-port={port}"
                    ));
                }
            }

            let window = builder.build()?;
            if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../../build/icon.png")) {
                let _ = window.set_icon(icon);
            }
            let _ = window.show();
            let _ = window.set_focus();
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Не удалось запустить LogCraft");
}

/// Открывает внешнюю http(s)-ссылку в системном браузере.
#[tauri::command(rename_all = "snake_case")]
fn open_external(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Разрешены только http- и https-ссылки.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Ok(())
}

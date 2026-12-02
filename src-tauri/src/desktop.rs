use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::AppHandle;

pub struct DesktopState {
  pub minimize_to_tray: AtomicBool,
  #[allow(dead_code)]
  pub is_quitting: AtomicBool,
  #[allow(dead_code)]
  pub active_shortcut: Mutex<Option<String>>,
}

impl DesktopState {
  pub fn new() -> Self {
    Self {
      minimize_to_tray: AtomicBool::new(true),
      is_quitting: AtomicBool::new(false),
      active_shortcut: Mutex::new(None),
    }
  }
}

#[tauri::command]
pub fn set_minimize_to_tray(
  state: tauri::State<'_, DesktopState>,
  enabled: bool,
) -> Result<(), String> {
  state.minimize_to_tray.store(enabled, Ordering::SeqCst);
  Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod platform {
  use super::DesktopState;
  use std::sync::atomic::Ordering;
  use tauri::menu::{Menu, MenuItem};
  use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
  use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
  use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

  pub fn build_quick_note_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    WebviewWindowBuilder::new(
      app,
      "quick-note",
      WebviewUrl::App("index.html?window=quick-note".into()),
    )
    .title("AURA Quick Capture")
    .inner_size(460.0, 380.0)
    .min_inner_size(360.0, 280.0)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false)
    .center()
    .build()
  }

  pub fn show_quick_note(app: &AppHandle) -> Result<(), String> {
    let win = match app.get_webview_window("quick-note") {
      Some(existing) => existing,
      None => build_quick_note_window(app).map_err(|e| e.to_string())?,
    };
    let _ = win.center();
    let _ = win.show();
    let _ = win.unminimize();
    let _ = win.set_focus();
    Ok(())
  }

  pub fn toggle_quick_note(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("quick-note") {
      let visible = win.is_visible().unwrap_or(false);
      let focused = win.is_focused().unwrap_or(false);
      if visible && focused {
        let _ = win.hide();
        return;
      }
    }
    let _ = show_quick_note(app);
  }

  pub fn focus_main_window(app: &AppHandle) {
    if let Some(main_win) = app.get_webview_window("main") {
      let _ = main_win.show();
      let _ = main_win.unminimize();
      let _ = main_win.set_focus();
    }
  }

  pub fn attach_single_instance(
    builder: tauri::Builder<tauri::Wry>,
  ) -> tauri::Builder<tauri::Wry> {
    builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
      focus_main_window(app);
    }))
  }

  pub fn apply_shortcut(
    app: &AppHandle,
    state: &DesktopState,
    raw_shortcut: &str,
  ) -> Result<(), String> {
    let trimmed = raw_shortcut.trim();
    if trimmed.is_empty() {
      return Err("Shortcut cannot be empty".to_string());
    }
    let parsed: Shortcut = trimmed
      .parse()
      .map_err(|e| format!("Invalid shortcut syntax '{trimmed}': {e}"))?;

    let mut guard = state
      .active_shortcut
      .lock()
      .map_err(|_| "Failed to lock shortcut state".to_string())?;

    if let Some(prev_raw) = guard.as_ref() {
      if prev_raw.eq_ignore_ascii_case(trimmed) {
        return Ok(());
      }
      if let Ok(prev_sc) = prev_raw.parse::<Shortcut>() {
        let _ = app.global_shortcut().unregister(prev_sc);
      }
    }

    app
      .global_shortcut()
      .register(parsed)
      .map_err(|e| format!("Failed to register global shortcut '{trimmed}': {e}"))?;

    *guard = Some(trimmed.to_string());
    Ok(())
  }

  pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();

    // Register Global Shortcut plugin
    let _ = handle.plugin(
      tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app_handle, _shortcut, event| {
          if event.state == ShortcutState::Pressed {
            toggle_quick_note(app_handle);
          }
        })
        .build(),
    );

    // Pre-warm hidden secondary Quick Capture window
    if handle.get_webview_window("quick-note").is_none() {
      let _ = build_quick_note_window(handle);
    }

    // Bind default shortcut best-effort (never crash if already held by another app)
    if let Some(state) = handle.try_state::<DesktopState>() {
      let _ = apply_shortcut(handle, state.inner(), "CommandOrControl+Shift+Space");
    }

    // Build System Tray
    let quick_item = MenuItem::with_id(handle, "quick_note", "Quick Note", true, None::<&str>)?;
    let open_item = MenuItem::with_id(handle, "open_main", "Open AURA", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(handle, "quit_app", "Quit AURA", true, None::<&str>)?;
    let menu = Menu::with_items(handle, &[&quick_item, &open_item, &quit_item])?;

    let mut tray_builder = TrayIconBuilder::with_id("aura-tray")
      .menu(&menu)
      .tooltip("AURA - The Productivity Suite")
      .on_menu_event(|app_handle, event| match event.id.as_ref() {
        "quick_note" => {
          let _ = show_quick_note(app_handle);
        }
        "open_main" => {
          focus_main_window(app_handle);
        }
        "quit_app" => {
          if let Some(state) = app_handle.try_state::<DesktopState>() {
            state.is_quitting.store(true, Ordering::SeqCst);
          }
          app_handle.exit(0);
        }
        _ => {}
      })
      .on_tray_icon_event(|tray, event| {
        if let TrayIconEvent::Click {
          button: MouseButton::Left,
          button_state: MouseButtonState::Up,
          ..
        } = event
        {
          focus_main_window(tray.app_handle());
        }
      });

    if let Some(icon) = app.default_window_icon() {
      tray_builder = tray_builder.icon(icon.clone());
    }
    let _ = tray_builder.build(handle);

    Ok(())
  }

  pub fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
      let app_handle = window.app_handle();
      if let Some(state) = app_handle.try_state::<DesktopState>() {
        if state.is_quitting.load(Ordering::SeqCst) {
          return;
        }
        let label = window.label();
        if label == "quick-note" {
          // Guard #2: Never destroy pre-warmed quick-note window on close; hide instead.
          api.prevent_close();
          let _ = window.hide();
        } else if label == "main" && state.minimize_to_tray.load(Ordering::SeqCst) {
          api.prevent_close();
          let _ = window.hide();
        }
      }
    }
  }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub use platform::{attach_single_instance, handle_window_event, setup as setup_desktop};

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn attach_single_instance(
  builder: tauri::Builder<tauri::Wry>,
) -> tauri::Builder<tauri::Wry> {
  builder
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn setup_desktop(_app: &tauri::App) -> tauri::Result<()> {
  Ok(())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn handle_window_event(_window: &tauri::Window, _event: &tauri::WindowEvent) {}

#[tauri::command]
pub fn update_quick_note_shortcut(
  app: AppHandle,
  state: tauri::State<'_, DesktopState>,
  shortcut: String,
) -> Result<(), String> {
  #[cfg(not(any(target_os = "android", target_os = "ios")))]
  {
    platform::apply_shortcut(&app, state.inner(), &shortcut)
  }
  #[cfg(any(target_os = "android", target_os = "ios"))]
  {
    let _ = (app, state, shortcut);
    Ok(())
  }
}

#[tauri::command]
pub fn show_quick_note_window(app: AppHandle) -> Result<(), String> {
  #[cfg(not(any(target_os = "android", target_os = "ios")))]
  {
    platform::show_quick_note(&app)
  }
  #[cfg(any(target_os = "android", target_os = "ios"))]
  {
    let _ = app;
    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn desktop_state_defaults_and_toggles() {
    let state = DesktopState::new();
    assert!(state.minimize_to_tray.load(Ordering::SeqCst));
    assert!(!state.is_quitting.load(Ordering::SeqCst));
    state.minimize_to_tray.store(false, Ordering::SeqCst);
    assert!(!state.minimize_to_tray.load(Ordering::SeqCst));
  }
}

mod desktop;
mod migration;
mod oauth;
mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = desktop::attach_single_instance(tauri::Builder::default());
  builder
    .manage(vault::VaultWatcherState::new())
    .manage(desktop::DesktopState::new())
    .plugin(tauri_plugin_sql::Builder::default().build())
    .on_window_event(|window, event| {
      desktop::handle_window_event(window, event);
    })
    .setup(|app| {
      if cfg!(debug_assertions) {
        let _ = app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        );
      }
      desktop::setup_desktop(app)?;
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      vault::vault_scan,
      vault::vault_read,
      vault::vault_write_atomic,
      vault::vault_write_binary,
      vault::vault_read_binary,
      vault::vault_delete,
      vault::vault_create_folder,
      vault::vault_delete_folder,
      vault::vault_rename,
      vault::vault_search,
      vault::vault_watch_start,
      vault::vault_watch_stop,
      desktop::set_minimize_to_tray,
      desktop::update_quick_note_shortcut,
      desktop::show_quick_note_window,
      oauth::start_oauth_loopback,
      oauth::open_url_in_browser,
      migration::write_migration_snapshot,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

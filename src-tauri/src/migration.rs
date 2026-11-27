use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn validate_snapshot_filename(filename: &str) -> Result<(), String> {
    if filename.is_empty() {
        return Err("Snapshot filename cannot be empty".to_string());
    }
    if filename.starts_with('.') {
        return Err("Snapshot filename cannot start with '.'".to_string());
    }
    if filename.contains("..")
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains(':')
        || filename.contains('\0')
    {
        return Err(format!(
            "Invalid snapshot filename '{}': path separators or traversal characters are forbidden",
            filename
        ));
    }
    if !filename.ends_with(".json") {
        return Err(format!(
            "Invalid snapshot filename '{}': must end with .json",
            filename
        ));
    }
    Ok(())
}

pub fn write_snapshot_atomic_to_dir(
    base_dir: &Path,
    filename: &str,
    payload: &str,
) -> Result<PathBuf, String> {
    validate_snapshot_filename(filename)?;

    if payload.trim().is_empty() {
        return Err("Migration snapshot payload cannot be empty".to_string());
    }

    serde_json::from_str::<serde_json::Value>(payload)
        .map_err(|e| format!("Invalid JSON in migration snapshot payload: {}", e))?;

    let backups_dir = base_dir.join("backups");
    fs::create_dir_all(&backups_dir)
        .map_err(|e| format!("Failed to create backups directory: {}", e))?;

    let final_path = backups_dir.join(filename);
    let tmp_path = backups_dir.join(format!(".{}.aura-tmp", filename));

    let write_res: Result<(), String> = (|| {
        let mut file = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp snapshot file: {}", e))?;
        file.write_all(payload.as_bytes())
            .map_err(|e| format!("Failed to write temp snapshot file: {}", e))?;
        file.flush()
            .map_err(|e| format!("Failed to flush temp snapshot file: {}", e))?;
        file.sync_all()
            .map_err(|e| format!("Failed to fsync temp snapshot file: {}", e))?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    if let Err(err) = fs::rename(&tmp_path, &final_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed to finalize atomic snapshot rename: {}", err));
    }

    let meta = fs::metadata(&final_path)
        .map_err(|e| format!("Failed to stat finalized snapshot file: {}", e))?;
    if meta.len() != payload.len() as u64 {
        return Err(format!(
            "Snapshot size verification failed: expected {} bytes, got {} bytes",
            payload.len(),
            meta.len()
        ));
    }

    Ok(final_path)
}

#[tauri::command]
pub fn write_migration_snapshot(
    app: AppHandle,
    filename: String,
    payload: String,
) -> Result<String, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {}", e))?;
    let path = write_snapshot_atomic_to_dir(&app_data_dir, &filename, &payload)?;
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TempTestDir {
        path: PathBuf,
    }

    impl TempTestDir {
        fn new(label: &str) -> Self {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos();
            let dir = std::env::temp_dir().join(format!(
                "aura_migration_test_{}_{}_{}",
                label,
                std::process::id(),
                nanos
            ));
            fs::create_dir_all(&dir).expect("create temp test dir");
            Self { path: dir }
        }
    }

    impl Drop for TempTestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn valid_snapshot_writes_atomically_to_backups_dir() {
        let temp = TempTestDir::new("valid");
        let payload = r#"{"schemaVersion":2,"structuredKeys":{"task-storage":"{}"}}"#;
        let filename = "pre-sqlite-migration-2026-11-26T12-00-00Z.json";

        let written_path =
            write_snapshot_atomic_to_dir(&temp.path, filename, payload).expect("snapshot write");

        assert_eq!(written_path, temp.path.join("backups").join(filename));
        assert!(written_path.exists());

        let contents = fs::read_to_string(&written_path).expect("read written snapshot");
        assert_eq!(contents, payload);

        let tmp_path = temp
            .path
            .join("backups")
            .join(format!(".{}.aura-tmp", filename));
        assert!(!tmp_path.exists(), "temporary file must not remain after rename");
    }

    #[test]
    fn rejects_path_traversal_and_invalid_filenames() {
        let temp = TempTestDir::new("traversal");
        let payload = r#"{"ok":true}"#;

        let invalid_names = [
            "",
            "../evil.json",
            "..\\evil.json",
            "sub/evil.json",
            "sub\\evil.json",
            "C:evil.json",
            "bad.txt",
            ".hidden.json",
            "bad\0name.json",
        ];

        for name in invalid_names {
            let res = write_snapshot_atomic_to_dir(&temp.path, name, payload);
            assert!(res.is_err(), "expected filename '{}' to be rejected", name);
        }

        assert!(
            !temp.path.join("backups").exists(),
            "backups dir should not be created when filename is invalid"
        );
    }

    #[test]
    fn rejects_invalid_or_empty_json_without_creating_files() {
        let temp = TempTestDir::new("invalid_json");

        let res_empty = write_snapshot_atomic_to_dir(&temp.path, "snap.json", "   ");
        assert!(res_empty.is_err());

        let res_malformed = write_snapshot_atomic_to_dir(&temp.path, "snap.json", "{not-json");
        assert!(res_malformed.is_err());

        assert!(
            !temp.path.join("backups").exists(),
            "backups dir should not be created when payload is invalid JSON"
        );
    }
}

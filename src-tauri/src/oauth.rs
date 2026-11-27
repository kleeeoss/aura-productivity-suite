use std::io::{Read, Write};
use std::net::TcpListener;
use std::time::{Duration, Instant};

#[tauri::command]
pub async fn start_oauth_loopback(port: u16) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let listener = TcpListener::bind(("127.0.0.1", port))
            .map_err(|e| format!("Failed to bind loopback TCP server on 127.0.0.1:{}: {}", port, e))?;

        // 120-second timeout for the user to complete sign-in
        let timeout = Duration::from_secs(120);
        let start_time = Instant::now();

        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Failed to set nonblocking mode: {}", e))?;

        loop {
            if start_time.elapsed() > timeout {
                return Err("Authentication loopback timed out after 120 seconds".to_string());
            }

            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buffer = [0u8; 4096];
                    let bytes_read = stream.read(&mut buffer).unwrap_or(0);
                    let request = String::from_utf8_lossy(&buffer[..bytes_read]);

                    if let Some(first_line) = request.lines().next() {
                        if first_line.starts_with("GET ") {
                            let path = first_line.split_whitespace().nth(1).unwrap_or("");
                            if let Some(query_idx) = path.find('?') {
                                let query = &path[query_idx + 1..];
                                let mut auth_code = None;
                                let mut error_msg = None;

                                for pair in query.split('&') {
                                    let mut parts = pair.splitn(2, '=');
                                    let key = parts.next().unwrap_or("");
                                    let val = parts.next().unwrap_or("");
                                    if key == "code" {
                                        auth_code = Some(val.to_string());
                                    } else if key == "error" {
                                        error_msg = Some(val.to_string());
                                    }
                                }

                                if let Some(code) = auth_code {
                                    let html_body = r#"<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>AURA - Authorization Successful</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .card { text-align: center; background: #1e293b; padding: 40px; border-radius: 16px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); max-width: 460px; border: 1px solid #334155; }
    h2 { margin: 0 0 12px; color: #10b981; font-size: 1.5rem; }
    p { color: #94a3b8; font-size: 0.95rem; line-height: 1.5; margin: 0 0 20px; }
    .logo { font-size: 40px; margin-bottom: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">✨</div>
    <h2>Authorization Successful!</h2>
    <p>AURA has connected to your Google account.<br>You may safely close this browser tab and return to the application.</p>
  </div>
</body>
</html>"#;
                                    let response = format!(
                                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                        html_body.len(),
                                        html_body
                                    );
                                    let _ = stream.write_all(response.as_bytes());
                                    let _ = stream.flush();
                                    return Ok(code);
                                } else if let Some(err) = error_msg {
                                    let html_body = format!(
                                        r#"<!DOCTYPE html><html><body style="font-family:sans-serif;background:#0f172a;color:#f8fafc;text-align:center;padding:50px;"><h2>Authorization Error: {}</h2><p>You can close this tab and return to AURA.</p></body></html>"#,
                                        err
                                    );
                                    let response = format!(
                                        "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                        html_body.len(),
                                        html_body
                                    );
                                    let _ = stream.write_all(response.as_bytes());
                                    let _ = stream.flush();
                                    return Err(format!("OAuth error from Google: {}", err));
                                }
                            }
                        }
                    }
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(100));
                }
                Err(e) => {
                    return Err(format!("TCP accept error: {}", e));
                }
            }
        }
    })
    .await
    .map_err(|e| format!("Task execution failed: {}", e))?
}

#[tauri::command]
pub fn open_url_in_browser(url: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| format!("Failed to open system browser: {}", e))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open system browser: {}", e))?;
        Ok(())
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open system browser: {}", e))?;
        Ok(())
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        let _ = url;
        Err("Unsupported operating system for opening browser".to_string())
    }
}

//! Pluggable storage drivers for external Cloud Sync:
//! - Google Drive REST API v3 (OAuth 2.0 Loopback + PKCE, automatic token refresh)
//! - S3-Compatible Object Storage (Cloudflare R2, AWS S3, Backblaze B2, Wasabi, MinIO via AWS SigV4)
//! - WebDAV (Nextcloud, Synology NAS, Koofr, OwnCloud, Yandex Disk)
//! - Local Cloud Folder (Google Drive Desktop, OneDrive, Dropbox, iCloud Drive, LAN NAS)

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use anyhow::{bail, Context, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use hmac::{Hmac, Mac};
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use super::{CloudProviderKind, CloudSyncConfig};

const GDRIVE_FOLDER_NAME: &str = "LPBrowser Cloud Sync";
const HTTP_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CloudProbeInfo {
    pub ok: bool,
    pub provider_label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub used_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_bytes: Option<u64>,
}

fn http_client() -> Result<reqwest::Client> {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    if let Some(c) = CLIENT.get() {
        return Ok(c.clone());
    }
    let c = reqwest::Client::builder()
        .timeout(HTTP_TIMEOUT)
        .connect_timeout(Duration::from_secs(12))
        .user_agent("LPBrowser-CloudSync/2.1.9")
        .build()
        .context("build cloud sync HTTP client")?;
    let _ = CLIENT.set(c.clone());
    Ok(c)
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn hex_lower(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut s, "{b:02x}");
    }
    s
}

fn sha256_hex(data: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(data);
    hex_lower(&h.finalize())
}

// ============================================================================
// Unified Object Store Dispatch & Key Validation
// ============================================================================

/// Strictly validate cloud vault object keys before passing them to any storage
/// driver (LocalFolder, WebDAV, S3, Google Drive). Blocks path traversal (`../`),
/// absolute paths, Drive query injection, and control characters.
pub(crate) fn validate_object_key(key: &str) -> Result<()> {
    if key == "lpbrowser-index.lpb" {
        return Ok(());
    }
    let body = key
        .strip_prefix("sess-")
        .or_else(|| key.strip_prefix("pkg-"))
        .and_then(|rest| rest.strip_suffix(".lpb"));
    let Some(stem) = body else {
        bail!("cloud_sync_invalid_key: Invalid cloud vault object key");
    };
    if stem.is_empty()
        || stem.len() > 64
        || !stem
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        bail!("cloud_sync_invalid_key: Invalid cloud vault object key");
    }
    Ok(())
}

pub async fn get_object(cfg: &mut CloudSyncConfig, key: &str) -> Result<Option<Vec<u8>>> {
    validate_object_key(key)?;
    match cfg.provider {
        CloudProviderKind::LpbrowserCloud => bail!("LPBrowser Cloud uses native /me endpoints"),
        CloudProviderKind::GoogleDrive => gdrive_get(cfg, key).await,
        CloudProviderKind::S3 => s3_get(cfg, key).await,
        CloudProviderKind::WebDav => webdav_get(cfg, key).await,
        CloudProviderKind::LocalFolder => folder_get(cfg, key),
    }
}

pub async fn put_object(cfg: &mut CloudSyncConfig, key: &str, data: Vec<u8>) -> Result<()> {
    validate_object_key(key)?;
    match cfg.provider {
        CloudProviderKind::LpbrowserCloud => bail!("LPBrowser Cloud uses native /me endpoints"),
        CloudProviderKind::GoogleDrive => gdrive_put(cfg, key, data).await,
        CloudProviderKind::S3 => s3_put(cfg, key, data).await,
        CloudProviderKind::WebDav => webdav_put(cfg, key, data).await,
        CloudProviderKind::LocalFolder => folder_put(cfg, key, &data),
    }
}

pub async fn delete_object(cfg: &mut CloudSyncConfig, key: &str) -> Result<()> {
    validate_object_key(key)?;
    match cfg.provider {
        CloudProviderKind::LpbrowserCloud => bail!("LPBrowser Cloud uses native /me endpoints"),
        CloudProviderKind::GoogleDrive => gdrive_delete(cfg, key).await,
        CloudProviderKind::S3 => s3_delete(cfg, key).await,
        CloudProviderKind::WebDav => webdav_delete(cfg, key).await,
        CloudProviderKind::LocalFolder => folder_delete(cfg, key),
    }
}

pub async fn probe_connection(cfg: &mut CloudSyncConfig) -> Result<CloudProbeInfo> {
    match cfg.provider {
        CloudProviderKind::LpbrowserCloud => Ok(CloudProbeInfo {
            ok: true,
            provider_label: "LPBrowser Cloud".into(),
            account_label: Some(crate::account::DEFAULT_SERVER_URL.into()),
            used_bytes: None,
            total_bytes: None,
        }),
        CloudProviderKind::GoogleDrive => gdrive_probe(cfg).await,
        CloudProviderKind::S3 => s3_probe(cfg).await,
        CloudProviderKind::WebDav => webdav_probe(cfg).await,
        CloudProviderKind::LocalFolder => folder_probe(cfg),
    }
}

// ============================================================================
// 1. Google Drive OAuth 2.0 Loopback + PKCE + Drive REST API v3
// ============================================================================

#[derive(Default)]
struct GdriveIdCache {
    folder_id_by_email: HashMap<String, String>,
    file_id_by_key: HashMap<(String, String), String>,
}

fn gdrive_cache() -> &'static Mutex<GdriveIdCache> {
    static CACHE: OnceLock<Mutex<GdriveIdCache>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(GdriveIdCache::default()))
}

pub fn clear_gdrive_cache() {
    if let Ok(mut g) = gdrive_cache().lock() {
        *g = GdriveIdCache::default();
    }
}

#[derive(Deserialize)]
struct ServerOAuthConfig {
    #[serde(default)]
    configured: bool,
    #[serde(default)]
    client_id: String,
}

#[derive(Deserialize)]
struct TokenResponse {
    #[serde(default)]
    access_token: String,
    #[serde(default)]
    refresh_token: String,
    #[serde(default)]
    expires_in: u64,
}

/// Resolve Google OAuth Client ID: prefers user's custom Client ID if provided,
/// otherwise queries `GET /oauth/google/config` on the authenticated LPBrowser server.
async fn resolve_google_oauth_client(
    cfg: &CloudSyncConfig,
) -> Result<(String, Option<String>, bool)> {
    let custom_id = cfg.google_custom_client_id.trim();
    if !custom_id.is_empty() {
        let sec = cfg
            .google_custom_client_secret
            .trim()
            .to_string();
        return Ok((
            custom_id.to_string(),
            (!sec.is_empty()).then_some(sec),
            false,
        ));
    }

    if let Some((srv, tok)) = crate::account::active_server_and_token() {
        let client = http_client()?;
        let url = format!("{}/oauth/google/config", srv.trim_end_matches('/'));
        if let Ok(resp) = client
            .get(&url)
            .header("Authorization", format!("Bearer {tok}"))
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(info) = resp.json::<ServerOAuthConfig>().await {
                    if info.configured && !info.client_id.trim().is_empty() {
                        return Ok((info.client_id.trim().to_string(), None, true));
                    }
                }
            }
        }
    }

    bail!(
        "Chưa có Google OAuth Client ID. Quản trị viên có thể nhập Client ID/Secret một lần trên cổng quản trị browser.phamlam.io.vn (mục Tài khoản Admin), hoặc bạn mở phần “Tùy chỉnh Google OAuth Client ID riêng” bên dưới để dán Client ID Desktop App từ Google Cloud Console."
    )
}

/// Launch the browser-based Google OAuth 2.0 Loopback + PKCE flow, wait for consent,
/// store tokens + Google account profile in `cfg`, and verify Drive folder access.
pub async fn google_oauth_connect(cfg: &mut CloudSyncConfig) -> Result<CloudProbeInfo> {
    let (client_id, client_secret, use_server_proxy) = resolve_google_oauth_client(cfg).await?;

    let rng = SystemRandom::new();
    let mut verifier_raw = [0u8; 48];
    let mut state_raw = [0u8; 18];
    rng.fill(&mut verifier_raw)
        .map_err(|_| anyhow::anyhow!("RNG error"))?;
    rng.fill(&mut state_raw)
        .map_err(|_| anyhow::anyhow!("RNG error"))?;

    let code_verifier = URL_SAFE_NO_PAD.encode(verifier_raw);
    let mut challenge_hasher = Sha256::new();
    challenge_hasher.update(code_verifier.as_bytes());
    let code_challenge = URL_SAFE_NO_PAD.encode(challenge_hasher.finalize());
    let expected_state = URL_SAFE_NO_PAD.encode(state_raw);

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .context("Không thể mở cổng callback cục bộ cho Google OAuth")?;
    let port = listener.local_addr()?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}/oauth2callback");

    let mut auth_url = url::Url::parse("https://accounts.google.com/o/oauth2/v2/auth")?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "https://www.googleapis.com/auth/drive.file email profile")
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("code_challenge", &code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &expected_state);

    tauri_plugin_opener::open_url(auth_url.as_str(), None::<&str>)
        .context("Không thể mở trình duyệt để đăng nhập Google")?;

    // Wait up to 180s for the OAuth redirect callback
    let code = tokio::time::timeout(Duration::from_secs(180), async {
        loop {
            let (mut stream, _) = listener.accept().await?;
            let mut buf = vec![0u8; 8192];
            let n = stream.read(&mut buf).await.unwrap_or(0);
            if n == 0 {
                continue;
            }
            let req_line = String::from_utf8_lossy(&buf[..n])
                .lines()
                .next()
                .unwrap_or("")
                .to_string();
            let path_part = req_line.split_whitespace().nth(1).unwrap_or("/");
            if !path_part.starts_with("/oauth2callback") {
                let _ = stream
                    .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    .await;
                continue;
            }
            let parsed = url::Url::parse(&format!("http://127.0.0.1{path_part}"))?;
            let params: HashMap<String, String> = parsed.query_pairs().into_owned().collect();

            let got_state = params.get("state").map(String::as_str).unwrap_or("");
            if got_state != expected_state {
                // Ignore stray or spoofed localhost requests instead of aborting the live OAuth flow.
                let html = oauth_callback_html(
                    false,
                    "Xác thực OAuth không hợp lệ",
                    "Mã phiên (state) không khớp. Vui lòng hoàn tất đăng nhập từ cửa sổ trình duyệt LPBrowser đã mở.",
                );
                let _ = write_http_html(&mut stream, 400, &html).await;
                continue;
            }

            if let Some(err) = params.get("error") {
                let safe_err: String = err
                    .chars()
                    .take(64)
                    .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
                    .collect();
                let html = oauth_callback_html(
                    false,
                    "Đăng nhập Google Drive đã bị hủy",
                    &format!("Google trả về: {safe_err}. Bạn có thể đóng tab này và thử lại trong LPBrowser."),
                );
                let _ = write_http_html(&mut stream, 400, &html).await;
                bail!("Đăng nhập Google Drive thất bại hoặc bị từ chối ({safe_err})");
            }

            let got_code = params.get("code").cloned().unwrap_or_default();
            if got_code.is_empty() {
                let html = oauth_callback_html(
                    false,
                    "Xác thực OAuth không hợp lệ",
                    "Thiếu mã xác thực (code). Vui lòng thử lại từ LPBrowser.",
                );
                let _ = write_http_html(&mut stream, 400, &html).await;
                continue;
            }

            let html = oauth_callback_html(
                true,
                "Đã kết nối Google Drive thành công!",
                "LPBrowser đang đồng bộ kho lưu trữ mã hóa AES-256 của bạn. Bạn có thể đóng tab trình duyệt này.",
            );
            let _ = write_http_html(&mut stream, 200, &html).await;
            return Ok::<String, anyhow::Error>(got_code);
        }
    })
    .await
    .map_err(|_| anyhow::anyhow!("Hết thời gian chờ đăng nhập Google (3 phút) — vui lòng thử lại"))??;

    // Exchange authorization code for access_token + refresh_token
    let client = http_client()?;
    let tok: TokenResponse = if use_server_proxy {
        let (srv, acct_tok) = crate::account::active_server_and_token()
            .ok_or_else(|| anyhow::anyhow!("Vui lòng đăng nhập tài khoản LPBrowser trước"))?;
        let resp = client
            .post(format!("{}/oauth/google/exchange", srv.trim_end_matches('/')))
            .header("Authorization", format!("Bearer {acct_tok}"))
            .json(&json!({
                "code": code,
                "redirect_uri": redirect_uri,
                "code_verifier": code_verifier,
            }))
            .send()
            .await
            .context("Không thể kết nối máy chủ để đổi mã OAuth Google")?;
        if !resp.status().is_success() {
            let txt = resp.text().await.unwrap_or_default();
            bail!("Đổi mã OAuth Google thất bại: {txt}");
        }
        resp.json().await.context("Phản hồi token Google không hợp lệ")?
    } else {
        let mut form: Vec<(&str, &str)> = vec![
            ("client_id", &client_id),
            ("code", &code),
            ("redirect_uri", &redirect_uri),
            ("grant_type", "authorization_code"),
            ("code_verifier", &code_verifier),
        ];
        if let Some(ref sec) = client_secret {
            form.push(("client_secret", sec));
        }
        let resp = client
            .post("https://oauth2.googleapis.com/token")
            .form(&form)
            .send()
            .await
            .context("Không thể kết nối oauth2.googleapis.com")?;
        if !resp.status().is_success() {
            let txt = resp.text().await.unwrap_or_default();
            bail!("Google từ chối cấp token OAuth: {txt}");
        }
        resp.json().await.context("Phản hồi token Google không hợp lệ")?
    };

    if tok.access_token.is_empty() {
        bail!("Google không trả về access_token");
    }

    clear_gdrive_cache();
    cfg.google_access_token = tok.access_token;
    if !tok.refresh_token.is_empty() {
        cfg.google_refresh_token = tok.refresh_token;
    }
    cfg.google_token_expires_at = now_secs() + tok.expires_in.max(60);
    cfg.google_auth_via_server = use_server_proxy;
    cfg.google_folder_id.clear();

    let info = gdrive_probe(cfg).await?;
    let _ = ensure_gdrive_folder(cfg).await?;
    Ok(info)
}

async fn write_http_html(
    stream: &mut tokio::net::TcpStream,
    status: u16,
    html: &str,
) -> std::io::Result<()> {
    let reason = if status == 200 { "OK" } else { "Bad Request" };
    let head = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        html.len()
    );
    stream.write_all(head.as_bytes()).await?;
    stream.write_all(html.as_bytes()).await?;
    stream.flush().await
}

fn html_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c => out.push(c),
        }
    }
    out
}

fn oauth_callback_html(ok: bool, title: &str, message: &str) -> String {
    let accent = if ok { "#10b981" } else { "#ef4444" };
    let badge = if ok { "✓ Kết nối hoàn tất" } else { "✕ Kết nối chưa hoàn tất" };
    let safe_title = html_escape(title);
    let safe_message = html_escape(message);
    format!(
        r#"<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>{safe_title}</title>
<style>
body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1120;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}}
.card{{max-width:440px;padding:32px;border-radius:16px;background:#111c33;border:1px solid rgba(148,163,184,.18);box-shadow:0 20px 50px rgba(0,0,0,.45);text-align:center;}}
.pill{{display:inline-block;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;background:{accent}22;color:{accent};border:1px solid {accent}55;margin-bottom:14px;}}
h1{{margin:0 0 10px;font-size:20px;}}
p{{margin:0;color:#94a3b8;font-size:14px;line-height:1.55;}}
</style></head><body><div class="card"><div class="pill">{badge}</div><h1>{safe_title}</h1><p>{safe_message}</p></div></body></html>"#
    )
}

async fn ensure_gdrive_token(cfg: &mut CloudSyncConfig) -> Result<String> {
    if cfg.google_access_token.is_empty() && cfg.google_refresh_token.is_empty() {
        bail!("Chưa đăng nhập Google Drive — vui lòng bấm “Kết nối Google Drive” trong Cài đặt › Đồng bộ.");
    }
    if !cfg.google_access_token.is_empty() && now_secs() + 90 < cfg.google_token_expires_at {
        return Ok(cfg.google_access_token.clone());
    }
    if cfg.google_refresh_token.is_empty() {
        if !cfg.google_access_token.is_empty() {
            return Ok(cfg.google_access_token.clone());
        }
        bail!("Phiên Google Drive đã hết hạn — vui lòng bấm “Kết nối lại Google Drive”.");
    }

    let client = http_client()?;
    let tok: TokenResponse = if cfg.google_auth_via_server && cfg.google_custom_client_id.trim().is_empty() {
        let (srv, acct_tok) = crate::account::active_server_and_token()
            .ok_or_else(|| anyhow::anyhow!("Chưa đăng nhập tài khoản LPBrowser"))?;
        let resp = client
            .post(format!("{}/oauth/google/refresh", srv.trim_end_matches('/')))
            .header("Authorization", format!("Bearer {acct_tok}"))
            .json(&json!({ "refresh_token": cfg.google_refresh_token }))
            .send()
            .await
            .context("Không thể làm mới token Google qua máy chủ")?;
        if !resp.status().is_success() {
            let txt = resp.text().await.unwrap_or_default();
            bail!("Không thể làm mới phiên Google Drive ({txt}) — vui lòng kết nối lại.");
        }
        resp.json().await?
    } else {
        let (client_id, client_secret, _) = resolve_google_oauth_client(cfg).await?;
        let refresh_copy = cfg.google_refresh_token.clone();
        let mut form: Vec<(&str, &str)> = vec![
            ("client_id", &client_id),
            ("refresh_token", &refresh_copy),
            ("grant_type", "refresh_token"),
        ];
        if let Some(ref sec) = client_secret {
            form.push(("client_secret", sec));
        }
        let resp = client
            .post("https://oauth2.googleapis.com/token")
            .form(&form)
            .send()
            .await
            .context("Không thể kết nối oauth2.googleapis.com để làm mới token")?;
        if !resp.status().is_success() {
            let txt = resp.text().await.unwrap_or_default();
            bail!("Phiên Google Drive đã hết hiệu lực ({txt}) — vui lòng bấm Kết nối lại.");
        }
        resp.json().await?
    };

    if tok.access_token.is_empty() {
        bail!("Google không cấp lại access_token");
    }
    cfg.google_access_token = tok.access_token.clone();
    cfg.google_token_expires_at = now_secs() + tok.expires_in.max(60);
    let _ = super::save_config_quiet(cfg);
    Ok(tok.access_token)
}

async fn gdrive_probe(cfg: &mut CloudSyncConfig) -> Result<CloudProbeInfo> {
    let token = ensure_gdrive_token(cfg).await?;
    let client = http_client()?;
    let resp = client
        .get("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress),storageQuota(limit,usage)")
        .bearer_auth(&token)
        .send()
        .await
        .context("Không thể kết nối Google Drive API")?;
    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        bail!("Google Drive API trả lỗi: {txt}");
    }
    let body: Value = resp.json().await?;
    let email = body
        .pointer("/user/emailAddress")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let name = body
        .pointer("/user/displayName")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let used = body
        .pointer("/storageQuota/usage")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<u64>().ok());
    let limit = body
        .pointer("/storageQuota/limit")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<u64>().ok());

    if !email.is_empty() && cfg.google_email != email {
        cfg.google_email = email.clone();
        let _ = super::save_config_quiet(cfg);
    }
    let label = match (name.is_empty(), email.is_empty()) {
        (false, false) => Some(format!("{name} ({email})")),
        (true, false) => Some(email),
        _ => None,
    };
    Ok(CloudProbeInfo {
        ok: true,
        provider_label: "Google Drive".into(),
        account_label: label,
        used_bytes: used,
        total_bytes: limit,
    })
}

async fn ensure_gdrive_folder(cfg: &mut CloudSyncConfig) -> Result<String> {
    if !cfg.google_folder_id.trim().is_empty() {
        return Ok(cfg.google_folder_id.clone());
    }
    let cache_key = cfg.google_email.clone();
    if !cache_key.is_empty() {
        if let Ok(g) = gdrive_cache().lock() {
            if let Some(id) = g.folder_id_by_email.get(&cache_key) {
                cfg.google_folder_id = id.clone();
                return Ok(id.clone());
            }
        }
    }

    let token = ensure_gdrive_token(cfg).await?;
    let client = http_client()?;
    let q = format!(
        "name = '{}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
        GDRIVE_FOLDER_NAME.replace('\'', "\\'")
    );
    let mut list_url = url::Url::parse("https://www.googleapis.com/drive/v3/files")?;
    list_url
        .query_pairs_mut()
        .append_pair("q", &q)
        .append_pair("spaces", "drive")
        .append_pair("fields", "files(id,name)")
        .append_pair("pageSize", "1");

    let resp = client.get(list_url).bearer_auth(&token).send().await?;
    if resp.status().is_success() {
        let v: Value = resp.json().await?;
        if let Some(id) = v
            .get("files")
            .and_then(Value::as_array)
            .and_then(|a| a.first())
            .and_then(|f| f.get("id"))
            .and_then(Value::as_str)
        {
            cfg.google_folder_id = id.to_string();
            let _ = super::save_config_quiet(cfg);
            if !cache_key.is_empty() {
                if let Ok(mut g) = gdrive_cache().lock() {
                    g.folder_id_by_email.insert(cache_key, id.to_string());
                }
            }
            return Ok(id.to_string());
        }
    }

    // Create folder if not found
    let create_resp = client
        .post("https://www.googleapis.com/drive/v3/files?fields=id")
        .bearer_auth(&token)
        .json(&json!({
            "name": GDRIVE_FOLDER_NAME,
            "mimeType": "application/vnd.google-apps.folder",
        }))
        .send()
        .await
        .context("Không thể tạo thư mục LPBrowser Cloud Sync trên Google Drive")?;
    if !create_resp.status().is_success() {
        let txt = create_resp.text().await.unwrap_or_default();
        bail!("Tạo thư mục Google Drive thất bại: {txt}");
    }
    let created: Value = create_resp.json().await?;
    let folder_id = created
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow::anyhow!("Google Drive không trả về folder id"))?
        .to_string();

    cfg.google_folder_id = folder_id.clone();
    let _ = super::save_config_quiet(cfg);
    if !cache_key.is_empty() {
        if let Ok(mut g) = gdrive_cache().lock() {
            g.folder_id_by_email.insert(cache_key, folder_id.clone());
        }
    }
    Ok(folder_id)
}

async fn gdrive_find_file_id(
    cfg: &mut CloudSyncConfig,
    folder_id: &str,
    key: &str,
) -> Result<Option<String>> {
    if let Ok(g) = gdrive_cache().lock() {
        if let Some(fid) = g.file_id_by_key.get(&(folder_id.to_string(), key.to_string())) {
            return Ok(Some(fid.clone()));
        }
    }
    let token = ensure_gdrive_token(cfg).await?;
    let client = http_client()?;
    let safe_key = key.replace('\\', "\\\\").replace('\'', "\\'");
    let q = format!("name = '{safe_key}' and '{folder_id}' in parents and trashed = false");
    let mut url = url::Url::parse("https://www.googleapis.com/drive/v3/files")?;
    url.query_pairs_mut()
        .append_pair("q", &q)
        .append_pair("spaces", "drive")
        .append_pair("orderBy", "modifiedTime desc")
        .append_pair("fields", "files(id,name)")
        .append_pair("pageSize", "2");

    let resp = client.get(url).bearer_auth(&token).send().await?;
    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        bail!("Không thể truy vấn tệp trên Google Drive: {txt}");
    }
    let v: Value = resp.json().await?;
    let id = v
        .get("files")
        .and_then(Value::as_array)
        .and_then(|a| a.first())
        .and_then(|f| f.get("id"))
        .and_then(Value::as_str)
        .map(String::from);

    if let Some(ref fid) = id {
        if let Ok(mut g) = gdrive_cache().lock() {
            g.file_id_by_key
                .insert((folder_id.to_string(), key.to_string()), fid.clone());
        }
    }
    Ok(id)
}

async fn gdrive_get(cfg: &mut CloudSyncConfig, key: &str) -> Result<Option<Vec<u8>>> {
    let folder_id = ensure_gdrive_folder(cfg).await?;
    let Some(file_id) = gdrive_find_file_id(cfg, &folder_id, key).await? else {
        return Ok(None);
    };
    let token = ensure_gdrive_token(cfg).await?;
    let client = http_client()?;
    let url = format!("https://www.googleapis.com/drive/v3/files/{file_id}?alt=media");
    let resp = client.get(&url).bearer_auth(&token).send().await?;
    if resp.status().as_u16() == 404 {
        if let Ok(mut g) = gdrive_cache().lock() {
            g.file_id_by_key.remove(&(folder_id, key.to_string()));
        }
        return Ok(None);
    }
    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        bail!("Tải dữ liệu từ Google Drive thất bại: {txt}");
    }
    Ok(Some(resp.bytes().await?.to_vec()))
}

async fn gdrive_put(cfg: &mut CloudSyncConfig, key: &str, data: Vec<u8>) -> Result<()> {
    let folder_id = ensure_gdrive_folder(cfg).await?;
    let existing = gdrive_find_file_id(cfg, &folder_id, key).await?;
    let token = ensure_gdrive_token(cfg).await?;
    let client = http_client()?;

    if let Some(file_id) = existing {
        let url = format!(
            "https://www.googleapis.com/upload/drive/v3/files/{file_id}?uploadType=media&fields=id"
        );
        let resp = client
            .patch(&url)
            .bearer_auth(&token)
            .header("Content-Type", "application/octet-stream")
            .body(data.clone())
            .send()
            .await?;
        if resp.status().is_success() {
            return Ok(());
        }
        if resp.status().as_u16() != 404 {
            let txt = resp.text().await.unwrap_or_default();
            bail!("Cập nhật tệp lên Google Drive thất bại: {txt}");
        }
        if let Ok(mut g) = gdrive_cache().lock() {
            g.file_id_by_key
                .remove(&(folder_id.clone(), key.to_string()));
        }
    }

    // Multipart upload for new file
    let boundary = format!("lpb_sync_{}", uuid::Uuid::new_v4().simple());
    let meta_json = json!({
        "name": key,
        "parents": [folder_id],
    })
    .to_string();

    let mut body = Vec::with_capacity(meta_json.len() + data.len() + 256);
    body.extend_from_slice(format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta_json}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n").as_bytes());
    body.extend_from_slice(&data);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let resp = client
        .post("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id")
        .bearer_auth(&token)
        .header(
            "Content-Type",
            format!("multipart/related; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await?;
    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        bail!("Tải tệp mới lên Google Drive thất bại: {txt}");
    }
    let v: Value = resp.json().await?;
    if let Some(fid) = v.get("id").and_then(Value::as_str) {
        if let Ok(mut g) = gdrive_cache().lock() {
            g.file_id_by_key
                .insert((folder_id, key.to_string()), fid.to_string());
        }
    }
    Ok(())
}

async fn gdrive_delete(cfg: &mut CloudSyncConfig, key: &str) -> Result<()> {
    let folder_id = ensure_gdrive_folder(cfg).await?;
    let Some(file_id) = gdrive_find_file_id(cfg, &folder_id, key).await? else {
        return Ok(());
    };
    let token = ensure_gdrive_token(cfg).await?;
    let client = http_client()?;
    let url = format!("https://www.googleapis.com/drive/v3/files/{file_id}");
    let resp = client.delete(&url).bearer_auth(&token).send().await?;
    if let Ok(mut g) = gdrive_cache().lock() {
        g.file_id_by_key.remove(&(folder_id, key.to_string()));
    }
    if resp.status().is_success() || resp.status().as_u16() == 404 {
        return Ok(());
    }
    let txt = resp.text().await.unwrap_or_default();
    bail!("Xóa tệp trên Google Drive thất bại: {txt}")
}

// ============================================================================
// 2. S3-Compatible Driver (Cloudflare R2, AWS S3, Backblaze B2, MinIO, Wasabi)
// ============================================================================

type HmacSha256 = Hmac<Sha256>;

fn hmac_sha256(key: &[u8], data: &[u8]) -> [u8; 32] {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC accepts any key length");
    mac.update(data);
    mac.finalize().into_bytes().into()
}

fn s3_object_url(cfg: &CloudSyncConfig, key: Option<&str>) -> Result<url::Url> {
    let endpoint = cfg.s3_endpoint.trim().trim_end_matches('/');
    let bucket = cfg.s3_bucket.trim().trim_matches('/');
    if endpoint.is_empty() || bucket.is_empty() {
        bail!("Vui lòng nhập đầy đủ S3 Endpoint và Bucket");
    }
    if cfg.s3_access_key.trim().is_empty() || cfg.s3_secret_key.trim().is_empty() {
        bail!("Vui lòng nhập Access Key ID và Secret Access Key cho S3 / R2");
    }
    let prefix = cfg.s3_prefix.trim().trim_matches('/');
    let full = match (prefix.is_empty(), key) {
        (true, Some(k)) => format!("{endpoint}/{bucket}/{k}"),
        (false, Some(k)) => format!("{endpoint}/{bucket}/{prefix}/{k}"),
        (_, None) => format!("{endpoint}/{bucket}?max-keys=1"),
    };
    url::Url::parse(&full).context("S3 Endpoint URL không hợp lệ")
}

fn sign_s3_v4(
    method: &str,
    url: &url::Url,
    region: &str,
    access_key: &str,
    secret_key: &str,
    payload_hash: &str,
) -> Vec<(String, String)> {
    let now = chrono::Utc::now();
    let amz_date = now.format("%Y%m%dT%H%M%SZ").to_string();
    let date_stamp = now.format("%Y%m%d").to_string();
    let reg = if region.trim().is_empty() {
        "auto"
    } else {
        region.trim()
    };

    let host = match url.port() {
        Some(p) => format!("{}:{p}", url.host_str().unwrap_or_default()),
        None => url.host_str().unwrap_or_default().to_string(),
    };

    let canonical_uri = url.path();
    let mut qpairs: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (urlencoding_rfc3986(&k), urlencoding_rfc3986(&v)))
        .collect();
    qpairs.sort();
    let canonical_query = qpairs
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&");

    let canonical_headers =
        format!("host:{host}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{amz_date}\n");
    let signed_headers = "host;x-amz-content-sha256;x-amz-date";
    let canonical_request = format!(
        "{method}\n{canonical_uri}\n{canonical_query}\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
    );

    let credential_scope = format!("{date_stamp}/{reg}/s3/aws4_request");
    let string_to_sign = format!(
        "AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n{}",
        sha256_hex(canonical_request.as_bytes())
    );

    let k_date = hmac_sha256(format!("AWS4{secret_key}").as_bytes(), date_stamp.as_bytes());
    let k_region = hmac_sha256(&k_date, reg.as_bytes());
    let k_service = hmac_sha256(&k_region, b"s3");
    let k_signing = hmac_sha256(&k_service, b"aws4_request");
    let signature = hex_lower(&hmac_sha256(&k_signing, string_to_sign.as_bytes()));

    let auth = format!(
        "AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, SignedHeaders={signed_headers}, Signature={signature}"
    );

    vec![
        ("x-amz-date".into(), amz_date),
        ("x-amz-content-sha256".into(), payload_hash.into()),
        ("Authorization".into(), auth),
    ]
}

fn urlencoding_rfc3986(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            use std::fmt::Write;
            let _ = write!(&mut out, "%{b:02X}");
        }
    }
    out
}

async fn s3_probe(cfg: &CloudSyncConfig) -> Result<CloudProbeInfo> {
    let url = s3_object_url(cfg, None)?;
    let empty_hash = sha256_hex(b"");
    let headers = sign_s3_v4(
        "GET",
        &url,
        &cfg.s3_region,
        cfg.s3_access_key.trim(),
        cfg.s3_secret_key.trim(),
        &empty_hash,
    );
    let client = http_client()?;
    let mut req = client.get(url.clone());
    for (k, v) in headers {
        req = req.header(&k, &v);
    }
    let resp = req.send().await.context("Không thể kết nối máy chủ S3 / R2")?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        bail!("Máy chủ S3 / R2 từ chối ({status}): {txt}");
    }
    Ok(CloudProbeInfo {
        ok: true,
        provider_label: "S3 / Cloudflare R2".into(),
        account_label: Some(format!(
            "{} / {}",
            url.host_str().unwrap_or("s3"),
            cfg.s3_bucket.trim()
        )),
        used_bytes: None,
        total_bytes: None,
    })
}

async fn s3_get(cfg: &CloudSyncConfig, key: &str) -> Result<Option<Vec<u8>>> {
    let url = s3_object_url(cfg, Some(key))?;
    let empty_hash = sha256_hex(b"");
    let headers = sign_s3_v4(
        "GET",
        &url,
        &cfg.s3_region,
        cfg.s3_access_key.trim(),
        cfg.s3_secret_key.trim(),
        &empty_hash,
    );
    let client = http_client()?;
    let mut req = client.get(url);
    for (k, v) in headers {
        req = req.header(&k, &v);
    }
    let resp = req.send().await?;
    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        bail!("Đọc dữ liệu S3 / R2 thất bại ({status}): {txt}");
    }
    Ok(Some(resp.bytes().await?.to_vec()))
}

async fn s3_put(cfg: &CloudSyncConfig, key: &str, data: Vec<u8>) -> Result<()> {
    let url = s3_object_url(cfg, Some(key))?;
    let payload_hash = sha256_hex(&data);
    let headers = sign_s3_v4(
        "PUT",
        &url,
        &cfg.s3_region,
        cfg.s3_access_key.trim(),
        cfg.s3_secret_key.trim(),
        &payload_hash,
    );
    let client = http_client()?;
    let mut req = client
        .put(url)
        .header("Content-Type", "application/octet-stream")
        .body(data);
    for (k, v) in headers {
        req = req.header(&k, &v);
    }
    let resp = req.send().await?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        bail!("Ghi dữ liệu lên S3 / R2 thất bại ({status}): {txt}");
    }
    Ok(())
}

async fn s3_delete(cfg: &CloudSyncConfig, key: &str) -> Result<()> {
    let url = s3_object_url(cfg, Some(key))?;
    let empty_hash = sha256_hex(b"");
    let headers = sign_s3_v4(
        "DELETE",
        &url,
        &cfg.s3_region,
        cfg.s3_access_key.trim(),
        cfg.s3_secret_key.trim(),
        &empty_hash,
    );
    let client = http_client()?;
    let mut req = client.delete(url);
    for (k, v) in headers {
        req = req.header(&k, &v);
    }
    let resp = req.send().await?;
    if resp.status().is_success() || resp.status().as_u16() == 404 {
        return Ok(());
    }
    let status = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    bail!("Xóa tệp trên S3 / R2 thất bại ({status}): {txt}")
}

// ============================================================================
// 3. WebDAV Driver (Nextcloud, Koofr, Synology NAS, OwnCloud, Yandex Disk)
// ============================================================================

fn webdav_base_and_file(cfg: &CloudSyncConfig, key: Option<&str>) -> Result<String> {
    let base = cfg.webdav_url.trim().trim_end_matches('/');
    if base.is_empty() {
        bail!("Vui lòng nhập địa chỉ WebDAV URL");
    }
    let _ = url::Url::parse(base).context("WebDAV URL không hợp lệ")?;
    let sub = "LPBrowser-Sync";
    Ok(match key {
        Some(k) => format!("{base}/{sub}/{k}"),
        None => format!("{base}/{sub}/"),
    })
}

fn apply_webdav_auth(
    req: reqwest::RequestBuilder,
    cfg: &CloudSyncConfig,
) -> reqwest::RequestBuilder {
    let user = cfg.webdav_username.trim();
    if user.is_empty() && cfg.webdav_password.is_empty() {
        req
    } else {
        req.basic_auth(user, Some(&cfg.webdav_password))
    }
}

async fn ensure_webdav_collection(cfg: &CloudSyncConfig) -> Result<()> {
    let col_url = webdav_base_and_file(cfg, None)?;
    let client = http_client()?;
    let method = reqwest::Method::from_bytes(b"MKCOL").expect("valid MKCOL method");
    let resp = apply_webdav_auth(client.request(method, &col_url), cfg)
        .send()
        .await
        .context("Không thể kết nối máy chủ WebDAV")?;
    let code = resp.status().as_u16();
    // 201 Created, 405 Already Exists, 200/204/301/409
    if matches!(code, 200 | 201 | 204 | 301 | 302 | 405) {
        return Ok(());
    }
    if code == 401 || code == 403 {
        bail!("Xác thực WebDAV thất bại ({code}) — vui lòng kiểm tra tài khoản và App Password.");
    }
    Ok(())
}

async fn webdav_probe(cfg: &CloudSyncConfig) -> Result<CloudProbeInfo> {
    ensure_webdav_collection(cfg).await?;
    let col_url = webdav_base_and_file(cfg, None)?;
    let client = http_client()?;
    let method = reqwest::Method::from_bytes(b"PROPFIND").expect("valid PROPFIND");
    let resp = apply_webdav_auth(
        client
            .request(method, &col_url)
            .header("Depth", "0"),
        cfg,
    )
    .send()
    .await
    .context("Không thể kiểm tra thư mục WebDAV")?;
    let code = resp.status().as_u16();
    if !(200..300).contains(&code) && code != 207 {
        bail!("Máy chủ WebDAV phản hồi mã lỗi HTTP {code}");
    }
    let parsed = url::Url::parse(cfg.webdav_url.trim())?;
    Ok(CloudProbeInfo {
        ok: true,
        provider_label: "WebDAV Cloud".into(),
        account_label: Some(format!(
            "{}@{}",
            cfg.webdav_username.trim(),
            parsed.host_str().unwrap_or("webdav")
        )),
        used_bytes: None,
        total_bytes: None,
    })
}

async fn webdav_get(cfg: &CloudSyncConfig, key: &str) -> Result<Option<Vec<u8>>> {
    let url = webdav_base_and_file(cfg, Some(key))?;
    let client = http_client()?;
    let resp = apply_webdav_auth(client.get(&url), cfg).send().await?;
    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        bail!("Đọc tệp từ WebDAV thất bại (HTTP {})", resp.status());
    }
    Ok(Some(resp.bytes().await?.to_vec()))
}

async fn webdav_put(cfg: &CloudSyncConfig, key: &str, data: Vec<u8>) -> Result<()> {
    ensure_webdav_collection(cfg).await?;
    let url = webdav_base_and_file(cfg, Some(key))?;
    let client = http_client()?;
    let resp = apply_webdav_auth(
        client
            .put(&url)
            .header("Content-Type", "application/octet-stream")
            .body(data),
        cfg,
    )
    .send()
    .await?;
    if !resp.status().is_success() {
        bail!("Tải tệp lên WebDAV thất bại (HTTP {})", resp.status());
    }
    Ok(())
}

async fn webdav_delete(cfg: &CloudSyncConfig, key: &str) -> Result<()> {
    let url = webdav_base_and_file(cfg, Some(key))?;
    let client = http_client()?;
    let resp = apply_webdav_auth(client.delete(&url), cfg).send().await?;
    if resp.status().is_success() || resp.status().as_u16() == 404 {
        return Ok(());
    }
    bail!("Xóa tệp trên WebDAV thất bại (HTTP {})", resp.status())
}

// ============================================================================
// 4. Local Cloud Folder Driver (OneDrive, Dropbox, iCloud Drive, NAS)
// ============================================================================

fn resolve_local_vault_dir(cfg: &CloudSyncConfig) -> Result<PathBuf> {
    let raw = cfg.local_folder_path.trim();
    if raw.is_empty() {
        bail!("Vui lòng chọn thư mục đồng bộ Cloud trên máy (OneDrive / Dropbox / Google Drive / iCloud)");
    }
    let dir = Path::new(raw).join("LPBrowser-Cloud-Vault");
    fs::create_dir_all(&dir)
        .with_context(|| format!("Không thể tạo thư mục lưu trữ tại {}", dir.display()))?;
    Ok(dir)
}

fn folder_probe(cfg: &CloudSyncConfig) -> Result<CloudProbeInfo> {
    let dir = resolve_local_vault_dir(cfg)?;
    let probe = dir.join(format!(".lpb-probe-{}", std::process::id()));
    fs::write(&probe, b"ok").context("Thư mục Cloud không có quyền ghi")?;
    let _ = fs::remove_file(&probe);
    let mut used = 0u64;
    if let Ok(entries) = fs::read_dir(&dir) {
        for ent in entries.flatten() {
            if let Ok(m) = ent.metadata() {
                if m.is_file() {
                    used += m.len();
                }
            }
        }
    }
    Ok(CloudProbeInfo {
        ok: true,
        provider_label: "Local Cloud Folder".into(),
        account_label: Some(dir.display().to_string()),
        used_bytes: Some(used),
        total_bytes: None,
    })
}

fn folder_safe_path(cfg: &CloudSyncConfig, key: &str) -> Result<(PathBuf, PathBuf)> {
    validate_object_key(key)?;
    let dir = resolve_local_vault_dir(cfg)?;
    let target = dir.join(key);
    if target.parent() != Some(dir.as_path()) {
        bail!("cloud_sync_invalid_key: Resolved path escapes local vault directory");
    }
    Ok((dir, target))
}

fn folder_get(cfg: &CloudSyncConfig, key: &str) -> Result<Option<Vec<u8>>> {
    let (_, path) = folder_safe_path(cfg, key)?;
    match fs::read(&path) {
        Ok(b) => Ok(Some(b)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e).with_context(|| format!("Không thể đọc {}", path.display())),
    }
}

fn folder_put(cfg: &CloudSyncConfig, key: &str, data: &[u8]) -> Result<()> {
    let (dir, target) = folder_safe_path(cfg, key)?;
    let tmp = dir.join(format!(".lpbtmp-{}-{key}", uuid::Uuid::new_v4().simple()));
    fs::write(&tmp, data).with_context(|| format!("Không thể ghi tạm {}", tmp.display()))?;
    if target.exists() {
        let _ = fs::remove_file(&target);
    }
    fs::rename(&tmp, &target).with_context(|| format!("Không thể lưu {}", target.display()))?;
    Ok(())
}

fn folder_delete(cfg: &CloudSyncConfig, key: &str) -> Result<()> {
    let (_, path) = folder_safe_path(cfg, key)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e).with_context(|| format!("Không thể xóa {}", path.display())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn s3_sigv4_produces_well_formed_authorization_headers() {
        let u = url::Url::parse("https://acct123.r2.cloudflarestorage.com/my-bucket/lpbrowser-index.lpb").unwrap();
        let headers = sign_s3_v4("PUT", &u, "auto", "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", &sha256_hex(b"hello"));
        assert_eq!(headers.len(), 3);
        let auth = &headers[2].1;
        assert!(auth.starts_with("AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/"));
        assert!(auth.contains("/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature="));
    }

    #[test]
    fn object_key_validator_blocks_traversal_and_injection() {
        assert!(validate_object_key("lpbrowser-index.lpb").is_ok());
        assert!(validate_object_key("sess-0123456789abcdef0123456789abcdef.lpb").is_ok());
        assert!(validate_object_key("pkg-abc_123-XYZ.lpb").is_ok());
        for bad in [
            "../secret.json",
            "sess-../../etc/passwd.lpb",
            "C:\\Windows\\System32\\cmd.exe",
            "/etc/passwd",
            "sess-foo' or 1=1--.lpb",
            "sess-a/b.lpb",
            "sess-.lpb",
            "random.lpb",
        ] {
            assert!(validate_object_key(bad).is_err(), "expected rejection for {bad}");
        }
    }

    #[test]
    fn oauth_html_escapes_script_injection() {
        let html = oauth_callback_html(false, "Err", "<script>alert(1)</script>");
        assert!(!html.contains("<script>"));
        assert!(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
    }
}

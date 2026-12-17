//! Pluggable External Cloud Sync for LPBrowser:
//! - Allows users to sync browser profiles, cookie/session archives, proxies, folders,
//!   tags, bookmarks, extensions, automation, and preferences to **Google Drive** (via
//!   direct OAuth 2.0 Loopback + PKCE), **S3 / Cloudflare R2 / Backblaze B2**, **WebDAV**,
//!   or a **Local Cloud Folder** (OneDrive / Dropbox / Google Drive Desktop / NAS),
//!   while keeping account authentication & license validation on `https://browser.phamlam.io.vn`.
//! - All data stored on external cloud providers is authenticated & encrypted end-to-end
//!   with AES-256-GCM (`LPBC1` envelope), optionally protected by a user-chosen sync passphrase.
//! - Speaks LPBrowser's native `/health`, `/live`, and `/me/*` protocol over an in-memory
//!   `tokio::io::DuplexStream` so 100% of LPBrowser's battle-tested sync engine, conflict
//!   resolution, cross-device lease indicators, and crash-safe `--reap` session uploads
//!   work without modification.

pub mod crypto;
pub mod providers;

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use axum::body::Bytes;
use futures_util::{SinkExt, StreamExt};
use http_body_util::{BodyExt, Full};
use hyper::body::Incoming;
use hyper::header::{
    HeaderValue, CACHE_CONTROL, CONNECTION, CONTENT_LENGTH, CONTENT_TYPE, UPGRADE,
};
use hyper::{Method, Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use team_model::Card;
use tokio_tungstenite::tungstenite::handshake::derive_accept_key;
use tokio_tungstenite::tungstenite::protocol::Role;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::WebSocketStream;

use crate::store;

const CONFIG_FILENAME: &str = "cloud-sync.json";
const INDEX_OBJECT_KEY: &str = "lpbrowser-index.lpb";
const LEASE_TTL_SECS: u64 = 90;
const SESSION_MAX_BYTES: usize = 256 * 1024 * 1024;
const PACKAGE_MAX_BYTES: usize = 64 * 1024 * 1024;
const JSON_BODY_MAX_BYTES: usize = 8 * 1024 * 1024;
const INDEX_CACHE_TTL: Duration = Duration::from_secs(4);
const ALLOWED_ITEM_KINDS: [&str; 5] = ["tag", "bookmark", "automation", "extension", "sync"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum CloudProviderKind {
    #[default]
    LpbrowserCloud,
    GoogleDrive,
    S3,
    #[serde(rename = "webdav", alias = "web_dav")]
    WebDav,
    LocalFolder,
}

impl CloudProviderKind {
    pub fn is_external(self) -> bool {
        !matches!(self, Self::LpbrowserCloud)
    }

    pub fn virtual_host(self) -> Option<&'static str> {
        match self {
            Self::LpbrowserCloud => None,
            Self::GoogleDrive => Some("google-drive.cloud.lpbrowser.local"),
            Self::S3 => Some("s3.cloud.lpbrowser.local"),
            Self::WebDav => Some("webdav.cloud.lpbrowser.local"),
            Self::LocalFolder => Some("folder.cloud.lpbrowser.local"),
        }
    }

    pub fn virtual_base_url(self) -> Option<String> {
        self.virtual_host().map(|h| format!("https://{h}"))
    }

    pub fn virtual_team_id(self) -> &'static str {
        match self {
            Self::LpbrowserCloud => "lpbrowser-cloud",
            Self::GoogleDrive => "cloud-google-drive",
            Self::S3 => "cloud-s3",
            Self::WebDav => "cloud-webdav",
            Self::LocalFolder => "cloud-local-folder",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::LpbrowserCloud => "LPBrowser Cloud",
            Self::GoogleDrive => "Google Drive",
            Self::S3 => "S3 / Cloudflare R2",
            Self::WebDav => "WebDAV Cloud",
            Self::LocalFolder => "Thư mục Cloud trên máy",
        }
    }
}

pub fn is_virtual_host(host: &str) -> bool {
    let h = host.trim().to_ascii_lowercase();
    h.ends_with(".cloud.lpbrowser.local")
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CloudSyncConfig {
    #[serde(default)]
    pub provider: CloudProviderKind,
    #[serde(default)]
    pub sync_passphrase: String,

    // Google Drive OAuth 2.0
    #[serde(default)]
    pub google_email: String,
    #[serde(default)]
    pub google_access_token: String,
    #[serde(default)]
    pub google_refresh_token: String,
    #[serde(default)]
    pub google_token_expires_at: u64,
    #[serde(default)]
    pub google_folder_id: String,
    #[serde(default)]
    pub google_auth_via_server: bool,
    #[serde(default)]
    pub google_custom_client_id: String,
    #[serde(default)]
    pub google_custom_client_secret: String,

    // S3-compatible (Cloudflare R2, AWS S3, Backblaze B2, MinIO, Wasabi)
    #[serde(default)]
    pub s3_endpoint: String,
    #[serde(default)]
    pub s3_region: String,
    #[serde(default)]
    pub s3_bucket: String,
    #[serde(default)]
    pub s3_prefix: String,
    #[serde(default)]
    pub s3_access_key: String,
    #[serde(default)]
    pub s3_secret_key: String,

    // WebDAV (Nextcloud, Synology, Koofr, OwnCloud)
    #[serde(default)]
    pub webdav_url: String,
    #[serde(default)]
    pub webdav_username: String,
    #[serde(default)]
    pub webdav_password: String,

    // Local Cloud Folder (Google Drive Desktop, OneDrive, Dropbox, iCloud, NAS)
    #[serde(default)]
    pub local_folder_path: String,
}

/// Sanitized view of `CloudSyncConfig` returned to the frontend (never exposes raw tokens or secrets).
#[derive(Debug, Clone, Serialize)]
pub struct CloudSyncPublicView {
    pub provider: CloudProviderKind,
    pub active_target: String,
    pub encryption: &'static str,
    pub has_sync_passphrase: bool,

    pub google_connected: bool,
    pub google_email: String,
    pub google_custom_client_id: String,
    pub has_google_custom_secret: bool,

    pub s3_endpoint: String,
    pub s3_region: String,
    pub s3_bucket: String,
    pub s3_prefix: String,
    pub s3_access_key: String,
    pub has_s3_secret_key: bool,

    pub webdav_url: String,
    pub webdav_username: String,
    pub has_webdav_password: bool,

    pub local_folder_path: String,
}

impl CloudSyncConfig {
    pub fn public_view(&self) -> CloudSyncPublicView {
        let active_target = self
            .provider
            .virtual_base_url()
            .unwrap_or_else(|| crate::account::DEFAULT_SERVER_URL.to_string());
        CloudSyncPublicView {
            provider: self.provider,
            active_target,
            encryption: "AES-256-GCM",
            has_sync_passphrase: !self.sync_passphrase.trim().is_empty(),
            google_connected: !self.google_refresh_token.trim().is_empty()
                || !self.google_access_token.trim().is_empty(),
            google_email: self.google_email.clone(),
            google_custom_client_id: self.google_custom_client_id.clone(),
            has_google_custom_secret: !self.google_custom_client_secret.trim().is_empty(),
            s3_endpoint: self.s3_endpoint.clone(),
            s3_region: self.s3_region.clone(),
            s3_bucket: self.s3_bucket.clone(),
            s3_prefix: self.s3_prefix.clone(),
            s3_access_key: self.s3_access_key.clone(),
            has_s3_secret_key: !self.s3_secret_key.trim().is_empty(),
            webdav_url: self.webdav_url.clone(),
            webdav_username: self.webdav_username.clone(),
            has_webdav_password: !self.webdav_password.trim().is_empty(),
            local_folder_path: self.local_folder_path.clone(),
        }
    }

    fn validate_ready(&self) -> Result<(), String> {
        match self.provider {
            CloudProviderKind::LpbrowserCloud => Ok(()),
            CloudProviderKind::GoogleDrive => {
                if self.google_refresh_token.trim().is_empty()
                    && self.google_access_token.trim().is_empty()
                {
                    return Err(
                        "Vui lòng bấm “Kết nối Google Drive” để cấp quyền tài khoản Google trước khi kích hoạt."
                            .into(),
                    );
                }
                Ok(())
            }
            CloudProviderKind::S3 => {
                if self.s3_endpoint.trim().is_empty() || self.s3_bucket.trim().is_empty() {
                    return Err("Vui lòng nhập S3 Endpoint URL và tên Bucket.".into());
                }
                if self.s3_access_key.trim().is_empty() || self.s3_secret_key.trim().is_empty() {
                    return Err("Vui lòng nhập Access Key ID và Secret Access Key.".into());
                }
                Ok(())
            }
            CloudProviderKind::WebDav => {
                if self.webdav_url.trim().is_empty() {
                    return Err("Vui lòng nhập địa chỉ máy chủ WebDAV (https://...).".into());
                }
                Ok(())
            }
            CloudProviderKind::LocalFolder => {
                if self.local_folder_path.trim().is_empty() {
                    return Err(
                        "Vui lòng chọn thư mục đồng bộ (Google Drive / OneDrive / Dropbox / NAS) trên máy."
                            .into(),
                    );
                }
                Ok(())
            }
        }
    }

    fn cache_fingerprint(&self) -> String {
        let ws = store::account_workspace().unwrap_or_default();
        let raw = format!(
            "{ws}|{:?}|{}|{}|{}|{}|{}|{}|{}",
            self.provider,
            self.google_email,
            self.google_folder_id,
            self.s3_endpoint,
            self.s3_bucket,
            self.s3_prefix,
            self.webdav_url,
            self.local_folder_path,
        );
        short_hash(&raw)
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct CloudSyncSaveInput {
    pub provider: CloudProviderKind,
    #[serde(default)]
    pub sync_passphrase: Option<String>,
    #[serde(default)]
    pub clear_sync_passphrase: bool,

    #[serde(default)]
    pub google_custom_client_id: Option<String>,
    #[serde(default)]
    pub google_custom_client_secret: Option<String>,
    #[serde(default)]
    pub clear_google_custom_secret: bool,

    #[serde(default)]
    pub s3_endpoint: Option<String>,
    #[serde(default)]
    pub s3_region: Option<String>,
    #[serde(default)]
    pub s3_bucket: Option<String>,
    #[serde(default)]
    pub s3_prefix: Option<String>,
    #[serde(default)]
    pub s3_access_key: Option<String>,
    #[serde(default)]
    pub s3_secret_key: Option<String>,

    #[serde(default)]
    pub webdav_url: Option<String>,
    #[serde(default)]
    pub webdav_username: Option<String>,
    #[serde(default)]
    pub webdav_password: Option<String>,

    #[serde(default)]
    pub local_folder_path: Option<String>,
}

fn config_lock() -> std::sync::MutexGuard<'static, ()> {
    static LOCK: Mutex<()> = Mutex::new(());
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn config_path() -> Result<PathBuf> {
    Ok(store::config_root()?.join(CONFIG_FILENAME))
}

pub fn load_config() -> Result<CloudSyncConfig> {
    let _g = config_lock();
    load_config_unlocked()
}

fn load_config_unlocked() -> Result<CloudSyncConfig> {
    let p = config_path()?;
    match fs::read(&p) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes).unwrap_or_default()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(CloudSyncConfig::default()),
        Err(e) => Err(e).with_context(|| format!("read {}", p.display())),
    }
}

pub fn save_config_quiet(cfg: &CloudSyncConfig) -> Result<()> {
    let _g = config_lock();
    save_config_unlocked(cfg)
}

fn save_config_unlocked(cfg: &CloudSyncConfig) -> Result<()> {
    let p = config_path()?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent)?;
    }
    let body = serde_json::to_vec_pretty(cfg)?;
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, &body)?;
    fs::rename(&tmp, &p).with_context(|| format!("save {}", p.display()))
}

fn merge_input(mut cfg: CloudSyncConfig, input: &CloudSyncSaveInput) -> CloudSyncConfig {
    cfg.provider = input.provider;

    if input.clear_sync_passphrase {
        cfg.sync_passphrase.clear();
    } else if let Some(ref pass) = input.sync_passphrase {
        if !pass.is_empty() {
            cfg.sync_passphrase = pass.trim().to_string();
        }
    }

    if let Some(ref cid) = input.google_custom_client_id {
        let trimmed = cid.trim().to_string();
        if cfg.google_custom_client_id != trimmed {
            cfg.google_custom_client_id = trimmed;
        }
    }
    if input.clear_google_custom_secret {
        cfg.google_custom_client_secret.clear();
    } else if let Some(ref csec) = input.google_custom_client_secret {
        if !csec.is_empty() {
            cfg.google_custom_client_secret = csec.trim().to_string();
        }
    }

    if let Some(ref v) = input.s3_endpoint {
        cfg.s3_endpoint = v.trim().to_string();
    }
    if let Some(ref v) = input.s3_region {
        cfg.s3_region = v.trim().to_string();
    }
    if let Some(ref v) = input.s3_bucket {
        cfg.s3_bucket = v.trim().to_string();
    }
    if let Some(ref v) = input.s3_prefix {
        cfg.s3_prefix = v.trim().to_string();
    }
    if let Some(ref v) = input.s3_access_key {
        cfg.s3_access_key = v.trim().to_string();
    }
    if let Some(ref v) = input.s3_secret_key {
        if !v.is_empty() {
            cfg.s3_secret_key = v.trim().to_string();
        }
    }

    if let Some(ref v) = input.webdav_url {
        cfg.webdav_url = v.trim().to_string();
    }
    if let Some(ref v) = input.webdav_username {
        cfg.webdav_username = v.trim().to_string();
    }
    if let Some(ref v) = input.webdav_password {
        if !v.is_empty() {
            cfg.webdav_password = v.clone();
        }
    }

    if let Some(ref v) = input.local_folder_path {
        cfg.local_folder_path = v.trim().to_string();
    }

    cfg
}

/// Determine the effective sync `(server_url, token, team_id)` for the active account workspace.
/// When an external cloud provider is configured and ready, returns its virtual `*.cloud.lpbrowser.local`
/// endpoint; otherwise returns the LPBrowser Cloud server URL and token.
pub fn effective_sync_binding(
    default_server: &str,
    default_token: &str,
    default_team_id: &str,
) -> (String, String, String) {
    if let Ok(cfg) = load_config() {
        if cfg.provider.is_external() && cfg.validate_ready().is_ok() {
            if let Some(vurl) = cfg.provider.virtual_base_url() {
                let vtok = format!("cloud_{}", cfg.provider.virtual_team_id());
                return (vurl, vtok, cfg.provider.virtual_team_id().to_string());
            }
        }
    }
    (
        default_server.to_string(),
        default_token.to_string(),
        default_team_id.to_string(),
    )
}

// ============================================================================
// Encrypted Vault State (`lpbrowser-index.lpb` + `sess-*.lpb` + `pkg-*.lpb`)
// ============================================================================

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct CloudVaultState {
    #[serde(default = "vault_version")]
    version: u32,
    #[serde(default)]
    updated_at: u64,
    #[serde(default)]
    profiles: BTreeMap<String, VaultProfile>,
    #[serde(default)]
    leases: BTreeMap<String, VaultLease>,
    #[serde(default)]
    proxies: BTreeMap<String, VaultProxy>,
    #[serde(default)]
    folders: BTreeMap<String, VaultFolder>,
    #[serde(default)]
    items: BTreeMap<String, BTreeMap<String, VaultItem>>,
}

fn vault_version() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct VaultProfile {
    id: String,
    name: String,
    #[serde(default)]
    folder: String,
    #[serde(default)]
    revision: u64,
    #[serde(default)]
    created_at: Option<u64>,
    #[serde(default)]
    updated_at: u64,
    #[serde(default)]
    card: Card,
    #[serde(default)]
    data: String,
    #[serde(default)]
    session_rev: u64,
    #[serde(default)]
    session_size: u64,
    #[serde(default)]
    session_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct VaultLease {
    profile_id: String,
    user_id: String,
    member_name: String,
    device_id: String,
    device_name: String,
    acquired_at: u64,
    expires_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct VaultProxy {
    id: String,
    name: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    country: String,
    #[serde(default)]
    revision: u64,
    #[serde(default)]
    updated_at: u64,
    #[serde(default)]
    data: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct VaultFolder {
    name: String,
    #[serde(default)]
    color: String,
    #[serde(default)]
    updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct VaultItem {
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    revision: u64,
    #[serde(default)]
    updated_at: u64,
    #[serde(default)]
    data: String,
    #[serde(default)]
    package_rev: u64,
    #[serde(default)]
    package_size: u64,
    #[serde(default)]
    package_key: Option<String>,
}

#[derive(Default)]
struct VaultMemoryCache {
    fingerprint: String,
    loaded_at: Option<Instant>,
    state: CloudVaultState,
}

fn vault_mutex() -> &'static tokio::sync::Mutex<VaultMemoryCache> {
    static VAULT: OnceLock<tokio::sync::Mutex<VaultMemoryCache>> = OnceLock::new();
    VAULT.get_or_init(|| tokio::sync::Mutex::new(VaultMemoryCache::default()))
}

pub async fn invalidate_vault_cache() {
    let mut g = vault_mutex().lock().await;
    g.loaded_at = None;
    g.fingerprint.clear();
}

fn short_hash(s: &str) -> String {
    let digest = Sha256::digest(s.as_bytes());
    digest.iter().take(16).map(|b| format!("{b:02x}")).collect()
}

fn session_object_key(profile_id: &str) -> String {
    format!("sess-{}.lpb", short_hash(profile_id))
}

fn package_object_key(ext_id: &str) -> String {
    format!("pkg-{}.lpb", short_hash(ext_id))
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

async fn load_vault_cached<'a>(
    guard: &'a mut VaultMemoryCache,
    cfg: &mut CloudSyncConfig,
    account_scope: &str,
    force_refresh: bool,
) -> Result<&'a mut CloudVaultState, (StatusCode, &'static str, String)> {
    let fp = cfg.cache_fingerprint();
    let fresh = !force_refresh
        && guard.fingerprint == fp
        && guard
            .loaded_at
            .is_some_and(|t| t.elapsed() < INDEX_CACHE_TTL);
    if fresh {
        return Ok(&mut guard.state);
    }

    let raw_opt = providers::get_object(cfg, INDEX_OBJECT_KEY)
        .await
        .map_err(|e| (StatusCode::BAD_GATEWAY, "bad_request", format!("{e:#}")))?;

    let state = match raw_opt {
        Some(envelope) => {
            let pass = (!cfg.sync_passphrase.trim().is_empty())
                .then_some(cfg.sync_passphrase.as_str());
            let plain = crypto::open_bytes(&envelope, account_scope, pass)
                .map_err(|e| (StatusCode::FORBIDDEN, "forbidden", format!("{e:#}")))?;
            serde_json::from_slice::<CloudVaultState>(&plain).map_err(|e| {
                (
                    StatusCode::BAD_GATEWAY,
                    "bad_request",
                    format!("Chỉ mục dữ liệu Cloud bị hỏng: {e}"),
                )
            })?
        }
        None => CloudVaultState::default(),
    };

    guard.fingerprint = fp;
    guard.loaded_at = Some(Instant::now());
    guard.state = state;
    Ok(&mut guard.state)
}

async fn save_vault_cached(
    guard: &mut VaultMemoryCache,
    cfg: &mut CloudSyncConfig,
    account_scope: &str,
) -> Result<(), (StatusCode, &'static str, String)> {
    guard.state.updated_at = now_secs();
    let plain = serde_json::to_vec(&guard.state)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, "bad_request", e.to_string()))?;
    let pass = (!cfg.sync_passphrase.trim().is_empty()).then_some(cfg.sync_passphrase.as_str());
    let sealed = crypto::seal_bytes(&plain, account_scope, pass, true)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, "bad_request", format!("{e:#}")))?;
    providers::put_object(cfg, INDEX_OBJECT_KEY, sealed)
        .await
        .map_err(|e| (StatusCode::BAD_GATEWAY, "bad_request", format!("{e:#}")))?;
    guard.fingerprint = cfg.cache_fingerprint();
    guard.loaded_at = Some(Instant::now());
    Ok(())
}

// ============================================================================
// In-Memory HTTP/1.1 + WebSocket `/health`, `/live`, `/me/*` Protocol Server
// ============================================================================

type HttpBody = Full<Bytes>;

/// Spawn an HTTP/1.1 + WebSocket virtual sync connection over `io`.
pub fn serve_stream(io: tokio::io::DuplexStream) {
    let spawn_task = async move {
        let svc = hyper::service::service_fn(handle_http);
        let _ = hyper::server::conn::http1::Builder::new()
            .serve_connection(TokioIo::new(io), svc)
            .with_upgrades()
            .await;
    };
    match tokio::runtime::Handle::try_current() {
        Ok(rt) => drop(rt.spawn(spawn_task)),
        Err(_) => drop(tauri::async_runtime::spawn(spawn_task)),
    }
}

fn json_resp(status: StatusCode, val: Value) -> Response<HttpBody> {
    let bytes = serde_json::to_vec(&val).unwrap_or_else(|_| b"{}".to_vec());
    Response::builder()
        .status(status)
        .header(CONTENT_TYPE, "application/json")
        .header(CACHE_CONTROL, "no-store")
        .header(CONTENT_LENGTH, bytes.len().to_string())
        .body(Full::new(Bytes::from(bytes)))
        .unwrap()
}

fn empty_resp(status: StatusCode) -> Response<HttpBody> {
    Response::builder()
        .status(status)
        .header(CONTENT_LENGTH, "0")
        .body(Full::new(Bytes::new()))
        .unwrap()
}

fn err_resp(status: StatusCode, code: &str, message: &str, extra: Option<Value>) -> Response<HttpBody> {
    let mut obj = json!({
        "code": code,
        "error": message,
    });
    if let (Some(dst), Some(Value::Object(src))) = (obj.as_object_mut(), extra) {
        for (k, v) in src {
            dst.insert(k, v);
        }
    }
    json_resp(status, obj)
}

fn decode_seg(raw: &str) -> Option<String> {
    let mut out = Vec::with_capacity(raw.len());
    let bytes = raw.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = (bytes[i + 1] as char).to_digit(16)?;
            let lo = (bytes[i + 2] as char).to_digit(16)?;
            out.push(((hi << 4) | lo) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    let s = String::from_utf8(out).ok()?;
    if matches!(s.as_str(), "" | "." | "..") {
        return None;
    }
    Some(s)
}

fn query_param(query: Option<&str>, key: &str) -> Option<String> {
    let q = query?;
    url::form_urlencoded::parse(q.as_bytes())
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.into_owned())
}

async fn read_body_limited(req: Request<Incoming>, max_bytes: usize) -> Result<Vec<u8>, Response<HttpBody>> {
    if let Some(cl) = req
        .headers()
        .get(CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<usize>().ok())
    {
        if cl > max_bytes {
            return Err(err_resp(
                StatusCode::PAYLOAD_TOO_LARGE,
                "too_large",
                "payload exceeds maximum allowed size",
                None,
            ));
        }
    }
    let mut body = req.into_body();
    let mut buf = Vec::new();
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|e| {
            err_resp(
                StatusCode::BAD_REQUEST,
                "bad_request",
                &format!("stream read error: {e}"),
                None,
            )
        })?;
        if let Ok(data) = frame.into_data() {
            if buf.len() + data.len() > max_bytes {
                return Err(err_resp(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "too_large",
                    "payload exceeds maximum allowed size",
                    None,
                ));
            }
            buf.extend_from_slice(&data);
        }
    }
    Ok(buf)
}

fn format_lease(l: &VaultLease) -> Value {
    json!({
        "member_id": l.user_id,
        "member_name": l.member_name,
        "device_id": l.device_id,
        "device_name": if l.device_name.is_empty() { "LPBrowser PC" } else { &l.device_name },
        "acquired_at": l.acquired_at,
        "expires_at": l.expires_at,
    })
}

fn active_lease<'a>(state: &'a CloudVaultState, profile_id: &str, now: u64) -> Option<&'a VaultLease> {
    state.leases.get(profile_id).filter(|l| l.expires_at > now)
}

fn format_profile_row(p: &VaultProfile, user_id: &str, lease: Option<&VaultLease>) -> Value {
    let mut out = json!({
        "id": p.id,
        "name": p.name,
        "folder": p.folder,
        "revision": p.revision,
        "updated_at": p.updated_at,
        "updated_by": user_id,
        "card": p.card,
        "session_rev": p.session_rev,
        "session_size": p.session_size,
        "open_on": lease.map(format_lease).unwrap_or(Value::Null),
    });
    if let Some(created) = p.created_at {
        out["created_at"] = json!(created);
    }
    out
}

fn format_item_row(r: &VaultItem) -> Value {
    let pkg = if r.package_rev > 0 {
        json!({ "size": r.package_size, "package_rev": r.package_rev })
    } else {
        Value::Null
    };
    json!({
        "id": r.id,
        "name": r.name,
        "revision": r.revision,
        "updated_at": r.updated_at,
        "package": pkg,
        "data": r.data,
    })
}

async fn handle_http(req: Request<Incoming>) -> Result<Response<HttpBody>, std::convert::Infallible> {
    Ok(dispatch_http(req).await)
}

async fn dispatch_http(mut req: Request<Incoming>) -> Response<HttpBody> {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let query = req.uri().query().map(str::to_owned);

    if path == "/health" && method == Method::GET {
        return json_resp(StatusCode::OK, json!({ "ok": true }));
    }

    // Idle WebSocket channel for `/live` so `space::live::follow_sync` stays healthy without noise
    if path == "/live" && method == Method::GET {
        if let Err((st, code, msg)) = crate::account::check_cloud_sync_permission() {
            return err_resp(StatusCode::from_u16(st).unwrap_or(StatusCode::FORBIDDEN), code, &msg, None);
        }
        let Some(ws_key) = req
            .headers()
            .get("sec-websocket-key")
            .and_then(|v| v.to_str().ok())
            .map(str::to_owned)
        else {
            return err_resp(StatusCode::BAD_REQUEST, "bad_request", "missing sec-websocket-key", None);
        };
        let accept = derive_accept_key(ws_key.as_bytes());
        let upgrade_fut = hyper::upgrade::on(&mut req);
        let spawn_ws = async move {
            if let Ok(upgraded) = upgrade_fut.await {
                let mut ws =
                    WebSocketStream::from_raw_socket(TokioIo::new(upgraded), Role::Server, None).await;
                while let Some(Ok(msg)) = ws.next().await {
                    match msg {
                        Message::Ping(_) => {
                            let _ = ws.flush().await;
                        }
                        Message::Close(_) => break,
                        _ => {}
                    }
                }
            }
        };
        match tokio::runtime::Handle::try_current() {
            Ok(rt) => drop(rt.spawn(spawn_ws)),
            Err(_) => drop(tauri::async_runtime::spawn(spawn_ws)),
        }
        return Response::builder()
            .status(StatusCode::SWITCHING_PROTOCOLS)
            .header(CONNECTION, HeaderValue::from_static("Upgrade"))
            .header(UPGRADE, HeaderValue::from_static("websocket"))
            .header("sec-websocket-accept", accept)
            .body(Full::new(Bytes::new()))
            .unwrap();
    }

    if !path.starts_with("/me") {
        return err_resp(StatusCode::NOT_FOUND, "not_found", "unknown cloud sync route", None);
    }

    let caller = match crate::account::check_cloud_sync_permission() {
        Ok(c) => c,
        Err((st, code, msg)) => {
            return err_resp(
                StatusCode::from_u16(st).unwrap_or(StatusCode::FORBIDDEN),
                code,
                &msg,
                None,
            );
        }
    };

    let device_id = req
        .headers()
        .get("x-device-id")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .trim()
        .to_string();
    let device_name = req
        .headers()
        .get("x-device-name")
        .and_then(|v| String::from_utf8(v.as_bytes().to_vec()).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "LPBrowser PC".into());

    let mut cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            return err_resp(
                StatusCode::INTERNAL_SERVER_ERROR,
                "bad_request",
                &format!("Không đọc được cấu hình Cloud Sync: {e}"),
                None,
            );
        }
    };
    if let Err(msg) = cfg.validate_ready() {
        return err_resp(StatusCode::BAD_REQUEST, "bad_request", &msg, None);
    }

    let sub = &path[3..];
    if (sub.is_empty() || sub == "/") && method == Method::GET {
        let team_id = cfg.provider.virtual_team_id();
        let team_name = cfg.provider.label();
        return json_resp(
            StatusCode::OK,
            json!({
                "team": { "id": team_id, "name": team_name },
                "member": if caller.admin {
                    Value::Null
                } else {
                    json!({ "id": caller.user_id, "name": caller.display_name })
                },
                "admin": caller.admin,
                "perm_key": crate::space::client::NATIVE_HTTPS_KEY,
            }),
        );
    }

    let parts: Vec<&str> = sub.split('/').filter(|s| !s.is_empty()).collect();
    if parts.is_empty() {
        return err_resp(StatusCode::NOT_FOUND, "not_found", "unknown route", None);
    }

    let now = now_secs();
    let account_scope = caller.user_id.clone();

    // ---- /me/profiles/... ----
    if parts[0] == "profiles" {
        if parts.len() == 1 && method == Method::GET {
            let mut guard = vault_mutex().lock().await;
            let state = match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                Ok(s) => s,
                Err((st, code, msg)) => return err_resp(st, code, &msg, None),
            };
            let mut rows: Vec<&VaultProfile> = state.profiles.values().collect();
            rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
            let out: Vec<Value> = rows
                .into_iter()
                .map(|p| format_profile_row(p, &caller.user_id, active_lease(state, &p.id, now)))
                .collect();
            return json_resp(StatusCode::OK, Value::Array(out));
        }

        if parts.len() >= 2 {
            let Some(profile_id) = decode_seg(parts[1]) else {
                return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid profile id", None);
            };

            if parts.len() == 2 {
                if method == Method::GET {
                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let Some(row) = state.profiles.get(&profile_id) else {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "profile not found", None);
                    };
                    let mut out = format_profile_row(
                        row,
                        &caller.user_id,
                        active_lease(state, &profile_id, now),
                    );
                    out["data"] = Value::String(row.data.clone());
                    return json_resp(StatusCode::OK, out);
                }

                if method == Method::PUT {
                    let raw = match read_body_limited(req, JSON_BODY_MAX_BYTES).await {
                        Ok(b) => b,
                        Err(resp) => return resp,
                    };
                    let Ok(body) = serde_json::from_slice::<Value>(&raw) else {
                        return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid JSON body", None);
                    };
                    let name = body
                        .get("name")
                        .and_then(Value::as_str)
                        .map(str::trim)
                        .unwrap_or("")
                        .to_string();
                    if name.is_empty() {
                        return err_resp(
                            StatusCode::BAD_REQUEST,
                            "bad_request",
                            "profile name is required",
                            None,
                        );
                    }
                    let folder = body
                        .get("folder")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let data = body
                        .get("data")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let base_rev = body
                        .get("base_revision")
                        .and_then(Value::as_u64)
                        .unwrap_or(0);
                    let created_at = body
                        .get("created_at")
                        .and_then(Value::as_u64)
                        .filter(|v| *v > 0);
                    let incoming_card: Option<Card> = body
                        .get("card")
                        .and_then(|c| serde_json::from_value(c.clone()).ok());

                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };

                    if let Some(existing) = state.profiles.get(&profile_id).cloned() {
                        if base_rev != existing.revision {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "stale",
                                "changed since you read it",
                                Some(json!({ "current_revision": existing.revision })),
                            );
                        }
                        let next_rev = existing.revision + 1;
                        let card = incoming_card.unwrap_or(existing.card);
                        let final_created = existing.created_at.or(created_at);
                        let updated = VaultProfile {
                            id: profile_id.clone(),
                            name: name.clone(),
                            folder: folder.clone(),
                            revision: next_rev,
                            created_at: final_created,
                            updated_at: now,
                            card: card.clone(),
                            data,
                            session_rev: existing.session_rev,
                            session_size: existing.session_size,
                            session_key: existing.session_key,
                        };
                        state.profiles.insert(profile_id.clone(), updated);
                        if let Err((st, code, msg)) =
                            save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                        {
                            return err_resp(st, code, &msg, None);
                        }
                        return json_resp(
                            StatusCode::OK,
                            json!({
                                "id": profile_id,
                                "name": name,
                                "folder": folder,
                                "revision": next_rev,
                                "created_at": final_created,
                                "updated_at": now,
                                "card": card,
                                "session_rev": existing.session_rev,
                            }),
                        );
                    }

                    if base_rev != 0 {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "profile not found", None);
                    }
                    if !caller.admin
                        && caller.max_profiles > 0
                        && (state.profiles.len() as u64) >= caller.max_profiles
                    {
                        return err_resp(
                            StatusCode::FORBIDDEN,
                            "profile_limit_reached",
                            &format!("profile limit reached ({} max)", caller.max_profiles),
                            None,
                        );
                    }

                    let card = incoming_card.unwrap_or_default();
                    let final_created = created_at.unwrap_or(now);
                    let created_prof = VaultProfile {
                        id: profile_id.clone(),
                        name: name.clone(),
                        folder: folder.clone(),
                        revision: 1,
                        created_at: Some(final_created),
                        updated_at: now,
                        card: card.clone(),
                        data,
                        session_rev: 0,
                        session_size: 0,
                        session_key: None,
                    };
                    state.profiles.insert(profile_id.clone(), created_prof);
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    return json_resp(
                        StatusCode::CREATED,
                        json!({
                            "id": profile_id,
                            "name": name,
                            "folder": folder,
                            "revision": 1,
                            "created_at": final_created,
                            "updated_at": now,
                            "card": card,
                            "session_rev": 0,
                        }),
                    );
                }

                if method == Method::DELETE {
                    let base_param = query_param(query.as_deref(), "base_revision")
                        .and_then(|s| s.parse::<u64>().ok());
                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let Some(existing) = state.profiles.get(&profile_id).cloned() else {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "profile not found", None);
                    };
                    if let Some(lease) = active_lease(state, &profile_id, now) {
                        if lease.device_id != device_id {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "leased",
                                "open on another device",
                                Some(json!({ "lease": format_lease(lease) })),
                            );
                        }
                    }
                    if let Some(base) = base_param {
                        if base != existing.revision {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "stale",
                                "changed since you read it",
                                Some(json!({ "current_revision": existing.revision })),
                            );
                        }
                    }
                    state.profiles.remove(&profile_id);
                    state.leases.remove(&profile_id);
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    drop(guard);
                    if let Some(skey) = existing.session_key {
                        let _ = providers::delete_object(&mut cfg, &skey).await;
                    }
                    return empty_resp(StatusCode::NO_CONTENT);
                }
            }

            // ---- /me/profiles/:id/lease ----
            if parts.len() == 3 && parts[2] == "lease" {
                if method == Method::POST {
                    if device_id.is_empty() {
                        return err_resp(
                            StatusCode::BAD_REQUEST,
                            "bad_request",
                            "x-device-id header is required",
                            None,
                        );
                    }
                    let takeover =
                        query_param(query.as_deref(), "takeover").as_deref() == Some("true");
                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, true).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    if !state.profiles.contains_key(&profile_id) {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "profile not found", None);
                    }
                    if let Some(existing) = active_lease(state, &profile_id, now) {
                        if existing.device_id != device_id && !takeover {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "leased",
                                "open on another device",
                                Some(json!({ "lease": format_lease(existing) })),
                            );
                        }
                    }
                    let acquired_at = active_lease(state, &profile_id, now)
                        .filter(|l| l.device_id == device_id)
                        .map(|l| l.acquired_at)
                        .unwrap_or(now);
                    let expires_at = now + LEASE_TTL_SECS;
                    let lease = VaultLease {
                        profile_id: profile_id.clone(),
                        user_id: caller.user_id.clone(),
                        member_name: caller.display_name.clone(),
                        device_id: device_id.clone(),
                        device_name: device_name.clone(),
                        acquired_at,
                        expires_at,
                    };
                    let resp_val = format_lease(&lease);
                    state.leases.insert(profile_id, lease);
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    return json_resp(StatusCode::OK, resp_val);
                }

                if method == Method::DELETE {
                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let should_remove = state
                        .leases
                        .get(&profile_id)
                        .is_some_and(|l| l.device_id == device_id);
                    if should_remove {
                        state.leases.remove(&profile_id);
                        if let Err((st, code, msg)) =
                            save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                        {
                            return err_resp(st, code, &msg, None);
                        }
                    }
                    return empty_resp(StatusCode::NO_CONTENT);
                }
            }

            // ---- /me/profiles/:id/session ----
            if parts.len() == 3 && parts[2] == "session" {
                if method == Method::GET {
                    let (prof, bound_proxy) = {
                        let mut guard = vault_mutex().lock().await;
                        let state = match load_vault_cached(
                            &mut guard,
                            &mut cfg,
                            &account_scope,
                            false,
                        )
                        .await
                        {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                        let Some(prof) = state.profiles.get(&profile_id).cloned() else {
                            return err_resp(
                                StatusCode::NOT_FOUND,
                                "not_found",
                                "profile not found",
                                None,
                            );
                        };
                        let Some(lease) = active_lease(state, &profile_id, now) else {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "no_lease",
                                "take a lease before reading or writing a session",
                                None,
                            );
                        };
                        if lease.device_id != device_id {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "leased",
                                "open on another device",
                                Some(json!({ "lease": format_lease(lease) })),
                            );
                        }
                        let bound = prof
                            .card
                            .bound_proxy()
                            .and_then(|pid| state.proxies.get(pid))
                            .cloned();
                        (prof, bound)
                    };

                    let mut raw_zip = Vec::new();
                    if prof.session_rev > 0 && prof.session_size > 0 {
                        let key = prof
                            .session_key
                            .clone()
                            .unwrap_or_else(|| session_object_key(&profile_id));
                        match providers::get_object(&mut cfg, &key).await {
                            Ok(Some(enc)) => {
                                let pass = (!cfg.sync_passphrase.trim().is_empty())
                                    .then_some(cfg.sync_passphrase.as_str());
                                match crypto::open_bytes(&enc, &account_scope, pass) {
                                    Ok(dec) => raw_zip = dec,
                                    Err(e) => {
                                        return err_resp(
                                            StatusCode::FORBIDDEN,
                                            "forbidden",
                                            &format!("{e:#}"),
                                            None,
                                        );
                                    }
                                }
                            }
                            Ok(None) => {}
                            Err(e) => {
                                return err_resp(
                                    StatusCode::BAD_GATEWAY,
                                    "bad_request",
                                    &format!("{e:#}"),
                                    None,
                                );
                            }
                        }
                    }

                    let proxy_val = bound_proxy.map(|px| {
                        json!({
                            "id": px.id,
                            "name": px.name,
                            "kind": px.kind,
                            "country": px.country,
                            "revision": px.revision,
                            "updated_at": px.updated_at,
                            "data": px.data,
                        })
                    });
                    let front_obj = json!({
                        "session_rev": prof.session_rev,
                        "size": raw_zip.len(),
                        "updated_at": prof.updated_at,
                        "updated_by": caller.user_id,
                        "proxy_id": prof.card.bound_proxy(),
                        "proxy": proxy_val,
                    });
                    let front_bytes = serde_json::to_vec(&front_obj).unwrap_or_default();
                    let mut payload = Vec::with_capacity(4 + front_bytes.len() + raw_zip.len());
                    payload.extend_from_slice(&(front_bytes.len() as u32).to_be_bytes());
                    payload.extend_from_slice(&front_bytes);
                    payload.extend_from_slice(&raw_zip);

                    return Response::builder()
                        .status(StatusCode::OK)
                        .header(CONTENT_TYPE, "application/vnd.shardx.session")
                        .header(CACHE_CONTROL, "no-store")
                        .header(CONTENT_LENGTH, payload.len().to_string())
                        .body(Full::new(Bytes::from(payload)))
                        .unwrap();
                }

                if method == Method::PUT {
                    let base_rev = query_param(query.as_deref(), "base_session_rev")
                        .and_then(|s| s.parse::<u64>().ok())
                        .unwrap_or(0);
                    let raw_zip = match read_body_limited(req, SESSION_MAX_BYTES).await {
                        Ok(b) => b,
                        Err(resp) => return resp,
                    };

                    // Pre-check lease & base_session_rev before uploading the encrypted blob
                    {
                        let mut guard = vault_mutex().lock().await;
                        let state = match load_vault_cached(
                            &mut guard,
                            &mut cfg,
                            &account_scope,
                            true,
                        )
                        .await
                        {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                        let Some(prof) = state.profiles.get(&profile_id) else {
                            return err_resp(
                                StatusCode::NOT_FOUND,
                                "not_found",
                                "profile not found",
                                None,
                            );
                        };
                        let Some(lease) = active_lease(state, &profile_id, now) else {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "no_lease",
                                "take a lease before reading or writing a session",
                                None,
                            );
                        };
                        if lease.device_id != device_id {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "leased",
                                "open on another device",
                                Some(json!({ "lease": format_lease(lease) })),
                            );
                        }
                        if base_rev != prof.session_rev {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "stale",
                                "session changed on another device",
                                Some(json!({ "current_session_rev": prof.session_rev })),
                            );
                        }
                    }

                    let raw_size = raw_zip.len() as u64;
                    let skey = session_object_key(&profile_id);
                    let pass = (!cfg.sync_passphrase.trim().is_empty())
                        .then_some(cfg.sync_passphrase.as_str());
                    let sealed = match crypto::seal_bytes(&raw_zip, &account_scope, pass, false) {
                        Ok(s) => s,
                        Err(e) => {
                            return err_resp(
                                StatusCode::INTERNAL_SERVER_ERROR,
                                "bad_request",
                                &format!("{e:#}"),
                                None,
                            );
                        }
                    };
                    if let Err(e) = providers::put_object(&mut cfg, &skey, sealed).await {
                        return err_resp(
                            StatusCode::BAD_GATEWAY,
                            "bad_request",
                            &format!("{e:#}"),
                            None,
                        );
                    }

                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let Some(prof) = state.profiles.get_mut(&profile_id) else {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "profile not found", None);
                    };
                    if base_rev != prof.session_rev {
                        return err_resp(
                            StatusCode::CONFLICT,
                            "stale",
                            "session changed concurrently",
                            Some(json!({ "current_session_rev": prof.session_rev })),
                        );
                    }
                    let next_rev = prof.session_rev + 1;
                    prof.session_rev = next_rev;
                    prof.session_size = raw_size;
                    prof.session_key = Some(skey);
                    prof.updated_at = now;
                    if let Some(lease) = state.leases.get_mut(&profile_id) {
                        if lease.device_id == device_id {
                            lease.expires_at = now + LEASE_TTL_SECS;
                        }
                    }
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    return json_resp(
                        StatusCode::OK,
                        json!({
                            "session_rev": next_rev,
                            "size": raw_size,
                            "updated_at": now,
                            "updated_by": caller.user_id,
                        }),
                    );
                }
            }
        }
    }

    // ---- /me/proxies/... ----
    if parts[0] == "proxies" {
        if parts.len() == 1 && method == Method::GET {
            let mut guard = vault_mutex().lock().await;
            let state = match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                Ok(s) => s,
                Err((st, code, msg)) => return err_resp(st, code, &msg, None),
            };
            let mut rows: Vec<&VaultProxy> = state.proxies.values().collect();
            rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
            let out: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    json!({
                        "id": r.id,
                        "name": r.name,
                        "kind": r.kind,
                        "country": r.country,
                        "revision": r.revision,
                        "updated_at": r.updated_at,
                    })
                })
                .collect();
            return json_resp(StatusCode::OK, Value::Array(out));
        }

        if parts.len() == 2 {
            let Some(proxy_id) = decode_seg(parts[1]) else {
                return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid proxy id", None);
            };

            if method == Method::GET {
                let mut guard = vault_mutex().lock().await;
                let state =
                    match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                        Ok(s) => s,
                        Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                    };
                let Some(r) = state.proxies.get(&proxy_id) else {
                    return err_resp(StatusCode::NOT_FOUND, "not_found", "proxy not found", None);
                };
                return json_resp(
                    StatusCode::OK,
                    json!({
                        "id": r.id,
                        "name": r.name,
                        "kind": r.kind,
                        "country": r.country,
                        "revision": r.revision,
                        "updated_at": r.updated_at,
                        "data": r.data,
                    }),
                );
            }

            if method == Method::PUT {
                let raw = match read_body_limited(req, JSON_BODY_MAX_BYTES).await {
                    Ok(b) => b,
                    Err(resp) => return resp,
                };
                let Ok(body) = serde_json::from_slice::<Value>(&raw) else {
                    return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid JSON body", None);
                };
                let name = body
                    .get("name")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .unwrap_or("")
                    .to_string();
                if name.is_empty() {
                    return err_resp(
                        StatusCode::BAD_REQUEST,
                        "bad_request",
                        "proxy name is required",
                        None,
                    );
                }
                let kind = body
                    .get("kind")
                    .and_then(Value::as_str)
                    .unwrap_or("socks5")
                    .to_string();
                let country = body
                    .get("country")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let data = body
                    .get("data")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let base_rev = body
                    .get("base_revision")
                    .and_then(Value::as_u64)
                    .unwrap_or(0);

                let mut guard = vault_mutex().lock().await;
                let state =
                    match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                        Ok(s) => s,
                        Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                    };

                if let Some(existing) = state.proxies.get(&proxy_id).cloned() {
                    if base_rev != existing.revision {
                        return err_resp(
                            StatusCode::CONFLICT,
                            "stale",
                            "changed since you read it",
                            Some(json!({ "current_revision": existing.revision })),
                        );
                    }
                    let next_rev = existing.revision + 1;
                    state.proxies.insert(
                        proxy_id.clone(),
                        VaultProxy {
                            id: proxy_id.clone(),
                            name: name.clone(),
                            kind: kind.clone(),
                            country: country.clone(),
                            revision: next_rev,
                            updated_at: now,
                            data,
                        },
                    );
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    return json_resp(
                        StatusCode::OK,
                        json!({
                            "id": proxy_id,
                            "name": name,
                            "kind": kind,
                            "country": country,
                            "revision": next_rev,
                            "updated_at": now,
                        }),
                    );
                }

                if base_rev != 0 {
                    return err_resp(StatusCode::NOT_FOUND, "not_found", "proxy not found", None);
                }
                state.proxies.insert(
                    proxy_id.clone(),
                    VaultProxy {
                        id: proxy_id.clone(),
                        name: name.clone(),
                        kind: kind.clone(),
                        country: country.clone(),
                        revision: 1,
                        updated_at: now,
                        data,
                    },
                );
                if let Err((st, code, msg)) =
                    save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                {
                    return err_resp(st, code, &msg, None);
                }
                return json_resp(
                    StatusCode::CREATED,
                    json!({
                        "id": proxy_id,
                        "name": name,
                        "kind": kind,
                        "country": country,
                        "revision": 1,
                        "updated_at": now,
                    }),
                );
            }

            if method == Method::DELETE {
                let base_param = query_param(query.as_deref(), "base_revision")
                    .and_then(|s| s.parse::<u64>().ok());
                let mut guard = vault_mutex().lock().await;
                let state =
                    match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                        Ok(s) => s,
                        Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                    };
                let Some(existing) = state.proxies.get(&proxy_id) else {
                    return err_resp(StatusCode::NOT_FOUND, "not_found", "proxy not found", None);
                };
                if let Some(base) = base_param {
                    if base != existing.revision {
                        return err_resp(
                            StatusCode::CONFLICT,
                            "stale",
                            "changed since you read it",
                            Some(json!({ "current_revision": existing.revision })),
                        );
                    }
                }
                state.proxies.remove(&proxy_id);
                if let Err((st, code, msg)) =
                    save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                {
                    return err_resp(st, code, &msg, None);
                }
                return empty_resp(StatusCode::NO_CONTENT);
            }
        }
    }

    // ---- /me/folders/... ----
    if parts[0] == "folders" {
        if parts.len() == 1 && method == Method::GET {
            let mut guard = vault_mutex().lock().await;
            let state = match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                Ok(s) => s,
                Err((st, code, msg)) => return err_resp(st, code, &msg, None),
            };
            let out: Vec<Value> = state
                .folders
                .values()
                .map(|f| json!({ "name": f.name, "color": f.color }))
                .collect();
            return json_resp(StatusCode::OK, Value::Array(out));
        }

        if parts.len() == 1 && method == Method::POST {
            let raw = match read_body_limited(req, JSON_BODY_MAX_BYTES).await {
                Ok(b) => b,
                Err(resp) => return resp,
            };
            let Ok(body) = serde_json::from_slice::<Value>(&raw) else {
                return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid JSON body", None);
            };
            let name = body
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("")
                .to_string();
            if name.is_empty() {
                return err_resp(
                    StatusCode::BAD_REQUEST,
                    "bad_request",
                    "folder name is required",
                    None,
                );
            }
            let color = body
                .get("color")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let mut guard = vault_mutex().lock().await;
            let state = match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                Ok(s) => s,
                Err((st, code, msg)) => return err_resp(st, code, &msg, None),
            };
            state.folders.insert(
                name.clone(),
                VaultFolder {
                    name: name.clone(),
                    color: color.clone(),
                    updated_at: now,
                },
            );
            if let Err((st, code, msg)) =
                save_vault_cached(&mut guard, &mut cfg, &account_scope).await
            {
                return err_resp(st, code, &msg, None);
            }
            return json_resp(StatusCode::CREATED, json!({ "name": name, "color": color }));
        }

        if parts.len() == 2 {
            let Some(folder_name) = decode_seg(parts[1]) else {
                return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid folder name", None);
            };

            if method == Method::PATCH {
                let raw = match read_body_limited(req, JSON_BODY_MAX_BYTES).await {
                    Ok(b) => b,
                    Err(resp) => return resp,
                };
                let Ok(body) = serde_json::from_slice::<Value>(&raw) else {
                    return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid JSON body", None);
                };
                let mut guard = vault_mutex().lock().await;
                let state =
                    match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                        Ok(s) => s,
                        Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                    };
                let Some(existing) = state.folders.get(&folder_name).cloned() else {
                    return err_resp(StatusCode::NOT_FOUND, "not_found", "folder not found", None);
                };
                let next_name = body
                    .get("name")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| existing.name.clone());
                let next_color = body
                    .get("color")
                    .and_then(Value::as_str)
                    .map(String::from)
                    .unwrap_or_else(|| existing.color.clone());

                if next_name != existing.name {
                    state.folders.remove(&existing.name);
                    for p in state.profiles.values_mut() {
                        if p.folder == existing.name {
                            p.folder = next_name.clone();
                            p.updated_at = now;
                        }
                    }
                }
                state.folders.insert(
                    next_name.clone(),
                    VaultFolder {
                        name: next_name.clone(),
                        color: next_color.clone(),
                        updated_at: now,
                    },
                );
                if let Err((st, code, msg)) =
                    save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                {
                    return err_resp(st, code, &msg, None);
                }
                return json_resp(
                    StatusCode::OK,
                    json!({ "name": next_name, "color": next_color }),
                );
            }

            if method == Method::DELETE {
                let mut guard = vault_mutex().lock().await;
                let state =
                    match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                        Ok(s) => s,
                        Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                    };
                if state.profiles.values().any(|p| p.folder == folder_name) {
                    return err_resp(
                        StatusCode::CONFLICT,
                        "conflict",
                        "folder still contains profiles",
                        None,
                    );
                }
                state.folders.remove(&folder_name);
                if let Err((st, code, msg)) =
                    save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                {
                    return err_resp(st, code, &msg, None);
                }
                return empty_resp(StatusCode::NO_CONTENT);
            }
        }
    }

    // ---- /me/items/:kind/... ----
    if parts[0] == "items" && parts.len() >= 2 {
        let kind = parts[1];
        if !ALLOWED_ITEM_KINDS.contains(&kind) {
            return err_resp(StatusCode::NOT_FOUND, "not_found", "unknown item kind", None);
        }

        if parts.len() == 2 && method == Method::GET {
            let mut guard = vault_mutex().lock().await;
            let state = match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                Ok(s) => s,
                Err((st, code, msg)) => return err_resp(st, code, &msg, None),
            };
            let mut rows: Vec<&VaultItem> = state
                .items
                .get(kind)
                .map(|m| m.values().collect())
                .unwrap_or_default();
            rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
            let out: Vec<Value> = rows.into_iter().map(format_item_row).collect();
            return json_resp(StatusCode::OK, Value::Array(out));
        }

        if parts.len() >= 3 {
            let Some(item_id) = decode_seg(parts[2]) else {
                return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid item id", None);
            };

            if parts.len() == 3 {
                if method == Method::GET {
                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let Some(row) = state.items.get(kind).and_then(|m| m.get(&item_id)) else {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "item not found", None);
                    };
                    return json_resp(StatusCode::OK, format_item_row(row));
                }

                if method == Method::PUT {
                    let raw = match read_body_limited(req, JSON_BODY_MAX_BYTES).await {
                        Ok(b) => b,
                        Err(resp) => return resp,
                    };
                    let Ok(body) = serde_json::from_slice::<Value>(&raw) else {
                        return err_resp(StatusCode::BAD_REQUEST, "bad_request", "invalid JSON body", None);
                    };
                    let name: String = body
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .chars()
                        .take(200)
                        .collect();
                    let data = body
                        .get("data")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let base_rev = body.get("base_revision").and_then(Value::as_u64);

                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let bucket = state.items.entry(kind.to_string()).or_default();

                    if let Some(existing) = bucket.get(&item_id).cloned() {
                        if let Some(base) = base_rev {
                            if base != existing.revision {
                                return err_resp(
                                    StatusCode::CONFLICT,
                                    "stale",
                                    "changed since you read it",
                                    Some(json!({ "current_revision": existing.revision })),
                                );
                            }
                        }
                        let next_rev = existing.revision + 1;
                        bucket.insert(
                            item_id.clone(),
                            VaultItem {
                                id: item_id.clone(),
                                name: name.clone(),
                                revision: next_rev,
                                updated_at: now,
                                data,
                                package_rev: existing.package_rev,
                                package_size: existing.package_size,
                                package_key: existing.package_key,
                            },
                        );
                        if let Err((st, code, msg)) =
                            save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                        {
                            return err_resp(st, code, &msg, None);
                        }
                        return json_resp(
                            StatusCode::OK,
                            json!({
                                "id": item_id,
                                "name": name,
                                "revision": next_rev,
                                "updated_at": now,
                            }),
                        );
                    }

                    if let Some(base) = base_rev {
                        if base != 0 {
                            return err_resp(StatusCode::NOT_FOUND, "not_found", "item not found", None);
                        }
                    }
                    bucket.insert(
                        item_id.clone(),
                        VaultItem {
                            id: item_id.clone(),
                            name: name.clone(),
                            revision: 1,
                            updated_at: now,
                            data,
                            package_rev: 0,
                            package_size: 0,
                            package_key: None,
                        },
                    );
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    return json_resp(
                        StatusCode::CREATED,
                        json!({
                            "id": item_id,
                            "name": name,
                            "revision": 1,
                            "updated_at": now,
                        }),
                    );
                }

                if method == Method::DELETE {
                    let base_param = query_param(query.as_deref(), "base_revision")
                        .and_then(|s| s.parse::<u64>().ok());
                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let Some(existing) =
                        state.items.get(kind).and_then(|m| m.get(&item_id)).cloned()
                    else {
                        return err_resp(StatusCode::NOT_FOUND, "not_found", "item not found", None);
                    };
                    if let Some(base) = base_param {
                        if base != existing.revision {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "stale",
                                "changed since you read it",
                                Some(json!({ "current_revision": existing.revision })),
                            );
                        }
                    }
                    if let Some(m) = state.items.get_mut(kind) {
                        m.remove(&item_id);
                    }
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    drop(guard);
                    if let Some(pkey) = existing.package_key {
                        let _ = providers::delete_object(&mut cfg, &pkey).await;
                    }
                    return empty_resp(StatusCode::NO_CONTENT);
                }
            }

            // ---- /me/items/extension/:id/package ----
            if parts.len() == 4 && kind == "extension" && parts[3] == "package" {
                if method == Method::GET {
                    let ext = {
                        let mut guard = vault_mutex().lock().await;
                        let state = match load_vault_cached(
                            &mut guard,
                            &mut cfg,
                            &account_scope,
                            false,
                        )
                        .await
                        {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                        let Some(ext) = state
                            .items
                            .get("extension")
                            .and_then(|m| m.get(&item_id))
                            .cloned()
                        else {
                            return err_resp(
                                StatusCode::NOT_FOUND,
                                "not_found",
                                "extension not found",
                                None,
                            );
                        };
                        ext
                    };
                    if ext.package_rev == 0 {
                        return err_resp(
                            StatusCode::NOT_FOUND,
                            "not_found",
                            "extension package not uploaded yet",
                            None,
                        );
                    }
                    let pkey = ext
                        .package_key
                        .unwrap_or_else(|| package_object_key(&item_id));
                    let Some(enc) = (match providers::get_object(&mut cfg, &pkey).await {
                        Ok(v) => v,
                        Err(e) => {
                            return err_resp(
                                StatusCode::BAD_GATEWAY,
                                "bad_request",
                                &format!("{e:#}"),
                                None,
                            );
                        }
                    }) else {
                        return err_resp(
                            StatusCode::NOT_FOUND,
                            "not_found",
                            "extension package missing",
                            None,
                        );
                    };
                    let pass = (!cfg.sync_passphrase.trim().is_empty())
                        .then_some(cfg.sync_passphrase.as_str());
                    let raw = match crypto::open_bytes(&enc, &account_scope, pass) {
                        Ok(b) => b,
                        Err(e) => {
                            return err_resp(
                                StatusCode::FORBIDDEN,
                                "forbidden",
                                &format!("{e:#}"),
                                None,
                            );
                        }
                    };
                    return Response::builder()
                        .status(StatusCode::OK)
                        .header(CONTENT_TYPE, "application/zip")
                        .header(CACHE_CONTROL, "no-store")
                        .header("x-package-rev", ext.package_rev.to_string())
                        .header(CONTENT_LENGTH, raw.len().to_string())
                        .body(Full::new(Bytes::from(raw)))
                        .unwrap();
                }

                if method == Method::PUT {
                    let base_pkg_rev = query_param(query.as_deref(), "base_package_rev")
                        .and_then(|s| s.parse::<u64>().ok())
                        .unwrap_or(0);
                    let raw_pkg = match read_body_limited(req, PACKAGE_MAX_BYTES).await {
                        Ok(b) => b,
                        Err(resp) => return resp,
                    };

                    {
                        let mut guard = vault_mutex().lock().await;
                        let state = match load_vault_cached(
                            &mut guard,
                            &mut cfg,
                            &account_scope,
                            false,
                        )
                        .await
                        {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                        let Some(ext) = state
                            .items
                            .get("extension")
                            .and_then(|m| m.get(&item_id))
                        else {
                            return err_resp(
                                StatusCode::NOT_FOUND,
                                "not_found",
                                "extension not found",
                                None,
                            );
                        };
                        if base_pkg_rev != ext.package_rev {
                            return err_resp(
                                StatusCode::CONFLICT,
                                "stale",
                                "extension package changed",
                                Some(json!({ "current_package_rev": ext.package_rev })),
                            );
                        }
                    }

                    let raw_size = raw_pkg.len() as u64;
                    let pkey = package_object_key(&item_id);
                    let pass = (!cfg.sync_passphrase.trim().is_empty())
                        .then_some(cfg.sync_passphrase.as_str());
                    let sealed = match crypto::seal_bytes(&raw_pkg, &account_scope, pass, false) {
                        Ok(s) => s,
                        Err(e) => {
                            return err_resp(
                                StatusCode::INTERNAL_SERVER_ERROR,
                                "bad_request",
                                &format!("{e:#}"),
                                None,
                            );
                        }
                    };
                    if let Err(e) = providers::put_object(&mut cfg, &pkey, sealed).await {
                        return err_resp(
                            StatusCode::BAD_GATEWAY,
                            "bad_request",
                            &format!("{e:#}"),
                            None,
                        );
                    }

                    let mut guard = vault_mutex().lock().await;
                    let state =
                        match load_vault_cached(&mut guard, &mut cfg, &account_scope, false).await {
                            Ok(s) => s,
                            Err((st, code, msg)) => return err_resp(st, code, &msg, None),
                        };
                    let Some(ext) = state
                        .items
                        .get_mut("extension")
                        .and_then(|m| m.get_mut(&item_id))
                    else {
                        return err_resp(
                            StatusCode::NOT_FOUND,
                            "not_found",
                            "extension not found",
                            None,
                        );
                    };
                    let next_rev = ext.package_rev + 1;
                    ext.package_rev = next_rev;
                    ext.package_size = raw_size;
                    ext.package_key = Some(pkey);
                    ext.updated_at = now;
                    if let Err((st, code, msg)) =
                        save_vault_cached(&mut guard, &mut cfg, &account_scope).await
                    {
                        return err_resp(st, code, &msg, None);
                    }
                    return json_resp(
                        StatusCode::OK,
                        json!({
                            "package_rev": next_rev,
                            "size": raw_size,
                            "updated_at": now,
                        }),
                    );
                }
            }
        }
    }

    err_resp(
        StatusCode::NOT_FOUND,
        "not_found",
        "unknown personal sync route",
        None,
    )
}

// ============================================================================
// Tauri Commands for Frontend Settings › Sync UI
// ============================================================================

#[tauri::command]
pub fn cloud_sync_get_config() -> Result<CloudSyncPublicView, String> {
    let cfg = load_config().map_err(|e| e.to_string())?;
    Ok(cfg.public_view())
}

#[tauri::command]
pub async fn cloud_sync_save_config(input: CloudSyncSaveInput) -> Result<CloudSyncPublicView, String> {
    Box::pin(async move {
        let prev = load_config().map_err(|e| e.to_string())?;
        let next = merge_input(prev.clone(), &input);
        next.validate_ready()?;

        // If switching to an external provider, verify connectivity first so we never bind a broken target
        if next.provider.is_external() {
            let mut probe_copy = next.clone();
            providers::probe_connection(&mut probe_copy)
                .await
                .map_err(|e| format!("{e:#}"))?;
        }

        let target_changed = prev.provider != next.provider
            || prev.cache_fingerprint() != next.cache_fingerprint()
            || prev.sync_passphrase != next.sync_passphrase;

        save_config_quiet(&next).map_err(|e| e.to_string())?;
        invalidate_vault_cache().await;

        if target_changed {
            crate::account::rebind_active_sync_provider().await?;
        } else {
            crate::space::sync::nudge();
        }

        let latest = load_config().map_err(|e| e.to_string())?;
        Ok(latest.public_view())
    })
    .await
}

#[tauri::command]
pub async fn cloud_sync_test_connection(
    input: Option<CloudSyncSaveInput>,
) -> Result<providers::CloudProbeInfo, String> {
    Box::pin(async move {
        let base = load_config().map_err(|e| e.to_string())?;
        let mut merged = match input {
            Some(ref inp) => merge_input(base, inp),
            None => base,
        };
        merged.validate_ready()?;
        providers::probe_connection(&mut merged)
            .await
            .map_err(|e| format!("{e:#}"))
    })
    .await
}

#[tauri::command]
pub async fn cloud_sync_google_connect(
    custom_client_id: Option<String>,
    custom_client_secret: Option<String>,
) -> Result<CloudSyncPublicView, String> {
    Box::pin(async move {
        let mut cfg = load_config().map_err(|e| e.to_string())?;
        if let Some(cid) = custom_client_id {
            cfg.google_custom_client_id = cid.trim().to_string();
        }
        if let Some(csec) = custom_client_secret {
            if !csec.trim().is_empty() {
                cfg.google_custom_client_secret = csec.trim().to_string();
            }
        }
        let _info = providers::google_oauth_connect(&mut cfg)
            .await
            .map_err(|e| format!("{e:#}"))?;
        save_config_quiet(&cfg).map_err(|e| e.to_string())?;
        invalidate_vault_cache().await;
        Ok(cfg.public_view())
    })
    .await
}

#[tauri::command]
pub async fn cloud_sync_google_disconnect() -> Result<CloudSyncPublicView, String> {
    Box::pin(async move {
        let mut cfg = load_config().map_err(|e| e.to_string())?;
        let was_active_gdrive = cfg.provider == CloudProviderKind::GoogleDrive;
        cfg.google_email.clear();
        cfg.google_access_token.clear();
        cfg.google_refresh_token.clear();
        cfg.google_token_expires_at = 0;
        cfg.google_folder_id.clear();
        if was_active_gdrive {
            cfg.provider = CloudProviderKind::LpbrowserCloud;
        }
        providers::clear_gdrive_cache();
        save_config_quiet(&cfg).map_err(|e| e.to_string())?;
        invalidate_vault_cache().await;
        if was_active_gdrive {
            crate::account::rebind_active_sync_provider().await?;
        }
        Ok(cfg.public_view())
    })
    .await
}

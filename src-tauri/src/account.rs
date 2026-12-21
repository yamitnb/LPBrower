//! Account-based authentication, per-account local workspace isolation, and
//! automatic multi-device browser profile & session synchronization.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, RwLock};

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::space::client::{Code, Method, TeamClient, TeamError};
use crate::space::live::Tell;
use crate::store;

/// Empty sandbox workspace active while signed out so no unauthenticated call
/// can read or write any user's profiles.
pub const UNAUTH_WORKSPACE: &str = "_logged_out";

pub const DEFAULT_SERVER_URL: &str = "https://browser.phamlam.io.vn";
const LEGACY_WORKERS_HOST: &str = "lpbrowser-sync.msngan.workers.dev";
const LEGACY_TYPO_HOST: &str = "brower.phamlam.io.vn";

/// Rewrite retired default hostnames (`*.workers.dev`, `brower.phamlam.io.vn`)
/// onto the canonical custom domain `https://browser.phamlam.io.vn`.
pub fn canonical_server_url(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.eq_ignore_ascii_case("https://lpbrowser-sync.msngan.workers.dev")
        || trimmed.eq_ignore_ascii_case("http://lpbrowser-sync.msngan.workers.dev")
        || trimmed.eq_ignore_ascii_case(LEGACY_WORKERS_HOST)
        || trimmed.eq_ignore_ascii_case("https://brower.phamlam.io.vn")
        || trimmed.eq_ignore_ascii_case("http://brower.phamlam.io.vn")
        || trimmed.eq_ignore_ascii_case(LEGACY_TYPO_HOST)
    {
        return DEFAULT_SERVER_URL.to_string();
    }
    trimmed.to_string()
}

fn default_rule_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AccountRules {
    #[serde(default = "default_rule_true")]
    pub cloud_sync: bool,
    #[serde(default = "default_rule_true")]
    pub proxy_socks5: bool,
    #[serde(default = "default_rule_true")]
    pub automation: bool,
    #[serde(default = "default_rule_true")]
    pub extensions: bool,
    #[serde(default = "default_rule_true")]
    pub api_access: bool,
    #[serde(default = "default_rule_true")]
    pub export_cookies: bool,
}

impl Default for AccountRules {
    fn default() -> Self {
        Self {
            cloud_sync: true,
            proxy_socks5: true,
            automation: true,
            extensions: true,
            api_access: true,
            export_cookies: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ManagedUser {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub company: String,
    #[serde(default)]
    pub plan_tier: Option<String>,
    #[serde(default)]
    pub rules: Option<AccountRules>,
    pub active: bool,
    #[serde(default)]
    pub expires_at: Option<u64>,
    #[serde(default)]
    pub started_at: Option<u64>,
    #[serde(default)]
    pub max_profiles: u64,
    #[serde(default)]
    pub max_devices: u64,
    #[serde(default)]
    pub note: String,
    pub created_at: u64,
    #[serde(default)]
    pub last_seen_at: Option<u64>,
    #[serde(default)]
    pub has_password: bool,
    #[serde(default)]
    pub profile_count: u64,
    #[serde(default)]
    pub device_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AdminSelfAccount {
    pub username: String,
    #[serde(default)]
    pub email: Option<String>,
    pub has_password: bool,
}

// Stable error prefixes read by the frontend login/password UI.
pub const ERR_INVALID_CREDENTIALS: &str = "auth_invalid_credentials";
pub const ERR_ACCOUNT_DISABLED: &str = "auth_account_disabled";
pub const ERR_ACCOUNT_EXPIRED: &str = "auth_account_expired";
pub const ERR_RATE_LIMITED: &str = "auth_rate_limited";
pub const ERR_SERVER_UNREACHABLE: &str = "auth_server_unreachable";
pub const ERR_NOT_LPBROWSER_SERVER: &str = "auth_not_lpbrowser_server";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AccountSession {
    pub server: String,
    pub team_id: String,
    pub team_name: String,
    pub user_id: String,
    pub username: String,
    #[serde(default)]
    pub email: Option<String>,
    pub display_name: String,
    pub admin: bool,
    #[serde(default)]
    pub plan_tier: Option<String>,
    #[serde(default)]
    pub rules: Option<AccountRules>,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub company: String,
    #[serde(default)]
    pub expires_at: Option<u64>,
    #[serde(default)]
    pub started_at: Option<u64>,
    #[serde(default)]
    pub max_profiles: u64,
    #[serde(default)]
    pub max_devices: u64,
    pub workspace_key: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct SavedAccount {
    #[serde(default)]
    active: Option<AccountSession>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    account_token: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    perm_key: Option<String>,
    #[serde(default)]
    last_server: Option<String>,
    #[serde(default)]
    last_username: Option<String>,
    #[serde(default)]
    device_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    session_lost_reason: Option<String>,
}

/// Caller context validated against the active LPBrowser account license.
pub struct CloudCallerSummary {
    pub user_id: String,
    pub display_name: String,
    pub admin: bool,
    pub max_profiles: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AccountState {
    pub session: Option<AccountSession>,
    pub last_server: String,
    pub last_username: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_lost_reason: Option<String>,
    pub has_legacy_local_data: bool,
}

fn edit_lock() -> std::sync::MutexGuard<'static, ()> {
    static LOCK: Mutex<()> = Mutex::new(());
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn cache_cell() -> &'static RwLock<Option<(PathBuf, SavedAccount)>> {
    static CELL: OnceLock<RwLock<Option<(PathBuf, SavedAccount)>>> = OnceLock::new();
    CELL.get_or_init(|| RwLock::new(None))
}

fn account_file_path() -> Result<PathBuf> {
    Ok(store::machine_local_root()?.join("account.json"))
}

fn write_private(path: &Path, body: &[u8]) -> Result<()> {
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let mut f = fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(path)
            .with_context(|| format!("write {}", path.display()))?;
        f.write_all(body)?;
        f.sync_all()?;
        Ok(())
    }
    #[cfg(not(unix))]
    {
        fs::write(path, body).with_context(|| format!("write {}", path.display()))
    }
}

fn load_saved() -> Result<SavedAccount> {
    let p = account_file_path()?;
    if let Some(s) = cache_cell()
        .read()
        .ok()
        .and_then(|g| g.as_ref().filter(|(at, _)| *at == p).map(|(_, s)| s.clone()))
    {
        return Ok(s);
    }
    let mut saved: SavedAccount = match fs::read(&p) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_default(),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => SavedAccount::default(),
        Err(e) => return Err(e).with_context(|| format!("read {}", p.display())),
    };
    let mut changed = false;
    if saved.device_id.is_empty() {
        saved.device_id = uuid::Uuid::new_v4().to_string();
        changed = true;
    }
    if let Some(active) = saved.active.as_mut() {
        let next = canonical_server_url(&active.server);
        if next != active.server {
            active.server = next;
            changed = true;
        }
        if saved.account_token.as_deref().map_or(true, str::is_empty) {
            if let Some(tok) = crate::team::sync_token_for_server(&active.server) {
                saved.account_token = Some(tok);
                changed = true;
            }
        }
    }
    if let Some(last) = saved.last_server.as_mut() {
        let next = canonical_server_url(last);
        if next != *last {
            *last = next;
            changed = true;
        }
    }
    if changed {
        let _ = save_saved(&saved);
    }
    if let Ok(mut g) = cache_cell().write() {
        *g = Some((p, saved.clone()));
    }
    Ok(saved)
}

fn save_saved(s: &SavedAccount) -> Result<()> {
    let p = account_file_path()?;
    let body = serde_json::to_vec_pretty(s)?;
    let tmp = p.with_extension("json.tmp");
    write_private(&tmp, &body)?;
    fs::rename(&tmp, &p).with_context(|| format!("replace {}", p.display()))?;
    if let Ok(mut g) = cache_cell().write() {
        *g = Some((p, s.clone()));
    }
    Ok(())
}

/// Short deterministic workspace directory name (`acct_<16_hex>`, 21 chars)
/// so Chromium profile paths inside `accounts/<key>/user-data/` stay short on Windows.
pub fn workspace_key_of(team_id: &str, user_id: &str) -> String {
    let digest = Sha256::digest(format!("{team_id}:{user_id}").as_bytes());
    let hex: String = digest.iter().take(8).map(|b| format!("{b:02x}")).collect();
    format!("acct_{hex}")
}

/// Normalize server URL: prepends `http://` for loopback/IP hosts or `https://` for domains,
/// and strips any trailing `/`.
pub fn normalize_server_url(raw: &str) -> Result<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        bail!("server address is required");
    }
    let with_scheme = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        let host_part = trimmed.split('/').next().unwrap_or(trimmed).split(':').next().unwrap_or(trimmed);
        let is_local_or_ip = host_part.eq_ignore_ascii_case("localhost")
            || host_part.starts_with('[')
            || host_part.parse::<std::net::Ipv4Addr>().is_ok();
        if is_local_or_ip {
            format!("http://{trimmed}")
        } else {
            format!("https://{trimmed}")
        }
    };
    let base = crate::team::server_base(&with_scheme)?;
    Ok(canonical_server_url(&base))
}

/// Check if pre-account legacy profiles exist in `machine_config_root()/profiles`.
pub fn has_legacy_local_data() -> bool {
    let Ok(root) = store::machine_config_root() else { return false };
    if root.join(".legacy-imported").exists() {
        return false;
    }
    let Ok(rd) = fs::read_dir(root.join("profiles")) else { return false };
    rd.flatten().any(|e| {
        e.path()
            .extension()
            .and_then(|x| x.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    })
}

/// Apply the active workspace's custom `data_root` if configured in its `settings.json`,
/// automatically healing any profiles stranded at the flat base path by older builds.
pub fn apply_workspace_data_root(workspace_key: Option<&str>) {
    let Some(ws) = workspace_key.filter(|k| !k.is_empty() && *k != UNAUTH_WORKSPACE) else {
        store::set_data_root(None);
        return;
    };
    if let Ok(s) = crate::settings::load() {
        if let Some(root) = s.data_root.as_deref().filter(|r| !r.is_empty()) {
            let base = PathBuf::from(root);
            let target = store::resolve_workspace_data_root(&base, Some(ws));
            store::heal_flat_data_root_into_workspace(&base, &target);
            store::set_data_root(Some(target));
            return;
        }
    }
    store::set_data_root(None);
}

/// Called once in Tauri `setup()` before reading settings or profiles.
pub fn restore_at_start() {
    let saved = load_saved().unwrap_or_default();
    match &saved.active {
        Some(sess) => {
            store::set_account_workspace(Some(sess.workspace_key.clone()));
            apply_workspace_data_root(Some(&sess.workspace_key));
            if let Some(tok) = saved.account_token.as_deref().filter(|t| !t.is_empty()) {
                let pkey = saved
                    .perm_key
                    .as_deref()
                    .unwrap_or(crate::space::client::NATIVE_HTTPS_KEY);
                let (sync_srv, sync_tok, sync_team) =
                    crate::cloud_sync::effective_sync_binding(&sess.server, tok, &sess.team_id);
                if !crate::team::sync_matches(&sync_srv, &sync_tok) {
                    let _ = crate::team::bind_account_session(
                        &sync_srv,
                        &sync_tok,
                        pkey,
                        &sync_team,
                        &sess.team_name,
                        &sess.user_id,
                        sess.admin,
                        Some(&saved.device_id),
                    );
                }
            }
        }
        None => {
            store::set_account_workspace(Some(UNAUTH_WORKSPACE.to_string()));
            store::set_data_root(None);
        }
    }
}

/// Return the authenticated LPBrowser server URL and bearer token (always pointing to
/// `https://browser.phamlam.io.vn` or the account's auth server, never a virtual cloud host).
pub fn active_server_and_token() -> Option<(String, String)> {
    let s = load_saved().ok()?;
    let sess = s.active?;
    let tok = s
        .account_token
        .filter(|t| !t.is_empty())
        .or_else(|| crate::team::sync_token_for_server(&sess.server))?;
    Some((sess.server, tok))
}

/// Whether an LPBrowser account is currently signed in on this device.
pub fn is_signed_in() -> bool {
    load_saved().ok().and_then(|s| s.active).is_some()
}

/// Whether the active account session is allowed to use the local automation API.
/// Returns `true` when no session is loaded (e.g. unit tests) or when the signed-in
/// user is an admin or has `rules.api_access == true`.
pub fn can_use_api() -> bool {
    let Ok(s) = load_saved() else { return true };
    let Some(sess) = s.active else { return true };
    sess.admin || sess.rules.as_ref().map(|r| r.api_access).unwrap_or(true)
}

/// Whether the active account session is allowed to export cookies.
pub fn can_export_cookies() -> bool {
    let Ok(s) = load_saved() else { return true };
    let Some(sess) = s.active else { return true };
    sess.admin || sess.rules.as_ref().map(|r| r.export_cookies).unwrap_or(true)
}

/// Enforce account license status, expiration, and `rules.cloud_sync` before serving `/me/*`
/// over an external Cloud Sync provider (Google Drive, S3/R2, WebDAV, Local Cloud Folder).
pub fn check_cloud_sync_permission() -> Result<CloudCallerSummary, (u16, &'static str, String)> {
    let s = load_saved().map_err(|e| (500u16, "bad_request", e.to_string()))?;
    let Some(sess) = s.active else {
        return Err((
            401,
            "unauthorized",
            "Vui lòng đăng nhập tài khoản LPBrowser.".into(),
        ));
    };
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if !sess.admin {
        if let Some(exp) = sess.expires_at.filter(|v| *v > 0) {
            if now > exp {
                return Err((
                    403,
                    "account_expired",
                    "Tài khoản LPBrowser của bạn đã hết hạn sử dụng.".into(),
                ));
            }
        }
        if sess.rules.as_ref().is_some_and(|r| !r.cloud_sync) {
            return Err((
                403,
                "forbidden",
                "Gói tài khoản hiện tại không được cấp quyền Đồng bộ Cloud.".into(),
            ));
        }
    }
    Ok(CloudCallerSummary {
        user_id: sess.user_id,
        display_name: sess.display_name,
        admin: sess.admin,
        max_profiles: sess.max_profiles,
    })
}

fn account_http_client() -> Result<(TeamClient, AccountSession), String> {
    let saved = load_saved().map_err(|e| e.to_string())?;
    let sess = saved.active.ok_or_else(|| "not signed in".to_string())?;
    if let Some(tok) = saved
        .account_token
        .as_deref()
        .filter(|t| !t.is_empty())
        .map(str::to_owned)
        .or_else(|| crate::team::sync_token_for_server(&sess.server))
    {
        let c = TeamClient::for_account(
            &sess.server,
            &tok,
            &saved.device_id,
            saved.perm_key.as_deref(),
        );
        return Ok((c, sess));
    }
    let c = TeamClient::for_sync().map_err(|e| e.to_string())?;
    Ok((c, sess))
}

/// Re-bind personal `/me/*` sync when the user switches between LPBrowser Cloud,
/// Google Drive, S3/R2, WebDAV, or Local Cloud Folder in Settings › Sync.
pub async fn rebind_active_sync_provider() -> Result<(), String> {
    let (sess, acct_tok, perm_key, device_id) = {
        let saved = load_saved().map_err(|e| e.to_string())?;
        let sess = saved
            .active
            .ok_or_else(|| "Vui lòng đăng nhập tài khoản LPBrowser trước.".to_string())?;
        let tok = saved
            .account_token
            .filter(|t| !t.is_empty())
            .or_else(|| crate::team::sync_token_for_server(&sess.server))
            .ok_or_else(|| {
                "Không tìm thấy khóa phiên tài khoản — vui lòng đăng xuất và đăng nhập lại.".to_string()
            })?;
        let pkey = saved
            .perm_key
            .unwrap_or_else(|| crate::space::client::NATIVE_HTTPS_KEY.to_string());
        (sess, tok, pkey, saved.device_id)
    };

    crate::space::sync::prepare_provider_switch()
        .await
        .map_err(|e| e.to_string())?;

    let (sync_srv, sync_tok, sync_team) =
        crate::cloud_sync::effective_sync_binding(&sess.server, &acct_tok, &sess.team_id);
    let sync_perm_key = if crate::cloud_sync::load_config()
        .map(|c| c.provider.is_external())
        .unwrap_or(false)
    {
        crate::space::client::NATIVE_HTTPS_KEY
    } else {
        perm_key.as_str()
    };

    let st = crate::team::bind_account_session(
        &sync_srv,
        &sync_tok,
        sync_perm_key,
        &sync_team,
        &sess.team_name,
        &sess.user_id,
        sess.admin,
        Some(&device_id),
    )
    .map_err(|e| e.to_string())?;

    crate::space::live::restart_sync();
    let _ = crate::space::sync::activate_account_sync().await;
    crate::notify_event("space-changed", serde_json::to_value(&st.space).unwrap_or_default());
    emit_all_stores();
    Ok(())
}

pub fn state() -> Result<AccountState> {
    let s = load_saved()?;
    let has_legacy = s.active.is_some() && has_legacy_local_data();
    let last_server = match (&s.active, s.last_server.as_deref()) {
        (
            None,
            None
            | Some("")
            | Some("http://127.0.0.1:8787")
            | Some("https://lpbrowser-sync.msngan.workers.dev"),
        ) => DEFAULT_SERVER_URL.to_string(),
        (_, Some(srv)) if !srv.is_empty() => srv.to_string(),
        _ => DEFAULT_SERVER_URL.to_string(),
    };
    Ok(AccountState {
        session: s.active,
        last_server,
        last_username: s.last_username.unwrap_or_default(),
        session_lost_reason: s.session_lost_reason,
        has_legacy_local_data: has_legacy,
    })
}

fn translate_login_error(base: &str, e: TeamError) -> String {
    match e.code() {
        Some(Code::InvalidCredentials | Code::Unauthorized) => ERR_INVALID_CREDENTIALS.to_string(),
        Some(Code::SwitchedOff) => ERR_ACCOUNT_DISABLED.to_string(),
        Some(Code::AccountExpired) => ERR_ACCOUNT_EXPIRED.to_string(),
        Some(Code::RateLimited) => ERR_RATE_LIMITED.to_string(),
        _ => match e {
            TeamError::Offline(_) => format!("{ERR_SERVER_UNREACHABLE}:{base}"),
            TeamError::Garbled(_) => format!("{ERR_NOT_LPBROWSER_SERVER}:{base}"),
            other => other.to_string(),
        },
    }
}

fn emit_all_stores() {
    for topic in ["profiles", "proxies", "folders", "tags", "bookmarks", "extensions", "automation", "trash"] {
        crate::notify_store_changed(topic);
    }
}

/// Authenticate with the LPBrowser server, isolate local storage under this
/// account's workspace, connect real-time WebSocket & full cloud sync, and pull profiles.
pub async fn login(server: &str, username: &str, password: &str) -> Result<AccountState, String> {
    if crate::migrate::in_progress() || crate::reset::active() {
        return Err(crate::space::SWITCH_WHILE_MOVING.into());
    }
    if crate::launch::in_flight() > 0 {
        return Err(crate::space::SWITCH_WHILE_STARTING.into());
    }
    let target_srv = if server.trim().is_empty() { DEFAULT_SERVER_URL } else { server };
    let base = normalize_server_url(target_srv).map_err(|e| e.to_string())?;
    let clean_user = username.trim();
    if clean_user.is_empty() || password.is_empty() {
        return Err(ERR_INVALID_CREDENTIALS.into());
    }
    let device_id = {
        let _lock = edit_lock();
        load_saved().map(|s| s.device_id).unwrap_or_else(|_| uuid::Uuid::new_v4().to_string())
    };

    let ans = TeamClient::login(&base, clean_user, password, &device_id)
        .await
        .map_err(|e| translate_login_error(&base, e))?;

    // Close any open browsers/channels from a prior session before switching workspace.
    close_local_browsers().await;
    crate::space::live::stop_all();
    crate::space::cache::keep_only(None);
    crate::space::sync::reset_runtime();

    let workspace_key = workspace_key_of(&ans.team.id, &ans.account.id);
    store::set_account_workspace(Some(workspace_key.clone()));
    apply_workspace_data_root(Some(&workspace_key));
    if let Ok(s) = crate::settings::ensure_secret() {
        crate::api::set_secret(&s.api_secret);
    }

    let (sync_srv, sync_tok, sync_team) =
        crate::cloud_sync::effective_sync_binding(&base, &ans.token, &ans.team.id);
    let sync_perm_key = if sync_srv != base {
        crate::space::client::NATIVE_HTTPS_KEY
    } else {
        ans.perm_key.as_str()
    };

    let st = crate::team::bind_account_session(
        &sync_srv,
        &sync_tok,
        sync_perm_key,
        &sync_team,
        &ans.team.name,
        &ans.account.id,
        ans.account.admin,
        Some(&device_id),
    )
    .map_err(|e| e.to_string())?;

    let session = AccountSession {
        server: base.clone(),
        team_id: ans.team.id.clone(),
        team_name: ans.team.name.clone(),
        user_id: ans.account.id.clone(),
        username: ans.account.username.clone(),
        email: ans.account.email.clone(),
        display_name: ans.account.name.clone(),
        admin: ans.account.admin,
        plan_tier: ans.account.plan_tier.clone(),
        rules: ans.account.rules.clone(),
        phone: ans.account.phone.clone(),
        company: ans.account.company.clone(),
        expires_at: ans.account.expires_at,
        started_at: ans.account.started_at,
        max_profiles: ans.account.max_profiles,
        max_devices: ans.account.max_devices,
        workspace_key,
    };
    {
        let _lock = edit_lock();
        let mut saved = load_saved().unwrap_or_default();
        saved.active = Some(session);
        saved.account_token = Some(ans.token.clone());
        saved.perm_key = Some(ans.perm_key.clone());
        saved.last_server = Some(base);
        saved.last_username = Some(clean_user.to_string());
        saved.session_lost_reason = None;
        save_saved(&saved).map_err(|e| e.to_string())?;
    }

    crate::space::live::follow_joined();
    crate::space::live::follow_sync();
    crate::space::sync::start();
    let _ = crate::space::sync::activate_account_sync().await;
    if let crate::team::Space::Team { team_id } = &st.space {
        crate::space::cache::reload(team_id, crate::space::live::default_tell()).await;
    }

    let out = state().map_err(|e| e.to_string())?;
    crate::notify_event("account-changed", serde_json::to_value(&out).unwrap_or_default());
    crate::notify_event("space-changed", serde_json::to_value(&st.space).unwrap_or_default());
    emit_all_stores();
    Ok(out)
}

async fn close_local_browsers() {
    crate::space::open::close_all(crate::space::open::QUIT_WAIT).await;
    crate::space::profile::close_unsealed(crate::space::open::QUIT_WAIT).await;
    let tracker = crate::process::Tracker::shared();
    for r in tracker.running() {
        let _ = tracker.kill(&r.profile_id).await;
    }
}

/// Flush open browser sessions & pending cloud sync, then sign out and isolate workspace.
pub async fn logout() -> Result<AccountState, String> {
    if crate::migrate::in_progress() || crate::reset::active() {
        return Err(crate::space::SWITCH_WHILE_MOVING.into());
    }
    close_local_browsers().await;
    crate::space::sync::flush_for_logout().await;
    crate::space::live::stop_all();
    crate::space::cache::keep_only(None);
    crate::space::sync::reset_runtime();

    {
        let _lock = edit_lock();
        let mut saved = load_saved().unwrap_or_default();
        saved.active = None;
        saved.account_token = None;
        saved.perm_key = None;
        saved.session_lost_reason = None;
        save_saved(&saved).map_err(|e| e.to_string())?;
    }
    crate::cloud_sync::invalidate_vault_cache().await;
    crate::api::set_secret("");
    crate::proxy_tunnel::clear_all();

    store::set_account_workspace(Some(UNAUTH_WORKSPACE.to_string()));
    store::set_data_root(None);
    crate::team::bump_space_epoch();

    let out = state().map_err(|e| e.to_string())?;
    crate::notify_event("account-changed", serde_json::to_value(&out).unwrap_or_default());
    emit_all_stores();
    Ok(out)
}

/// Change the logged-in user's own password, rotating the session token seamlessly.
pub async fn change_password(current_password: &str, new_password: &str) -> Result<(), String> {
    let (c, sess) = account_http_client()?;
    #[derive(Deserialize)]
    struct Changed {
        token: String,
    }
    let body = json!({
        "current_password": current_password,
        "new_password": new_password,
    });
    let ans: Changed = match c.json(Method::POST, "/me/password", Some(&body)).await {
        Ok(a) => a,
        Err(e) if e.code() == Some(&Code::InvalidCredentials) => {
            return Err(ERR_INVALID_CREDENTIALS.to_string());
        }
        Err(e) => return Err(e.to_string()),
    };
    {
        let _lock = edit_lock();
        if let Ok(mut saved) = load_saved() {
            saved.account_token = Some(ans.token.clone());
            let _ = save_saved(&saved);
        }
    }
    crate::team::update_session_token(&sess.team_id, &ans.token).map_err(|e| e.to_string())?;
    crate::space::live::restart_sync();
    Ok(())
}

/// Save custom Views JSON into the account workspace so cloud sync replicates it to other devices.
pub fn sync_views(views: Value) -> Result<(), String> {
    let saved = load_saved().map_err(|e| e.to_string())?;
    if saved.active.is_none() {
        return Ok(());
    }
    let p = store::views_path().map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec_pretty(&views).map_err(|e| e.to_string())?;
    fs::write(&p, bytes).map_err(|e| e.to_string())?;
    crate::space::sync::touched();
    Ok(())
}

pub fn get_views() -> Result<Value, String> {
    let p = store::views_path().map_err(|e| e.to_string())?;
    match fs::read(&p) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(e.to_string()),
    }
}

fn copy_dir_all(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)?.flatten() {
        let ty = entry.file_type()?;
        let to = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_all(&entry.path(), &to)?;
        } else if ty.is_file() && !to.exists() {
            let _ = fs::copy(entry.path(), &to);
        }
    }
    Ok(())
}

/// Import legacy pre-account profiles & browser sessions on this PC into the active account
/// and schedule them for immediate cloud upload.
pub fn import_legacy_data() -> Result<usize, String> {
    let saved = load_saved().map_err(|e| e.to_string())?;
    if saved.active.is_none() {
        return Err("sign in first".into());
    }
    let legacy_root = store::machine_config_root().map_err(|e| e.to_string())?;
    let legacy_profiles = legacy_root.join("profiles");
    if !legacy_profiles.is_dir() {
        return Ok(0);
    }
    let dest_profiles = store::profiles_dir().map_err(|e| e.to_string())?;
    let dest_udd = store::user_data_root().map_err(|e| e.to_string())?;
    let legacy_udd = legacy_root.join("user-data");

    let mut imported = 0usize;
    let entries = fs::read_dir(&legacy_profiles).map_err(|e| e.to_string())?;
    for e in entries.flatten() {
        let path = e.path();
        if path.extension().and_then(|x| x.to_str()) != Some("json") {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()).map(str::to_owned) else {
            continue;
        };
        let target = dest_profiles.join(e.file_name());
        if !target.exists() && fs::copy(&path, &target).is_ok() {
            imported += 1;
            let src_u = legacy_udd.join(&stem);
            let dst_u = dest_udd.join(&stem);
            if src_u.is_dir() && !dst_u.exists() {
                let _ = copy_dir_all(&src_u, &dst_u);
                crate::space::sync::note_session_dirty(&stem);
            }
        }
    }

    for file_name in ["proxies.json", "bookmarks.json", "tags.json", "folders.json", "automation.json"] {
        let src = legacy_root.join(file_name);
        if let Ok(cfg) = store::config_root() {
            let dst = cfg.join(file_name);
            if src.is_file() && !dst.exists() {
                let _ = fs::copy(&src, &dst);
            }
        }
    }
    let legacy_ext = legacy_root.join("extensions");
    if legacy_ext.is_dir() {
        if let Ok(dest_ext) = store::extensions_dir() {
            let _ = copy_dir_all(&legacy_ext, &dest_ext);
        }
    }

    let _ = fs::write(legacy_root.join(".legacy-imported"), b"1");
    crate::space::sync::touched();
    emit_all_stores();
    Ok(imported)
}

/// Invoked by `space::live::follow_sync` when the cloud sync server disables this user
/// or rotates their password/token on another session.
pub fn on_sync_loss(reason: &str, tell: &Tell) {
    let matched = {
        let _lock = edit_lock();
        let Ok(mut saved) = load_saved() else { return };
        if saved.active.is_none() {
            return;
        }
        saved.active = None;
        saved.account_token = None;
        saved.perm_key = None;
        saved.session_lost_reason = Some(reason.to_string());
        let _ = save_saved(&saved);
        true
    };
    if !matched {
        return;
    }
    let _ = crate::team::sync_forget();
    crate::space::sync::reset_runtime();
    store::set_account_workspace(Some(UNAUTH_WORKSPACE.to_string()));
    store::set_data_root(None);
    crate::team::bump_space_epoch();
    if let Ok(st) = state() {
        tell("account-changed", serde_json::to_value(&st).unwrap_or_default());
    }
    tauri::async_runtime::spawn(async {
        let tracker = crate::process::Tracker::shared();
        for r in tracker.running() {
            let _ = tracker.kill(&r.profile_id).await;
        }
    });
}

/// Invoked by `space::live` when a joined team withdraws access.
pub fn on_live_loss(team_id: &str, reason: &str, tell: &Tell) {
    let matched = {
        let _lock = edit_lock();
        let Ok(saved) = load_saved() else { return };
        saved.active.as_ref().is_some_and(|a| a.team_id == team_id)
    };
    if matched {
        on_sync_loss(reason, tell);
    }
}

// ---- Standalone Admin User Account Management (decoupled from TeamPage) ----

fn admin_sync_client() -> Result<(TeamClient, AccountSession), String> {
    let (c, sess) = account_http_client()?;
    if !sess.admin {
        return Err("only the server admin can manage user accounts".to_string());
    }
    Ok((c, sess))
}

fn url_seg(s: &str) -> Result<String, String> {
    if matches!(s, "" | "." | "..") {
        return Err("invalid user id".into());
    }
    Ok(s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect())
}

pub async fn admin_users_list() -> Result<Vec<ManagedUser>, String> {
    let (c, _) = admin_sync_client()?;
    c.get::<Vec<ManagedUser>>("/admin/members")
        .await
        .map_err(|e| e.to_string())
}

#[allow(clippy::too_many_arguments)]
pub async fn admin_user_create(
    name: &str,
    username: Option<&str>,
    email: Option<&str>,
    password: &str,
    expires_at: Option<u64>,
    max_profiles: Option<u64>,
    note: Option<&str>,
    plan_tier: Option<&str>,
    rules: Option<AccountRules>,
    phone: Option<&str>,
    company: Option<&str>,
    max_devices: Option<u64>,
) -> Result<ManagedUser, String> {
    let (c, _) = admin_sync_client()?;
    let clean_user = username.map(str::trim).unwrap_or("");
    let clean_email = email.map(str::trim).unwrap_or("");
    let effective_user = if clean_user.is_empty() { clean_email } else { clean_user };
    if effective_user.is_empty() {
        return Err("username or email is required".into());
    }
    let clean_name = if name.trim().is_empty() { effective_user } else { name.trim() };
    let mut body = json!({
        "name": clean_name,
        "username": effective_user,
        "password": password,
    });
    if !clean_email.is_empty() {
        body["email"] = json!(clean_email);
    }
    if let Some(ts) = expires_at.filter(|v| *v > 0) {
        body["expires_at"] = json!(ts);
    }
    if let Some(mp) = max_profiles {
        body["max_profiles"] = json!(mp);
    }
    if let Some(md) = max_devices {
        body["max_devices"] = json!(md);
    }
    if let Some(pt) = plan_tier.map(str::trim).filter(|s| !s.is_empty()) {
        body["plan_tier"] = json!(pt);
    }
    if let Some(rl) = rules {
        body["rules"] = json!(rl);
    }
    if let Some(ph) = phone.map(str::trim).filter(|s| !s.is_empty()) {
        body["phone"] = json!(ph);
    }
    if let Some(co) = company.map(str::trim).filter(|s| !s.is_empty()) {
        body["company"] = json!(co);
    }
    if let Some(nt) = note.map(str::trim).filter(|s| !s.is_empty()) {
        body["note"] = json!(nt);
    }
    c.json::<ManagedUser>(Method::POST, "/admin/members", Some(&body))
        .await
        .map_err(|e| e.to_string())
}

#[allow(clippy::too_many_arguments)]
pub async fn admin_user_update(
    user_id: &str,
    name: Option<&str>,
    username: Option<&str>,
    email: Option<&str>,
    password: Option<&str>,
    expires_at: Option<u64>,
    clear_expiry: bool,
    max_profiles: Option<u64>,
    note: Option<&str>,
    revoke_sessions: bool,
    plan_tier: Option<&str>,
    rules: Option<AccountRules>,
    phone: Option<&str>,
    company: Option<&str>,
    max_devices: Option<u64>,
) -> Result<ManagedUser, String> {
    let (c, _) = admin_sync_client()?;
    let path = format!("/admin/members/{}/credentials", url_seg(user_id)?);
    let mut body = json!({});
    if let Some(n) = name.map(str::trim).filter(|s| !s.is_empty()) {
        body["name"] = json!(n);
    }
    if let Some(u) = username.map(str::trim).filter(|s| !s.is_empty()) {
        body["username"] = json!(u);
    }
    if let Some(em) = email {
        body["email"] = json!(em.trim());
    }
    if let Some(p) = password.filter(|s| !s.is_empty()) {
        body["password"] = json!(p);
    }
    if clear_expiry {
        body["expires_at"] = Value::Null;
    } else if let Some(ts) = expires_at.filter(|v| *v > 0) {
        body["expires_at"] = json!(ts);
    }
    if let Some(mp) = max_profiles {
        body["max_profiles"] = json!(mp);
    }
    if let Some(md) = max_devices {
        body["max_devices"] = json!(md);
    }
    if let Some(pt) = plan_tier.map(str::trim).filter(|s| !s.is_empty()) {
        body["plan_tier"] = json!(pt);
    }
    if let Some(rl) = rules {
        body["rules"] = json!(rl);
    }
    if let Some(ph) = phone {
        body["phone"] = json!(ph.trim());
    }
    if let Some(co) = company {
        body["company"] = json!(co.trim());
    }
    if let Some(nt) = note {
        body["note"] = json!(nt.trim());
    }
    if revoke_sessions {
        body["revoke_sessions"] = json!(true);
    }
    c.json::<ManagedUser>(Method::PUT, &path, Some(&body))
        .await
        .map_err(|e| e.to_string())
}

pub async fn admin_user_set_active(user_id: &str, active: bool) -> Result<ManagedUser, String> {
    let (c, _) = admin_sync_client()?;
    let path = format!("/admin/members/{}", url_seg(user_id)?);
    let body = json!({ "active": active });
    c.json::<ManagedUser>(Method::PATCH, &path, Some(&body))
        .await
        .map_err(|e| e.to_string())
}

pub async fn admin_user_delete(user_id: &str) -> Result<(), String> {
    let (c, _) = admin_sync_client()?;
    let path = format!("/admin/members/{}", url_seg(user_id)?);
    c.call(Method::DELETE, &path, None)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

pub async fn admin_self_get() -> Result<AdminSelfAccount, String> {
    let (c, _) = admin_sync_client()?;
    c.get::<AdminSelfAccount>("/admin/account")
        .await
        .map_err(|e| e.to_string())
}

pub async fn admin_self_update(
    username: Option<&str>,
    email: Option<&str>,
    new_password: Option<&str>,
) -> Result<AdminSelfAccount, String> {
    let (c, sess) = admin_sync_client()?;
    let mut body = json!({});
    if let Some(u) = username.map(str::trim).filter(|s| !s.is_empty()) {
        body["username"] = json!(u);
    }
    if let Some(em) = email {
        body["email"] = json!(em.trim());
    }
    if let Some(p) = new_password.filter(|s| !s.is_empty()) {
        body["new_password"] = json!(p);
    }
    #[derive(Deserialize)]
    struct WireAdminUpdated {
        username: String,
        #[serde(default)]
        email: Option<String>,
        has_password: bool,
        #[serde(default)]
        token: Option<String>,
    }
    let ans: WireAdminUpdated = c
        .json(Method::PATCH, "/admin/account", Some(&body))
        .await
        .map_err(|e| e.to_string())?;

    if let Some(tok) = ans.token.as_deref().filter(|t| !t.is_empty()) {
        {
            let _lock = edit_lock();
            if let Ok(mut saved) = load_saved() {
                saved.account_token = Some(tok.to_string());
                let _ = save_saved(&saved);
            }
        }
        crate::team::update_session_token(&sess.team_id, tok).map_err(|e| e.to_string())?;
        crate::space::live::restart_sync();
    }
    {
        let _lock = edit_lock();
        if let Ok(mut saved) = load_saved() {
            let mut changed = false;
            if let Some(active) = saved.active.as_mut() {
                if active.username != ans.username {
                    active.username = ans.username.clone();
                    changed = true;
                }
                if active.email != ans.email {
                    active.email = ans.email.clone();
                    changed = true;
                }
            }
            saved.last_username = Some(ans.username.clone());
            let _ = save_saved(&saved);
            if changed {
                if let Ok(st) = state() {
                    crate::notify_event("account-changed", serde_json::to_value(&st).unwrap_or_default());
                }
            }
        }
    }

    Ok(AdminSelfAccount {
        username: ans.username,
        email: ans.email,
        has_password: ans.has_password,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use shardbrowser_team_server::TestServer;

    #[tokio::test]
    async fn account_login_isolates_workspace_and_syncs_across_devices() {
        let server_dir = std::env::temp_dir().join(format!("lp-acct-srv-{}", uuid::Uuid::new_v4().simple()));
        let srv = TestServer::start(server_dir.clone()).await.unwrap();
        srv.server.set_admin_login("admin", "adminPass123").unwrap();

        // Device 1: starts signed out in _logged_out workspace, logs in as Admin, creates user "alice".
        {
            let _pc1 = crate::store::test_root("acct-pc1").with_config();
            restore_at_start();
            assert_eq!(store::account_workspace().as_deref(), Some(UNAUTH_WORKSPACE));
            assert!(state().unwrap().session.is_none());

            let err = login(&srv.url, "admin", "wrongPass").await.unwrap_err();
            assert_eq!(err, ERR_INVALID_CREDENTIALS);

            let admin_st = login(&srv.url, "admin", "adminPass123").await.unwrap();
            let admin_sess = admin_st.session.unwrap();
            assert!(admin_sess.admin);
            assert_eq!(admin_sess.username, "admin");
            assert!(
                crate::team::state().unwrap().teams.is_empty(),
                "account login must NOT auto-join or pollute Team list"
            );

            let created = admin_user_create(
                "Alice",
                Some("alice"),
                None,
                "alicePass123",
                None,
                None,
                None,
                None,
                None,
                None,
                None,
                None,
            )
                .await
                .unwrap();
            assert_eq!(created.username.as_deref(), Some("alice"));
            assert!(created.has_password);

            let listed = admin_users_list().await.unwrap();
            assert_eq!(listed.len(), 1);
            assert_eq!(listed[0].username.as_deref(), Some("alice"));

            // Switch from Admin to Alice on Device 1 and create data + Views.
            let alice_st = login(&srv.url, "alice", "alicePass123").await.unwrap();
            let alice_ws = alice_st.session.as_ref().unwrap().workspace_key.clone();
            assert_ne!(alice_ws, admin_sess.workspace_key);
            assert_eq!(store::account_workspace().as_deref(), Some(alice_ws.as_str()));
            assert!(
                crate::team::state().unwrap().teams.is_empty(),
                "Alice's workspace starts with zero joined Teams"
            );

            let t = crate::space::Ticket::now();
            crate::space::folders::add(crate::space::Door("folder_add"), &t, "Work").await.unwrap();
            let saved_proxy = crate::space::proxy::upsert(
                crate::space::Door("proxy_save"),
                &t,
                crate::space::proxy::ProxyEntry {
                    id: "px-alice-1".into(),
                    name: "Alice Proxy".into(),
                    kind: crate::space::proxy::ProxyKind::Socks5,
                    host: "198.51.100.10".into(),
                    port: 1080,
                    username: "u".into(),
                    password: "p".into(),
                    country: "US".into(),
                    notes: String::new(),
                },
            )
            .await
            .unwrap();
            assert_eq!(saved_proxy.id, "px-alice-1");

            let profile_json = json!({
                "_meta": {
                    "id": "prof-alice-1",
                    "folder": "Work",
                    "proxy_id": "px-alice-1",
                    "adblock": true
                },
                "name": "Alice Shop Profile",
                "notes": "Synced across PCs",
                "navigator": { "user_agent": "Mozilla/5.0" }
            });
            let mut stored: crate::space::profile::StoredProfile = serde_json::from_value(profile_json).unwrap();
            crate::space::profile::save_raw(&mut stored).unwrap();

            sync_views(json!({
                "version": 1,
                "views": [{ "id": "v-1", "name": "My Work", "pinned": true, "query": { "folder": "Work" } }]
            }))
            .unwrap();

            // Sign out: flushes Alice's workspace to the cloud server and locks local workspace.
            let out_st = logout().await.unwrap();
            assert!(out_st.session.is_none());
            assert_eq!(store::account_workspace().as_deref(), Some(UNAUTH_WORKSPACE));
            assert!(crate::space::profile::list_all().unwrap().is_empty(), "signed-out workspace has zero profiles");
        }

        // Device 2: brand new computer logs in as Alice and immediately receives her profiles, proxies, folders & views!
        {
            let _pc2 = crate::store::test_root("acct-pc2").with_config();
            restore_at_start();
            assert!(crate::space::profile::list_all().unwrap().is_empty());

            let st2 = login(&srv.url, "alice", "alicePass123").await.unwrap();
            assert_eq!(st2.session.as_ref().unwrap().username, "alice");

            let synced_profiles = crate::space::profile::list_all().unwrap();
            assert_eq!(synced_profiles.len(), 1);
            assert_eq!(synced_profiles[0].id, "prof-alice-1");
            assert_eq!(synced_profiles[0].name, "Alice Shop Profile");
            assert_eq!(synced_profiles[0].folder, "Work");
            assert_eq!(synced_profiles[0].proxy_id.as_deref(), Some("px-alice-1"));
            assert_eq!(synced_profiles[0].adblock, Some(true));

            let synced_proxies = crate::space::proxy::list().unwrap();
            assert_eq!(synced_proxies.len(), 1);
            assert_eq!(synced_proxies[0].host, "198.51.100.10");

            let synced_views = get_views().unwrap();
            assert_eq!(synced_views["views"][0]["name"], "My Work");

            // Alice moves her local storage folder on Device 2, simulates an app restart,
            // verifies zero profiles vanish and server sync stays healthy, then creates a
            // second profile in the moved folder and verifies it syncs to the server!
            let moved_base = _pc2.path.join("custom-storage-drive");
            {
                let _sync_guard = crate::space::sync::lock_for_migration().await;
                let moved_count = crate::migrate::run_with(&moved_base, &|_| {}).unwrap();
                assert!(moved_count >= 1);
            }
            crate::space::sync::after_data_root_moved();

            // Simulate full app restart after changing local storage path:
            store::set_data_root(None);
            restore_at_start();
            let after_restart = crate::space::profile::list_all().unwrap();
            assert_eq!(after_restart.len(), 1, "profile must remain intact after storage move + restart");
            assert_eq!(after_restart[0].id, "prof-alice-1");

            // Create a second profile in the moved storage folder and flush to server:
            let p2_json = json!({
                "_meta": { "id": "prof-alice-2", "folder": "Work" },
                "name": "Alice Moved Storage Profile"
            });
            let mut stored2: crate::space::profile::StoredProfile = serde_json::from_value(p2_json).unwrap();
            crate::space::profile::save_raw(&mut stored2).unwrap();
            crate::space::sync::flush_for_logout().await;
            let sync_st = crate::space::sync::state();
            assert_eq!(sync_st.status.error, None, "sync must have zero errors after storage move");

            // Alice changes her own password on Device 2 and verifies login works with the new password.
            change_password("alicePass123", "newSecret789").await.unwrap();
            logout().await.unwrap();
            assert!(login(&srv.url, "alice", "alicePass123").await.is_err());
            let st3 = login(&srv.url, "alice", "newSecret789").await.unwrap();
            assert_eq!(st3.session.unwrap().username, "alice");
            let both = crate::space::profile::list_all().unwrap();
            assert_eq!(both.len(), 2, "both original and post-migration profiles stay synced");
            logout().await.unwrap();
        }

        drop(srv);
        let _ = std::fs::remove_dir_all(&server_dir);
    }
}

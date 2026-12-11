//! Self-updater for LPBrower Launcher (`yamitnb/LPBrower` GitHub Releases).
//!
//! Supports in-place updates for:
//! - Windows portable `LPBrower.exe` (cross-drive stage + atomic same-volume swap + relaunch)
//! - Windows installed builds via NSIS `LPBrower_Setup_x64.exe` or `.msi`
//! - macOS `.app` bundle via `LPBrower_Launcher_macOS_arm64.app.tar.gz` (extract + swap + relaunch)
//! - Graceful fallback (`installable: false` + `release_url`) for debug builds or non-writable installs.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

const RELEASE_REPO: &str = "yamitnb/LPBrower";
const RELEASE_API_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);
const MIN_BINARY_SIZE: u64 = 1024 * 1024; // 1 MiB sanity floor for release assets
const BUILD_SHA: &str = env!("LPBROWSER_BUILD_SHA");
const BUILD_TIME_STR: &str = env!("LPBROWSER_BUILD_TIME");

/// Short 7-char Git commit SHA embedded into this binary at compile time (or `None` if unknown).
pub fn current_build_sha() -> Option<String> {
    let s = BUILD_SHA.trim().to_ascii_lowercase();
    if s.len() >= 7 && s.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(s[..7].to_string())
    } else {
        None
    }
}

/// Build/commit Unix timestamp embedded at compile time.
pub fn current_build_time() -> u64 {
    BUILD_TIME_STR.trim().parse::<u64>().unwrap_or(0)
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum InstallKind {
    PortableExe,
    ElevatedExe,
    WindowsInstaller,
    MacosApp,
    Manual,
}

impl InstallKind {
    pub fn as_str(self) -> &'static str {
        match self {
            InstallKind::PortableExe => "portable_exe",
            InstallKind::ElevatedExe => "elevated_exe",
            InstallKind::WindowsInstaller => "windows_installer",
            InstallKind::MacosApp => "macos_app",
            InstallKind::Manual => "manual",
        }
    }

    pub fn is_installable(self) -> bool {
        !matches!(self, InstallKind::Manual)
    }
}

/// What the UI receives from `launcher_update_offer`.
#[derive(Serialize, Clone, Debug)]
pub struct LauncherOffer {
    pub current: String,
    pub version: String,
    pub installable: bool,
    pub install_kind: String,
    pub asset_name: Option<String>,
    pub asset_size: Option<u64>,
    pub release_notes: Option<String>,
    pub release_url: Option<String>,
    pub published_at: Option<String>,
    /// Short 7-char Git commit SHA of the remote build (when published via `latest.json`).
    pub build_sha: Option<String>,
    /// Short 7-char Git commit SHA of the currently running binary.
    pub current_sha: Option<String>,
    /// True when the remote version matches `current` SemVer but carries a newer GitHub commit patch.
    pub is_patch: bool,
    /// Unique stable identifier for this release/patch (e.g. `2.1.6+43f6e11` or `2.1.7`).
    pub patch_id: String,
}

#[derive(Clone, Debug)]
struct ReleaseAsset {
    name: String,
    download_url: String,
    /// GitHub API asset endpoint (`.../releases/assets/<id>`), required for private repo downloads.
    api_url: Option<String>,
    size: u64,
    digest_sha256: Option<String>,
}

#[derive(Clone, Debug)]
struct FoundUpdate {
    offer: LauncherOffer,
    kind: InstallKind,
    download_url: Option<String>,
    api_url: Option<String>,
    auth_token: Option<String>,
    digest_sha256: Option<String>,
}

#[derive(Clone, Debug)]
struct DownloadedUpdate {
    patch_id: String,
    kind: InstallKind,
    path: PathBuf,
}

static FOUND: Mutex<Option<FoundUpdate>> = Mutex::new(None);
static DOWNLOADED: Mutex<Option<DownloadedUpdate>> = Mutex::new(None);

#[derive(Serialize, Clone)]
struct Progress {
    received: u64,
    total: Option<u64>,
    percent: u64,
}

fn norm_ver(v: &str) -> &str {
    v.trim().strip_prefix('v').unwrap_or(v.trim())
}

fn split_ver(s: &str) -> Vec<&str> {
    norm_ver(s)
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .split('.')
        .collect()
}

/// SemVer-aware numeric comparison (returns true if `latest` > `current`).
pub(crate) fn is_newer(latest: &str, current: &str) -> bool {
    let a = split_ver(latest);
    let b = split_ver(current);
    for i in 0..a.len().max(b.len()) {
        let x = a.get(i).copied().unwrap_or("0");
        let y = b.get(i).copied().unwrap_or("0");
        match (x.parse::<u64>(), y.parse::<u64>()) {
            (Ok(xn), Ok(yn)) => {
                if xn != yn {
                    return xn > yn;
                }
            }
            _ => {
                if x != y {
                    return x > y;
                }
            }
        }
    }
    false
}

fn norm_sha(raw: Option<&str>) -> Option<String> {
    let s = raw?.trim().to_ascii_lowercase();
    if s.len() >= 7 && s.chars().take(7).all(|c| c.is_ascii_hexdigit()) {
        Some(s[..7].to_string())
    } else {
        None
    }
}

/// Decide whether a remote release/manifest should be offered to this binary.
/// Returns:
/// - `Some(false)` when remote SemVer is strictly newer than `current_ver`
/// - `Some(true)` when remote SemVer equals `current_ver` and carries a newer GitHub commit patch
/// - `None` when the running binary is already up to date.
pub(crate) fn should_offer_update(
    latest_ver: &str,
    current_ver: &str,
    remote_sha: Option<&str>,
    remote_build_time: Option<u64>,
    current_sha: Option<&str>,
    current_build_time: u64,
) -> Option<bool> {
    if is_newer(latest_ver, current_ver) {
        return Some(false);
    }
    if norm_ver(latest_ver) != norm_ver(current_ver) {
        return None;
    }
    let r_sha = norm_sha(remote_sha)?;
    let r_time = remote_build_time.unwrap_or(0);
    match norm_sha(current_sha) {
        Some(c_sha) => {
            if r_sha == c_sha {
                return None;
            }
            // Guard against downgrading a fresher local build to an older CI build:
            // require remote build timestamp to be strictly newer than this binary's timestamp.
            if r_time > 0 && current_build_time > 0 && r_time <= current_build_time {
                return None;
            }
            Some(true)
        }
        None => {
            // Older binary compiled before commit-SHA embedding: offer the published patch build.
            if r_time > 0 { Some(true) } else { None }
        }
    }
}

fn sanitize_stage_segment(patch_id: &str) -> String {
    let clean: String = patch_id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '-' })
        .collect();
    if clean.is_empty() { "latest".to_string() } else { clean }
}

fn extract_platform_meta(body: &serde_json::Value, os: &str) -> (Option<String>, Option<u64>) {
    let plat = body.get("platforms").and_then(|p| p.get(os));
    let sha = plat
        .and_then(|p| p.get("commit_sha").or_else(|| p.get("sha")))
        .and_then(|v| v.as_str())
        .or_else(|| {
            // If `platforms` exists explicitly, do not fall back to top-level commit_sha
            // for an OS whose build wasn't published yet.
            if body.get("platforms").is_some() {
                None
            } else {
                body.get("commit_sha").or_else(|| body.get("sha")).and_then(|v| v.as_str())
            }
        });
    let ts = plat
        .and_then(|p| p.get("build_time"))
        .and_then(|v| v.as_u64())
        .or_else(|| {
            if body.get("platforms").is_some() {
                None
            } else {
                body.get("build_time").and_then(|v| v.as_u64())
            }
        });
    (norm_sha(sha), ts)
}
/// Directory under app data where downloaded launcher updates are staged.
fn updates_dir() -> Result<PathBuf, String> {
    let parent = dirs::data_dir().ok_or("platform data dir not available")?;
    #[cfg(not(test))]
    crate::store::migrate_legacy_dir(&parent);
    Ok(parent.join(crate::store::APP_DIR_NAME).join("updates"))
}

/// Check whether a directory can be written to by creating and deleting a probe file.
fn dir_is_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".lpb-write-probe-{}", std::process::id()));
    match fs::OpenOptions::new().write(true).create_new(true).open(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Detect whether the running Windows binary is an installed copy (NSIS/MSI)
/// rather than a standalone portable `LPBrower.exe`.
/// Note: `tauri build` patches the release `.exe` in place with `bundle_type`
/// when producing `.msi`/`.exe` installers, so we inspect the actual install
/// directory (`uninstall.exe`, Program Files, or `%LOCALAPPDATA%\LPBrower Launcher`)
/// instead of trusting `bundle_type()` alone.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn detect_windows_installed(exe_path: &Path) -> bool {
    if let Some(dir) = exe_path.parent() {
        if dir.join("uninstall.exe").is_file() {
            return true;
        }
        let lower = dir.to_string_lossy().to_ascii_lowercase().replace('/', "\\");
        if lower.contains("\\program files\\")
            || lower.contains("\\program files (x86)\\")
            || lower.ends_with("\\appdata\\local\\lpbrower launcher")
            || lower.ends_with("\\appdata\\local\\lpbrowser")
        {
            return true;
        }
    }
    false
}

/// Find the enclosing `.app` bundle on macOS from `current_exe()`.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn enclosing_macos_app(exe_path: &Path) -> Option<PathBuf> {
    let mut cur = exe_path.parent();
    while let Some(p) = cur {
        if p.extension().and_then(|e| e.to_str()) == Some("app") {
            return Some(p.to_path_buf());
        }
        cur = p.parent();
    }
    None
}

/// Pick the best release asset and direct in-place patching strategy for the current host.
///
/// Direct in-place binary patching is ALWAYS preferred over launching a reinstall wizard:
/// - Windows (writable dir — portable OR per-user installed): compressed patch `.zip` (3× smaller)
///   or `LPBrower.exe` → atomic in-place swap + automatic relaunch.
/// - Windows (protected dir like `Program Files`): compressed patch `.zip` or `LPBrower.exe`
///   → silent elevated in-place swap (`ElevatedExe`) + automatic relaunch (no setup wizard!).
/// - macOS (inside `.app` bundle): `.app.tar.gz` → atomic in-place `.app` swap (using admin
///   privileges only when parent dir is not writable) + automatic relaunch.
fn select_asset<'a>(
    assets: &'a [ReleaseAsset],
    os: &str,
    arch: &str,
    _prefer_installer: bool,
    target_writable: bool,
    allow_self_install: bool,
) -> (InstallKind, Option<&'a ReleaseAsset>) {
    let find_ci = |pred: &dyn Fn(&str) -> bool| -> Option<&'a ReleaseAsset> {
        assets.iter().find(|a| pred(&a.name.to_ascii_lowercase()))
    };

    if !allow_self_install {
        // Still pick a sensible asset for display/size info, but mark Manual.
        let picked = match os {
            "windows" => find_ci(&|n| {
                (n.ends_with(".zip") && (n.contains("update") || n.contains("patch")))
                    || n == "lpbrower.exe"
                    || (n.contains("setup") && n.ends_with(".exe"))
            }),
            "macos" => find_ci(&|n| n.ends_with(".app.tar.gz") || n.ends_with(".dmg")),
            _ => None,
        };
        return (InstallKind::Manual, picked);
    }

    match os {
        "windows" => {
            let patch_zip = find_ci(&|n| {
                n.ends_with(".zip")
                    && (n.contains("update") || n.contains("patch"))
                    && (n.contains("win") || n.contains("x64"))
            })
            .or_else(|| {
                find_ci(&|n| n.ends_with(".zip") && (n.contains("update") || n.contains("patch")))
            });
            let portable = find_ci(&|n| n == "lpbrower.exe" || (n.contains("portable") && n.ends_with(".exe")));
            let setup_exe = find_ci(&|n| n.ends_with(".exe") && n.contains("setup"));
            let msi = find_ci(&|n| n.ends_with(".msi"));

            // Prefer direct compressed patch zip (~23 MB) -> raw LPBrower.exe (73 MB) -> silent installer fallback.
            if let Some(a) = patch_zip.or(portable) {
                let kind = if target_writable {
                    InstallKind::PortableExe
                } else {
                    InstallKind::ElevatedExe
                };
                return (kind, Some(a));
            }
            if let Some(a) = setup_exe.or(msi) {
                return (InstallKind::WindowsInstaller, Some(a));
            }
            (InstallKind::Manual, None)
        }
        "macos" => {
            let arch_tag = if arch == "aarch64" { "arm64" } else { arch };
            let app_tar = find_ci(&|n| n.ends_with(".app.tar.gz") && (n.contains(arch_tag) || n.contains("universal")))
                .or_else(|| find_ci(&|n| n.ends_with(".app.tar.gz")));
            let dmg = find_ci(&|n| n.ends_with(".dmg") && (n.contains(arch_tag) || n.contains("universal")))
                .or_else(|| find_ci(&|n| n.ends_with(".dmg")));

            if let Some(a) = app_tar {
                return (InstallKind::MacosApp, Some(a));
            }
            (InstallKind::Manual, dmg)
        }
        _ => (InstallKind::Manual, None),
    }
}

/// Remove `.old` leftover binary after a successful portable self-update, and
/// sweep stale cached update folders for versions <= current.
pub fn cleanup_at_start(current_version: &str) {
    if let Ok(exe) = std::env::current_exe() {
        #[cfg(windows)]
        {
            let old = exe.with_extension("exe.old");
            if old.exists() {
                // The previous process may take a few hundred ms to exit completely.
                for _ in 0..10 {
                    if fs::remove_file(&old).is_ok() || !old.exists() {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(250));
                }
            }
            let staged = exe.with_extension("exe.new");
            if staged.exists() {
                let _ = fs::remove_file(&staged);
            }
        }
        #[cfg(target_os = "macos")]
        if let Some(app_bundle) = enclosing_macos_app(&exe) {
            let old = app_bundle.with_extension("app.old");
            if old.exists() {
                let _ = fs::remove_dir_all(&old);
            }
        }
    }

    let cur_stage = current_build_sha()
        .map(|s| sanitize_stage_segment(&format!("{current_version}+{s}")));
    if let Ok(dir) = updates_dir() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for ent in entries.flatten() {
                let name = ent.file_name().to_string_lossy().to_string();
                let is_current_patch = cur_stage.as_deref() == Some(name.as_str());
                if is_current_patch || !is_newer(&name, current_version) {
                    let p = ent.path();
                    if p.is_dir() {
                        let _ = fs::remove_dir_all(&p);
                    } else {
                        let _ = fs::remove_file(&p);
                    }
                }
            }
        }
    }
}

fn resolve_update_config() -> (Option<String>, Option<String>) {
    let settings = crate::settings::load().ok();
    let custom_url = std::env::var("LPBROWER_UPDATE_URL")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            settings
                .as_ref()
                .and_then(|s| s.update_url.as_deref())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(String::from)
        });

    let token = std::env::var("LPBROWER_UPDATE_TOKEN")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            settings
                .as_ref()
                .and_then(|s| s.update_token.as_deref())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(String::from)
        });
    (custom_url, token)
}

/// Parses either a GitHub Releases API payload (`assets[{browser_download_url, url, ...}]`)
/// or a static `latest.json` manifest (`assets[{name, url, size, sha256}]`).
fn parse_release_assets(body: &serde_json::Value) -> Vec<ReleaseAsset> {
    body.get("assets")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let name = item.get("name")?.as_str()?.to_string();
                    let download_url = item
                        .get("browser_download_url")
                        .or_else(|| item.get("url"))
                        .and_then(|v| v.as_str())?
                        .to_string();
                    let api_url = item
                        .get("browser_download_url")
                        .and_then(|_| item.get("url"))
                        .and_then(|v| v.as_str())
                        .filter(|u| u.contains("/releases/assets/"))
                        .map(String::from);
                    let size = item.get("size").and_then(|s| s.as_u64()).unwrap_or(0);
                    let digest_sha256 = item
                        .get("digest")
                        .and_then(|d| d.as_str())
                        .and_then(|s| s.strip_prefix("sha256:"))
                        .or_else(|| item.get("sha256").and_then(|s| s.as_str()))
                        .map(|h| h.trim().to_ascii_lowercase())
                        .filter(|h| h.len() == 64);
                    Some(ReleaseAsset {
                        name,
                        download_url,
                        api_url,
                        size,
                        digest_sha256,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Fallback for public GitHub repos when `api.github.com` returns 403/429 rate-limit:
/// follow `https://github.com/<repo>/releases/latest` redirect to extract the latest tag
/// and build direct release download URLs without consuming API quota.
async fn fetch_via_github_redirect(
    client: &reqwest::Client,
) -> Option<(String, String, Vec<ReleaseAsset>)> {
    let latest_web = format!("https://github.com/{RELEASE_REPO}/releases/latest");
    let resp = client
        .get(&latest_web)
        .timeout(RELEASE_API_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let final_url = resp.url().as_str().to_string();
    let tag = final_url.rsplit("/tag/").next()?.trim().to_string();
    if tag.is_empty() || tag.contains('/') || tag == "latest" {
        return None;
    }
    let base = format!("https://github.com/{RELEASE_REPO}/releases/download/{tag}");
    let known = [
        "LPBrower_Update_Windows_x64.zip",
        "LPBrower_Patch_Windows_x64.zip",
        "LPBrower.exe",
        "LPBrower_Setup_x64.exe",
        "LPBrower_Setup_x64.msi",
        "LPBrower_Launcher_macOS_arm64.app.tar.gz",
        "LPBrower_Setup_macOS_arm64.dmg",
    ];
    let assets = known
        .iter()
        .map(|name| ReleaseAsset {
            name: (*name).to_string(),
            download_url: format!("{base}/{name}"),
            api_url: None,
            size: 0,
            digest_sha256: None,
        })
        .collect();
    Some((tag, final_url, assets))
}

struct ParsedFeed {
    version: String,
    release_url: Option<String>,
    release_notes: Option<String>,
    published_at: Option<String>,
    assets: Vec<ReleaseAsset>,
    platform_sha: Option<String>,
    platform_build_time: Option<u64>,
}

fn parse_feed_json(body: &serde_json::Value, os: &str) -> Option<ParsedFeed> {
    let tag = body
        .get("tag_name")
        .or_else(|| body.get("version"))
        .or_else(|| body.get("tag"))
        .and_then(|v| v.as_str())?;
    let version = norm_ver(tag).to_string();
    let release_url = body
        .get("html_url")
        .or_else(|| body.get("release_url"))
        .and_then(|v| v.as_str())
        .map(String::from)
        .or_else(|| Some(format!("https://github.com/{RELEASE_REPO}/releases/latest")));
    let release_notes = body
        .get("body")
        .or_else(|| body.get("notes"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let published_at = body
        .get("published_at")
        .and_then(|v| v.as_str())
        .map(String::from);
    let assets = parse_release_assets(body);
    let (platform_sha, platform_build_time) = extract_platform_meta(body, os);
    Some(ParsedFeed {
        version,
        release_url,
        release_notes,
        published_at,
        assets,
        platform_sha,
        platform_build_time,
    })
}

/// Query configured update feed (`latest.json` static manifest or GitHub Releases API)
/// for a newer launcher version or a newer GitHub commit patch for this platform.
/// Returns `Ok(Some(offer))` if an update exists, `Ok(None)` if up to date,
/// or `Err(...)` if the server is unreachable or inaccessible.
#[tauri::command]
pub async fn launcher_update_offer(app: AppHandle) -> Result<Option<LauncherOffer>, String> {
    let current = app.package_info().version.to_string();
    let cur_sha = current_build_sha();
    let cur_time = current_build_time();
    let (custom_url, token) = resolve_update_config();
    let client = reqwest::Client::builder()
        .user_agent(format!("LPBrower-launcher/{current}"))
        .build()
        .map_err(|e| format!("Could not build HTTP client: {e}"))?;

    let mut feed: Option<ParsedFeed> = None;

    // 1. When using the default public GitHub repo without a custom override,
    //    check the static release manifest `latest.json` first (zero API rate-limit
    //    and carries per-OS commit SHA + build_time + SHA-256 checksums for every patch).
    if custom_url.is_none() && token.is_none() {
        let manifest_url = format!("https://github.com/{RELEASE_REPO}/releases/latest/download/latest.json");
        if let Ok(resp) = client
            .get(&manifest_url)
            .header("Accept", "application/json")
            .header("Cache-Control", "no-cache")
            .timeout(RELEASE_API_TIMEOUT)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(body) = resp.json::<serde_json::Value>().await {
                    feed = parse_feed_json(&body, std::env::consts::OS);
                }
            }
        }
    }

    // 2. Fallback to custom URL or GitHub Releases API (+ redirect fallback on 403/429).
    let parsed = match feed {
        Some(f) => f,
        None => {
            let url = custom_url.unwrap_or_else(|| {
                format!("https://api.github.com/repos/{RELEASE_REPO}/releases/latest")
            });
            let mut req = client
                .get(&url)
                .header("Accept", "application/vnd.github+json, application/json")
                .timeout(RELEASE_API_TIMEOUT);
            if let Some(ref tok) = token {
                req = req.header("Authorization", format!("Bearer {tok}"));
            }
            let resp = req
                .send()
                .await
                .map_err(|e| format!("Could not reach update server: {e}"))?;

            if resp.status().is_success() {
                let body: serde_json::Value = resp
                    .json()
                    .await
                    .map_err(|e| format!("Invalid update response: {e}"))?;
                let Some(f) = parse_feed_json(&body, std::env::consts::OS) else {
                    return Ok(None);
                };
                f
            } else if matches!(resp.status().as_u16(), 403 | 429) && token.is_none() && url.contains("api.github.com") {
                let Some((tag, rel_url, assets)) = fetch_via_github_redirect(&client).await else {
                    return Err(format!("Update server returned HTTP {}", resp.status().as_u16()));
                };
                ParsedFeed {
                    version: norm_ver(&tag).to_string(),
                    release_url: Some(rel_url),
                    release_notes: None,
                    published_at: None,
                    assets,
                    platform_sha: None,
                    platform_build_time: None,
                }
            } else {
                return Err(format!("Update server returned HTTP {}", resp.status().as_u16()));
            }
        }
    };

    let Some(is_patch) = should_offer_update(
        &parsed.version,
        &current,
        parsed.platform_sha.as_deref(),
        parsed.platform_build_time,
        cur_sha.as_deref(),
        cur_time,
    ) else {
        *FOUND.lock().unwrap_or_else(|e| e.into_inner()) = None;
        return Ok(None);
    };

    let allow_self_install = !cfg!(debug_assertions);
    let exe = std::env::current_exe().ok();

    let (prefer_installer, target_writable) = {
        #[cfg(target_os = "windows")]
        {
            let installed = exe
                .as_deref()
                .map(detect_windows_installed)
                .unwrap_or(true);
            let writable = exe
                .as_deref()
                .and_then(|p| p.parent())
                .map(dir_is_writable)
                .unwrap_or(false);
            (installed, writable)
        }
        #[cfg(target_os = "macos")]
        {
            let writable = exe
                .as_deref()
                .and_then(enclosing_macos_app)
                .and_then(|app_dir| app_dir.parent().map(dir_is_writable))
                .unwrap_or(false);
            (false, writable)
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            let _ = &exe;
            (false, false)
        }
    };

    let (kind, asset) = select_asset(
        &parsed.assets,
        std::env::consts::OS,
        std::env::consts::ARCH,
        prefer_installer,
        target_writable,
        allow_self_install,
    );

    // For same-version GitHub patches, only notify once a downloadable binary for this OS exists.
    if is_patch && asset.is_none() {
        *FOUND.lock().unwrap_or_else(|e| e.into_inner()) = None;
        return Ok(None);
    }

    let patch_id = match &parsed.platform_sha {
        Some(sha) => format!("{}+{sha}", parsed.version),
        None => parsed.version.clone(),
    };

    let offer = LauncherOffer {
        current,
        version: parsed.version,
        installable: kind.is_installable(),
        install_kind: kind.as_str().to_string(),
        asset_name: asset.map(|a| a.name.clone()),
        asset_size: asset.map(|a| a.size).filter(|&s| s > 0),
        release_notes: parsed.release_notes,
        release_url: parsed.release_url,
        published_at: parsed.published_at,
        build_sha: parsed.platform_sha,
        current_sha: cur_sha,
        is_patch,
        patch_id,
    };

    *FOUND.lock().unwrap_or_else(|e| e.into_inner()) = Some(FoundUpdate {
        offer: offer.clone(),
        kind,
        download_url: asset.map(|a| a.download_url.clone()),
        api_url: asset.and_then(|a| a.api_url.clone()),
        auth_token: token,
        digest_sha256: asset.and_then(|a| a.digest_sha256.clone()),
    });

    Ok(Some(offer))
}

/// Return the lowercase file extension after stripping any temporary `.part` suffix
/// (e.g. `LPBrower_Update_Windows_x64.zip.part` -> `"zip"`, `LPBrower.exe.part` -> `"exe"`).
fn logical_extension(path: &Path) -> String {
    let fname = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    let stripped = fname
        .strip_suffix(".part")
        .or_else(|| fname.strip_suffix(".PART"))
        .unwrap_or(fname);
    Path::new(stripped)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn verify_file_integrity(path: &Path, kind: InstallKind, expected_sha256: Option<&str>) -> Result<(), String> {
    let meta = fs::metadata(path).map_err(|e| format!("Could not read downloaded file: {e}"))?;
    if meta.len() < MIN_BINARY_SIZE {
        return Err(format!(
            "Downloaded file is unexpectedly small ({} bytes)",
            meta.len()
        ));
    }

    let mut f = fs::File::open(path).map_err(|e| format!("Could not open downloaded file: {e}"))?;
    let mut head = [0u8; 4];
    f.read_exact(&mut head)
        .map_err(|e| format!("Could not read downloaded file header: {e}"))?;

    let ext = logical_extension(path);
    match kind {
        InstallKind::PortableExe | InstallKind::ElevatedExe => {
            if ext == "zip" {
                if &head[..4] != b"PK\x03\x04" {
                    return Err("Downloaded patch archive is not a valid ZIP file".into());
                }
            } else if &head[..2] != b"MZ" {
                return Err("Downloaded executable is not a valid Windows binary".into());
            }
        }
        InstallKind::WindowsInstaller => {
            if ext == "msi" {
                if head != [0xD0, 0xCF, 0x11, 0xE0] {
                    return Err("Downloaded installer is not a valid MSI package".into());
                }
            } else if &head[..2] != b"MZ" {
                return Err("Downloaded installer is not a valid Windows executable".into());
            }
        }
        InstallKind::MacosApp => {
            if &head[..2] != [0x1F, 0x8B] {
                return Err("Downloaded macOS update is not a valid .tar.gz archive".into());
            }
        }
        InstallKind::Manual => {}
    }

    if let Some(want) = expected_sha256 {
        let mut f = fs::File::open(path).map_err(|e| format!("Could not hash downloaded file: {e}"))?;
        let mut hasher = Sha256::new();
        let mut buf = [0u8; 64 * 1024];
        loop {
            let n = f.read(&mut buf).map_err(|e| format!("Read failed during SHA-256 check: {e}"))?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
        let got = format!("{:x}", hasher.finalize());
        if got != want {
            return Err(format!(
                "SHA-256 checksum mismatch (expected {want}, got {got})"
            ));
        }
    }
    Ok(())
}

/// Download the asset for the previously discovered update into app data,
/// emitting `launcher-update://progress` events along the way.
#[tauri::command]
pub async fn launcher_update_download(app: AppHandle) -> Result<String, String> {
    let found = FOUND
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .ok_or("No update was found to download")?;

    if !found.offer.installable {
        return Err("This build cannot install updates automatically; download from the release page.".into());
    }
    let download_url = found
        .download_url
        .clone()
        .ok_or("No downloadable release asset found for this platform")?;
    let asset_name = found
        .offer
        .asset_name
        .clone()
        .ok_or("Release asset name missing")?;

    // Reuse an already-downloaded and verified file for this exact version/patch.
    if let Some(prev) = DOWNLOADED.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        if prev.patch_id == found.offer.patch_id && prev.path.is_file() {
            if verify_file_integrity(&prev.path, prev.kind, found.digest_sha256.as_deref()).is_ok() {
                return Ok(found.offer.patch_id);
            }
        }
    }

    let stage_dir = updates_dir()?.join(sanitize_stage_segment(&found.offer.patch_id));
    fs::create_dir_all(&stage_dir).map_err(|e| format!("Could not create updates folder: {e}"))?;
    let final_path = stage_dir.join(&asset_name);
    let part_path = stage_dir.join(format!("{asset_name}.part"));

    // If a valid file is already sitting on disk from an earlier interrupted apply, reuse it.
    if final_path.is_file()
        && verify_file_integrity(&final_path, found.kind, found.digest_sha256.as_deref()).is_ok()
    {
        *DOWNLOADED.lock().unwrap_or_else(|e| e.into_inner()) = Some(DownloadedUpdate {
            patch_id: found.offer.patch_id.clone(),
            kind: found.kind,
            path: final_path,
        });
        let _ = app.emit(
            "launcher-update://progress",
            Progress {
                received: found.offer.asset_size.unwrap_or(0),
                total: found.offer.asset_size,
                percent: 100,
            },
        );
        return Ok(found.offer.patch_id);
    }

    let _ = fs::remove_file(&part_path);

    let client = reqwest::Client::builder()
        .user_agent(format!("LPBrower-launcher/{}", found.offer.current))
        .build()
        .map_err(|e| format!("Could not build HTTP client: {e}"))?;

    // For private GitHub repos, download via the API asset URL with `Accept: application/octet-stream`
    // and Bearer auth (reqwest automatically strips Authorization on cross-host blob redirects).
    let mut req = if let (Some(ref tok), Some(ref api_u)) = (&found.auth_token, &found.api_url) {
        client
            .get(api_u)
            .header("Authorization", format!("Bearer {tok}"))
            .header("Accept", "application/octet-stream")
    } else if let Some(ref tok) = found.auth_token {
        client
            .get(&download_url)
            .header("Authorization", format!("Bearer {tok}"))
    } else {
        client.get(&download_url)
    };
    req = req.header("User-Agent", format!("LPBrower-launcher/{}", found.offer.current));

    let mut resp = req
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Download failed: {e}"))?;

    let total = resp.content_length().or(found.offer.asset_size);
    let mut out = tokio::fs::File::create(&part_path)
        .await
        .map_err(|e| format!("Could not create download file: {e}"))?;

    let mut received: u64 = 0;
    let mut last_pct: u64 = u64::MAX;
    let mut last_emitted_bytes: u64 = 0;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download interrupted: {e}"))?
    {
        out.write_all(&chunk)
            .await
            .map_err(|e| format!("Could not write download file: {e}"))?;
        received += chunk.len() as u64;
        let pct = match total {
            Some(t) if t > 0 => (received * 100 / t).min(99),
            _ => 0,
        };
        if pct != last_pct || received.saturating_sub(last_emitted_bytes) >= 256 * 1024 {
            last_pct = pct;
            last_emitted_bytes = received;
            let _ = app.emit(
                "launcher-update://progress",
                Progress {
                    received,
                    total,
                    percent: pct,
                },
            );
        }
    }
    out.flush().await.map_err(|e| format!("Flush failed: {e}"))?;
    out.sync_all().await.map_err(|e| format!("Sync failed: {e}"))?;
    drop(out);

    if let Some(t) = total {
        if t > 0 && received != t {
            let _ = fs::remove_file(&part_path);
            return Err(format!("Download ended early ({received} of {t} bytes)"));
        }
    }

    let check_path = part_path.clone();
    let kind = found.kind;
    let digest = found.digest_sha256.clone();
    tokio::task::spawn_blocking(move || verify_file_integrity(&check_path, kind, digest.as_deref()))
        .await
        .map_err(|e| format!("Verification task failed: {e}"))?
        .inspect_err(|_| {
            let _ = fs::remove_file(&part_path);
        })?;

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    fs::rename(&part_path, &final_path).map_err(|e| format!("Could not finalize downloaded file: {e}"))?;

    let _ = app.emit(
        "launcher-update://progress",
        Progress {
            received,
            total: total.or(Some(received)),
            percent: 100,
        },
    );

    *DOWNLOADED.lock().unwrap_or_else(|e| e.into_inner()) = Some(DownloadedUpdate {
        patch_id: found.offer.patch_id.clone(),
        kind: found.kind,
        path: final_path,
    });

    Ok(found.offer.patch_id)
}

/// If `downloaded` is a compressed `.zip` patch archive, extract the `.exe` inside it
/// beside the archive and verify its PE (`MZ`) header; otherwise return `downloaded` as-is.
#[cfg_attr(not(any(target_os = "windows", test)), allow(dead_code))]
fn materialize_windows_patch_exe(downloaded: &Path) -> Result<PathBuf, String> {
    let ext = downloaded
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "zip" {
        return Ok(downloaded.to_path_buf());
    }

    let file = fs::File::open(downloaded)
        .map_err(|e| format!("Could not open patch archive: {e}"))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| format!("Invalid patch ZIP archive: {e}"))?;

    let mut exe_idx = None;
    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| format!("Could not inspect patch ZIP entry: {e}"))?;
        if !entry.is_dir() && entry.name().to_ascii_lowercase().ends_with(".exe") {
            exe_idx = Some(i);
            break;
        }
    }
    let idx = exe_idx.ok_or("Patch archive does not contain an executable")?;
    let mut entry = archive
        .by_index(idx)
        .map_err(|e| format!("Could not read executable from patch archive: {e}"))?;

    let out_path = downloaded
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("LPBrower-patched.exe");
    let _ = fs::remove_file(&out_path);
    {
        let mut out_file = fs::File::create(&out_path)
            .map_err(|e| format!("Could not extract patched binary: {e}"))?;
        std::io::copy(&mut entry, &mut out_file)
            .map_err(|e| format!("Failed extracting patched binary: {e}"))?;
        let _ = out_file.sync_all();
    }

    let mut head = [0u8; 2];
    fs::File::open(&out_path)
        .and_then(|mut f| f.read_exact(&mut head))
        .map_err(|e| format!("Could not verify extracted executable: {e}"))?;
    if &head != b"MZ" {
        let _ = fs::remove_file(&out_path);
        return Err("Extracted patch file is not a valid Windows executable".into());
    }
    Ok(out_path)
}

/// Swap a Windows executable cleanly even when `downloaded_exe` is on
/// a different drive letter (e.g. `C:\Users\...\updates` -> `G:\...\LPBrower.exe`).
///
/// 1. Extract `.exe` if `downloaded` is a compressed `.zip` patch
/// 2. Copy patched `.exe` -> `<target_dir>/<exe>.new` (proves writability + space first)
/// 3. Rename running `<current_exe>` -> `<current_exe>.old` (same-volume atomic rename)
/// 4. Rename `<exe>.new` -> `<current_exe>` (same-volume atomic rename; rolls back on error)
#[cfg_attr(not(any(target_os = "windows", test)), allow(dead_code))]
fn swap_portable_exe(current_exe: &Path, downloaded: &Path) -> Result<PathBuf, String> {
    let downloaded_exe = materialize_windows_patch_exe(downloaded)?;
    let expected_len = fs::metadata(&downloaded_exe)
        .map_err(|e| format!("Downloaded binary missing: {e}"))?
        .len();
    let staged_same_vol = current_exe.with_extension("exe.new");
    let backup_exe = current_exe.with_extension("exe.old");

    let _ = fs::remove_file(&staged_same_vol);
    let copied = fs::copy(&downloaded_exe, &staged_same_vol)
        .map_err(|e| format!("Could not stage new executable beside LPBrower: {e}"))?;
    if copied != expected_len {
        let _ = fs::remove_file(&staged_same_vol);
        return Err(format!(
            "Staged executable size mismatch ({copied} vs {expected_len} bytes)"
        ));
    }

    if backup_exe.exists() {
        let _ = fs::remove_file(&backup_exe);
    }
    if let Err(e) = fs::rename(current_exe, &backup_exe) {
        let _ = fs::remove_file(&staged_same_vol);
        return Err(format!("Could not move current executable aside: {e}"));
    }

    if let Err(e) = fs::rename(&staged_same_vol, current_exe) {
        // Roll back immediately so the user never loses their launcher.
        let _ = fs::rename(&backup_exe, current_exe);
        let _ = fs::remove_file(&staged_same_vol);
        return Err(format!("Could not activate new executable: {e}"));
    }

    Ok(backup_exe)
}

/// Apply an in-place patch into a protected Windows directory (e.g. `Program Files`)
/// with a single UAC prompt and ZERO reinstall wizard, then relaunch automatically.
#[cfg(target_os = "windows")]
fn spawn_elevated_windows_swap(current_exe: &Path, downloaded: &Path) -> Result<(), String> {
    let patched_exe = materialize_windows_patch_exe(downloaded)?;
    let stage_dir = patched_exe
        .parent()
        .ok_or("Could not resolve update staging directory")?;
    let script_path = stage_dir.join("apply-patch.ps1");

    let esc_ps = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let pid = std::process::id();
    let script = format!(
        "$ErrorActionPreference = 'Stop'\r\n\
         $pidWait = {pid}\r\n\
         $src = '{src}'\r\n\
         $dst = '{dst}'\r\n\
         $bak = '{bak}'\r\n\
         for ($i = 0; $i -lt 60; $i++) {{\r\n\
           if (-not (Get-Process -Id $pidWait -ErrorAction SilentlyContinue)) {{ break }}\r\n\
           Start-Sleep -Milliseconds 250\r\n\
         }}\r\n\
         if (Test-Path -LiteralPath $bak) {{ Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue }}\r\n\
         Move-Item -LiteralPath $dst -Destination $bak -Force\r\n\
         try {{\r\n\
           Copy-Item -LiteralPath $src -Destination $dst -Force\r\n\
         }} catch {{\r\n\
           Move-Item -LiteralPath $bak -Destination $dst -Force -ErrorAction SilentlyContinue\r\n\
           throw\r\n\
         }}\r\n\
         Start-Process -FilePath $dst\r\n",
        pid = pid,
        src = esc_ps(&patched_exe),
        dst = esc_ps(current_exe),
        bak = esc_ps(&current_exe.with_extension("exe.old")),
    );
    fs::write(&script_path, script)
        .map_err(|e| format!("Could not write elevated patch helper: {e}"))?;

    let launcher_cmd = format!(
        "Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','{}')",
        esc_ps(&script_path)
    );
    let status = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &launcher_cmd])
        .status()
        .map_err(|e| format!("Could not launch elevated patch updater: {e}"))?;
    if !status.success() {
        return Err("UAC elevation was cancelled or failed".into());
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn apply_macos_app_bundle(current_exe: &Path, archive_path: &Path) -> Result<PathBuf, String> {
    let current_app = enclosing_macos_app(current_exe)
        .ok_or("Could not locate running .app bundle")?;
    let parent = current_app
        .parent()
        .ok_or("Could not locate .app parent folder")?;
    let extract_dir = archive_path
        .parent()
        .unwrap_or(parent)
        .join("extracted");
    let _ = fs::remove_dir_all(&extract_dir);
    fs::create_dir_all(&extract_dir).map_err(|e| format!("Could not create extract dir: {e}"))?;

    let status = std::process::Command::new("tar")
        .args(["-xzf"])
        .arg(archive_path)
        .arg("-C")
        .arg(&extract_dir)
        .status()
        .map_err(|e| format!("Could not run tar: {e}"))?;
    if !status.success() {
        return Err("Failed to extract macOS update archive".into());
    }

    let extracted_app = fs::read_dir(&extract_dir)
        .map_err(|e| format!("Could not read extracted folder: {e}"))?
        .flatten()
        .map(|e| e.path())
        .find(|p| p.extension().and_then(|e| e.to_str()) == Some("app"))
        .ok_or("Extracted archive did not contain a .app bundle")?;

    let _ = std::process::Command::new("xattr")
        .args(["-cr"])
        .arg(&extracted_app)
        .status();

    let staged_app = parent.join(".LPBrower-update.app");
    let backup_app = current_app.with_extension("app.old");

    if dir_is_writable(parent) {
        let _ = fs::remove_dir_all(&staged_app);
        let _ = fs::remove_dir_all(&backup_app);

        // Move or copy into the same volume as /Applications.
        if fs::rename(&extracted_app, &staged_app).is_err() {
            let cp = std::process::Command::new("ditto")
                .arg(&extracted_app)
                .arg(&staged_app)
                .status()
                .map_err(|e| format!("Could not copy new .app bundle: {e}"))?;
            if !cp.success() {
                return Err("Could not copy new .app bundle into Applications".into());
            }
        }

        if let Err(e) = fs::rename(&current_app, &backup_app) {
            let _ = fs::remove_dir_all(&staged_app);
            return Err(format!("Could not move current .app bundle aside: {e}"));
        }
        if let Err(e) = fs::rename(&staged_app, &current_app) {
            let _ = fs::rename(&backup_app, &current_app);
            let _ = fs::remove_dir_all(&staged_app);
            return Err(format!("Could not activate new .app bundle: {e}"));
        }
    } else {
        // Protected /Applications folder: perform atomic in-place swap via macOS admin auth dialog.
        let esc_sh = |p: &Path| format!("'{}'", p.to_string_lossy().replace('\'', "'\\''"));
        let shell_cmd = format!(
            "rm -rf {staged} {bak} && ditto {src} {staged} && mv {cur} {bak} && (mv {staged} {cur} || (mv {bak} {cur}; exit 1)) && xattr -cr {cur}",
            src = esc_sh(&extracted_app),
            staged = esc_sh(&staged_app),
            cur = esc_sh(&current_app),
            bak = esc_sh(&backup_app),
        );
        let osa = format!(
            "do shell script \"{}\" with administrator privileges",
            shell_cmd.replace('\\', "\\\\").replace('"', "\\\"")
        );
        let st = std::process::Command::new("osascript")
            .args(["-e", &osa])
            .status()
            .map_err(|e| format!("Could not invoke macOS admin authorization: {e}"))?;
        if !st.success() {
            return Err("macOS administrator authorization was cancelled or failed".into());
        }
    }
    let _ = fs::remove_dir_all(&extract_dir);
    Ok(current_app)
}

/// Apply the downloaded launcher update and relaunch LPBrower.
#[tauri::command]
pub async fn launcher_update_apply(app: AppHandle) -> Result<(), String> {
    if crate::reset::active() {
        return Err(crate::reset::WAIT.to_string());
    }
    let found = FOUND
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .ok_or("No update was found to install")?;
    let dl = DOWNLOADED
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .filter(|d| d.patch_id == found.offer.patch_id && d.path.is_file())
        .ok_or("The update has not been downloaded yet")?;

    crate::window_state::flush_now();
    crate::space::open::close_all(crate::space::open::QUIT_WAIT).await;
    crate::space::profile::close_unsealed(crate::space::open::QUIT_WAIT).await;

    match dl.kind {
        InstallKind::PortableExe => {
            #[cfg(target_os = "windows")]
            {
                let current_exe = std::env::current_exe()
                    .map_err(|e| format!("Could not locate current executable: {e}"))?;
                let target = current_exe.clone();
                let source = dl.path.clone();
                tokio::task::spawn_blocking(move || swap_portable_exe(&target, &source))
                    .await
                    .map_err(|e| format!("Swap task failed: {e}"))??;

                std::process::Command::new(&current_exe)
                    .spawn()
                    .map_err(|e| format!("Updated binary was swapped, but relaunch failed: {e}"))?;
                app.exit(0);
                Ok(())
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = app;
                Err("Portable .exe update is only supported on Windows".into())
            }
        }
        InstallKind::ElevatedExe => {
            #[cfg(target_os = "windows")]
            {
                let current_exe = std::env::current_exe()
                    .map_err(|e| format!("Could not locate current executable: {e}"))?;
                let target = current_exe.clone();
                let source = dl.path.clone();
                tokio::task::spawn_blocking(move || spawn_elevated_windows_swap(&target, &source))
                    .await
                    .map_err(|e| format!("Elevated patch task failed: {e}"))??;
                app.exit(0);
                Ok(())
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = app;
                Err("Elevated .exe patch is only supported on Windows".into())
            }
        }
        InstallKind::WindowsInstaller => {
            #[cfg(target_os = "windows")]
            {
                let ext = dl
                    .path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if ext == "msi" {
                    std::process::Command::new("msiexec")
                        .arg("/i")
                        .arg(&dl.path)
                        .arg("/passive")
                        .spawn()
                        .map_err(|e| format!("Could not start MSI installer: {e}"))?;
                } else {
                    // Silent NSIS patch mode (/S) — no reinstall wizard.
                    std::process::Command::new(&dl.path)
                        .arg("/S")
                        .spawn()
                        .map_err(|e| format!("Could not start silent Setup patch: {e}"))?;
                }
                app.exit(0);
                Ok(())
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = app;
                Err("Windows installer is only supported on Windows".into())
            }
        }
        InstallKind::MacosApp => {
            #[cfg(target_os = "macos")]
            {
                let current_exe = std::env::current_exe()
                    .map_err(|e| format!("Could not locate current executable: {e}"))?;
                let archive = dl.path.clone();
                let app_bundle = tokio::task::spawn_blocking(move || {
                    apply_macos_app_bundle(&current_exe, &archive)
                })
                .await
                .map_err(|e| format!("macOS update task failed: {e}"))??;

                std::process::Command::new("open")
                    .arg("-n")
                    .arg(&app_bundle)
                    .spawn()
                    .map_err(|e| format!("Updated app was installed, but relaunch failed: {e}"))?;
                app.exit(0);
                Ok(())
            }
            #[cfg(not(target_os = "macos"))]
            {
                let _ = app;
                Err("macOS bundle update is only supported on macOS".into())
            }
        }
        InstallKind::Manual => Err("Please download and install this update manually from the release page.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_assets() -> Vec<ReleaseAsset> {
        vec![
            ReleaseAsset {
                name: "LPBrower_Patch_Windows_x64.zip".into(),
                download_url: "https://example.invalid/LPBrower_Patch_Windows_x64.zip".into(),
                api_url: None,
                size: 22_000_000,
                digest_sha256: None,
            },
            ReleaseAsset {
                name: "LPBrower.exe".into(),
                download_url: "https://example.invalid/LPBrower.exe".into(),
                api_url: None,
                size: 73_000_000,
                digest_sha256: None,
            },
            ReleaseAsset {
                name: "LPBrower_Setup_x64.exe".into(),
                download_url: "https://example.invalid/LPBrower_Setup_x64.exe".into(),
                api_url: None,
                size: 19_000_000,
                digest_sha256: None,
            },
            ReleaseAsset {
                name: "LPBrower_Setup_x64.msi".into(),
                download_url: "https://example.invalid/LPBrower_Setup_x64.msi".into(),
                api_url: None,
                size: 26_000_000,
                digest_sha256: None,
            },
            ReleaseAsset {
                name: "LPBrower_Setup_macOS_arm64.dmg".into(),
                download_url: "https://example.invalid/LPBrower_Setup_macOS_arm64.dmg".into(),
                api_url: None,
                size: 33_000_000,
                digest_sha256: None,
            },
            ReleaseAsset {
                name: "LPBrower_Launcher_macOS_arm64.app.tar.gz".into(),
                download_url: "https://example.invalid/LPBrower_Launcher_macOS_arm64.app.tar.gz".into(),
                api_url: None,
                size: 29_000_000,
                digest_sha256: None,
            },
        ]
    }

    #[test]
    fn semver_comparison_handles_v_prefix_and_prerelease() {
        assert!(is_newer("v2.1.6", "2.1.5"));
        assert!(is_newer("2.2.0", "2.1.9"));
        assert!(is_newer("3.0.0", "2.9.9"));
        assert!(!is_newer("v2.1.6", "2.1.6"));
        assert!(!is_newer("2.1.5", "2.1.6"));
    }

    #[test]
    fn asset_selection_prefers_direct_in_place_patch_without_reinstall() {
        let assets = sample_assets();
        // Writable portable or per-user installed Windows -> compressed direct patch zip
        let (k, a) = select_asset(&assets, "windows", "x86_64", false, true, true);
        assert_eq!(k, InstallKind::PortableExe);
        assert_eq!(a.unwrap().name, "LPBrower_Patch_Windows_x64.zip");

        let (k, a) = select_asset(&assets, "windows", "x86_64", true, true, true);
        assert_eq!(k, InstallKind::PortableExe);
        assert_eq!(a.unwrap().name, "LPBrower_Patch_Windows_x64.zip");

        // Protected Program Files Windows -> silent elevated in-place patch (no setup wizard)
        let (k, a) = select_asset(&assets, "windows", "x86_64", true, false, true);
        assert_eq!(k, InstallKind::ElevatedExe);
        assert_eq!(a.unwrap().name, "LPBrower_Patch_Windows_x64.zip");

        // macOS writable or protected /Applications -> in-place .app.tar.gz swap
        let (k, a) = select_asset(&assets, "macos", "aarch64", false, true, true);
        assert_eq!(k, InstallKind::MacosApp);
        assert_eq!(a.unwrap().name, "LPBrower_Launcher_macOS_arm64.app.tar.gz");

        let (k, a) = select_asset(&assets, "macos", "aarch64", false, false, true);
        assert_eq!(k, InstallKind::MacosApp);
        assert_eq!(a.unwrap().name, "LPBrower_Launcher_macOS_arm64.app.tar.gz");

        // Debug builds remain Manual
        let (k, _) = select_asset(&assets, "windows", "x86_64", false, true, false);
        assert_eq!(k, InstallKind::Manual);
    }

    #[test]
    fn zip_patch_extracts_and_swaps_atomically() {
        use std::io::Write;
        let tmp = std::env::temp_dir().join(format!("lpb-zip-patch-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let cur = tmp.join("LPBrower.exe");
        let zip_path = tmp.join("LPBrower_Patch_Windows_x64.zip");
        fs::write(&cur, b"MZ-old-binary").unwrap();
        {
            let f = fs::File::create(&zip_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            zw.start_file("LPBrower.exe", opts).unwrap();
            zw.write_all(b"MZ-new-compressed-patch").unwrap();
            zw.finish().unwrap();
        }

        let backup = swap_portable_exe(&cur, &zip_path).unwrap();
        assert_eq!(fs::read(&cur).unwrap(), b"MZ-new-compressed-patch");
        assert_eq!(fs::read(&backup).unwrap(), b"MZ-old-binary");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn portable_exe_swap_replaces_atomically_and_preserves_backup() {
        let tmp = std::env::temp_dir().join(format!("lpb-update-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let cur = tmp.join("LPBrower.exe");
        let dl = tmp.join("downloaded.exe");
        fs::write(&cur, b"MZ-old-binary").unwrap();
        fs::write(&dl, b"MZ-new-binary-v2.1.7").unwrap();

        let backup = swap_portable_exe(&cur, &dl).unwrap();
        assert_eq!(fs::read(&cur).unwrap(), b"MZ-new-binary-v2.1.7");
        assert_eq!(fs::read(&backup).unwrap(), b"MZ-old-binary");
        assert!(!tmp.join("LPBrower.exe.new").exists());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn windows_install_detection_distinguishes_portable_from_installed() {
        assert!(!detect_windows_installed(Path::new(r"G:\Vibe Tool\LPBrower\dist-desktop\LPBrower.exe")));
        assert!(!detect_windows_installed(Path::new(r"C:\Users\Admin\Desktop\LPBrower.exe")));
        assert!(detect_windows_installed(Path::new(r"C:\Program Files\LPBrower Launcher\LPBrower Launcher.exe")));
        assert!(detect_windows_installed(Path::new(r"C:\Users\Admin\AppData\Local\LPBrower Launcher\LPBrower Launcher.exe")));
    }

    #[test]
    fn commit_patch_detection_triggers_on_newer_github_commit_and_avoids_loops() {
        // SemVer bump always triggers (is_patch = false)
        assert_eq!(should_offer_update("2.1.7", "2.1.6", None, None, Some("aaaa111"), 1000), Some(false));
        // Same version + same commit -> already up to date (no infinite loop)
        assert_eq!(should_offer_update("2.1.6", "2.1.6", Some("43f6e11"), Some(2000), Some("43f6e11"), 1000), None);
        // Same version + newer commit + newer build_time -> offer patch update (is_patch = true)
        assert_eq!(should_offer_update("2.1.6", "2.1.6", Some("99ab123"), Some(2000), Some("43f6e11"), 1000), Some(true));
        // Same version + older remote build_time -> never downgrade fresher local build
        assert_eq!(should_offer_update("2.1.6", "2.1.6", Some("e9b4e49"), Some(900), Some("43f6e11"), 1000), None);
        // Legacy binary with unknown SHA upgrades to published patch build
        assert_eq!(should_offer_update("2.1.6", "2.1.6", Some("43f6e11"), Some(2000), None, 0), Some(true));
    }

    #[test]
    fn verify_integrity_strips_part_suffix_for_zip_exe_and_msi() {
        let tmp = std::env::temp_dir().join(format!("lpb-part-verify-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let zip_part = tmp.join("LPBrower_Update_Windows_x64.zip.part");
        let mut zip_bytes = vec![0u8; MIN_BINARY_SIZE as usize + 64];
        zip_bytes[..4].copy_from_slice(b"PK\x03\x04");
        fs::write(&zip_part, &zip_bytes).unwrap();
        assert!(verify_file_integrity(&zip_part, InstallKind::PortableExe, None).is_ok());
        assert!(verify_file_integrity(&zip_part, InstallKind::ElevatedExe, None).is_ok());

        let exe_part = tmp.join("LPBrower.exe.part");
        let mut exe_bytes = vec![0u8; MIN_BINARY_SIZE as usize + 64];
        exe_bytes[..2].copy_from_slice(b"MZ");
        fs::write(&exe_part, &exe_bytes).unwrap();
        assert!(verify_file_integrity(&exe_part, InstallKind::PortableExe, None).is_ok());

        let msi_part = tmp.join("LPBrower_Setup_x64.msi.part");
        let mut msi_bytes = vec![0u8; MIN_BINARY_SIZE as usize + 64];
        msi_bytes[..4].copy_from_slice(&[0xD0, 0xCF, 0x11, 0xE0]);
        fs::write(&msi_part, &msi_bytes).unwrap();
        assert!(verify_file_integrity(&msi_part, InstallKind::WindowsInstaller, None).is_ok());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn platform_meta_isolates_windows_and_macos_patch_commits() {
        let manifest = serde_json::json!({
            "version": "2.1.6",
            "commit_sha": "abc1234",
            "build_time": 2000,
            "platforms": {
                "windows": { "commit_sha": "abc1234", "build_time": 2000 }
            }
        });
        assert_eq!(extract_platform_meta(&manifest, "windows"), (Some("abc1234".into()), Some(2000)));
        assert_eq!(extract_platform_meta(&manifest, "macos"), (None, None));
    }
}

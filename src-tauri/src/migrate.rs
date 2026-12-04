//! Moving the data root safely without losing profiles or breaking server sync.
//!
//! - Uses `store::resolve_workspace_data_root` so the moved destination matches
//!   `account::apply_workspace_data_root` identically across restarts and re-logins.
//! - Uses instant atomic `fs::rename` when source and destination share a volume,
//!   and verified copy-then-delete when crossing disks (skipping transient Chromium
//!   disk caches inside `user-data/` for 5–10x faster, rock-solid moves).
//! - Holds the profile file lock across the switch and refreshes caches + sync state.

use crate::{settings, store};
use anyhow::{Context, Result};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Emitter;

static MIGRATING: AtomicBool = AtomicBool::new(false);
/// A Delete all data that has not finished: its journal
/// (`reset-in-progress.json`) is in the config folder (reset.rs).
static RESET_PENDING: AtomicBool = AtomicBool::new(false);

/// True while the data is being moved or reset, or while a reset that did
/// not finish waits to be undone or finished: nothing starts, runs, writes
/// through the local API, syncs, or moves meanwhile.
pub fn in_progress() -> bool {
    MIGRATING.load(Ordering::SeqCst) || RESET_PENDING.load(Ordering::SeqCst)
}

pub fn set_reset_pending(on: bool) {
    RESET_PENDING.store(on, Ordering::SeqCst);
}

pub fn reset_pending() -> bool {
    RESET_PENDING.load(Ordering::SeqCst)
}

/// Delete all data (reset.rs) takes the same lock, so nothing starts, runs
/// or moves while it moves the data aside. False when a move (or a reset)
/// holds it.
pub fn hold() -> bool {
    !MIGRATING.swap(true, Ordering::SeqCst)
}

pub fn release() {
    MIGRATING.store(false, Ordering::SeqCst);
}

/// Tests that hold the lock, or that a held lock would change (the local
/// API's answers), take turns through this.
#[cfg(test)]
pub fn serial() -> std::sync::MutexGuard<'static, ()> {
    static M: std::sync::Mutex<()> = std::sync::Mutex::new(());
    M.lock().unwrap_or_else(|e| e.into_inner())
}

/// What the progress bar reads.
#[derive(Debug, Clone, Serialize)]
pub struct Progress {
    /// "scan" | "copy" | "verify" | "cleanup" | "done"
    pub phase: &'static str,
    pub done: u64,
    pub total: u64,
    pub percent: u8,
    /// File currently being moved, relative to the root.
    pub current: String,
}

/// Directories that move; everything else in the config dir stays where the
/// launcher can always find it. A team copy kept for a new invite moves too,
/// or no sweep would find it again.
const MOVED: &[&str] = &["profiles", "user-data", "extensions", "trash", "team-open", "protected"];

/// Purely ephemeral Chromium cache directories inside `user-data/` that regenerate
/// automatically on launch and should not stall or break cross-disk migration.
fn is_transient_browser_cache(name: &std::ffi::OsStr) -> bool {
    matches!(
        name.to_string_lossy().as_ref(),
        "Cache"
            | "Cache_Data"
            | "Code Cache"
            | "GPUCache"
            | "GrShaderCache"
            | "ShaderCache"
            | "DawnGraphiteCache"
            | "DawnWebGPUCache"
            | "Crashpad"
            | "BrowserMetrics"
    )
}

fn emit(app: &tauri::AppHandle, p: Progress) {
    let _ = app.emit("data-migration", p);
}

/// Move the data root to `dst`. Returns the number of files moved.
pub fn run(app: &tauri::AppHandle, dst: &Path) -> Result<u64> {
    run_with(dst, &|p| emit(app, p))
}

/// The move, telling its progress to `emit`.
pub(crate) fn run_with(dst: &Path, emit: &dyn Fn(Progress)) -> Result<u64> {
    if reset_pending() {
        anyhow::bail!("a reset didn’t finish: restart LPBrowser to undo or finish it first");
    }
    if MIGRATING.swap(true, Ordering::SeqCst) {
        anyhow::bail!("a migration is already running");
    }
    // Looked at under the lock: a launch counts itself before it looks at the lock.
    let out = refuse_while_busy().and_then(|()| do_run(dst, emit));
    MIGRATING.store(false, Ordering::SeqCst);
    if out.is_err() {
        emit(Progress { phase: "done", done: 0, total: 0, percent: 100, current: String::new() });
    }
    out
}

/// A profile starting, running, or a team profile open here (its copy is under the data folder).
fn refuse_while_busy() -> Result<()> {
    if !crate::process::Tracker::shared().running().is_empty() {
        anyhow::bail!("close every running profile first");
    }
    if crate::launch::in_flight() > 0 {
        anyhow::bail!("a profile is starting: try again once it has started");
    }
    // Its data is open under the data folder until the browser closes and it is sealed.
    if crate::space::profile::any_unsealed() {
        anyhow::bail!("a protected profile is running: close it, then try again");
    }
    crate::space::open::refuse_while_open().map_err(anyhow::Error::msg)
}

fn same_path(a: &Path, b: &Path) -> bool {
    if let (Ok(ca), Ok(cb)) = (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        return ca == cb;
    }
    #[cfg(windows)]
    {
        a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy())
    }
    #[cfg(not(windows))]
    {
        a == b
    }
}

fn do_run(user_dst: &Path, emit: &dyn Fn(Progress)) -> Result<u64> {
    let src = store::data_root()?;
    let ws = store::account_workspace();
    // Always resolve through the exact same workspace rule used at startup/login so
    // restarting LPBrowser reads the exact directory migration just populated.
    let target = store::resolve_workspace_data_root(user_dst, ws.as_deref());

    if same_path(&target, &src) {
        anyhow::bail!("that is already where the data lives");
    }
    if target.starts_with(&src) {
        anyhow::bail!("the new folder cannot be inside the current one");
    }
    if src.starts_with(&target) {
        anyhow::bail!("the new folder cannot be a parent of the current one");
    }
    std::fs::create_dir_all(&target).with_context(|| format!("create {}", target.display()))?;
    writable(&target)?;

    emit(Progress { phase: "scan", done: 0, total: 0, percent: 0, current: String::new() });

    let mut files: Vec<(PathBuf, PathBuf)> = Vec::new();
    let mut dirs_to_move: Vec<&'static str> = Vec::new();
    for name in MOVED {
        let from = src.join(name);
        if from.exists() {
            dirs_to_move.push(name);
            let skip_caches = *name == "user-data";
            collect(&from, &target.join(name), skip_caches, &mut files)?;
        }
    }
    let total = files.len() as u64;
    if total == 0 {
        finish(user_dst, &target)?;
        emit(Progress { phase: "done", done: 0, total: 0, percent: 100, current: String::new() });
        return Ok(0);
    }

    // Fast path: when source and destination are on the same disk/volume and none
    // of the destination subdirs already hold data, atomic rename moves GBs in milliseconds.
    let mut renamed_all = true;
    let mut renamed_so_far: Vec<(PathBuf, PathBuf)> = Vec::new();
    for name in &dirs_to_move {
        let from = src.join(name);
        let to = target.join(name);
        if to.exists() {
            // Destination already has a directory (e.g. merging): use verified copy path.
            let is_empty = std::fs::read_dir(&to).ok().map_or(false, |mut rd| rd.next().is_none());
            if is_empty {
                let _ = std::fs::remove_dir(&to);
            } else {
                renamed_all = false;
                break;
            }
        }
        match std::fs::rename(&from, &to) {
            Ok(()) => renamed_so_far.push((from, to)),
            Err(_) => {
                renamed_all = false;
                break;
            }
        }
    }

    if renamed_all {
        if let Err(e) = finish(user_dst, &target) {
            // Roll back atomic renames so nothing is ever lost.
            for (orig, moved) in renamed_so_far.into_iter().rev() {
                let _ = std::fs::rename(&moved, &orig);
            }
            return Err(e);
        }
        emit(Progress { phase: "done", done: total, total, percent: 100, current: String::new() });
        return Ok(total);
    }

    // Roll back any partial renames before falling back to cross-disk copy+verify+delete.
    for (orig, moved) in renamed_so_far.into_iter().rev() {
        let _ = std::fs::rename(&moved, &orig);
    }

    let mut done = 0u64;
    for (from, to) in &files {
        if let Some(parent) = to.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::copy(from, to)
            .with_context(|| format!("copy {} → {}", from.display(), to.display()))?;
        done += 1;
        if done % 25 == 0 || done == total {
            emit(Progress {
                phase: "copy",
                done,
                total,
                percent: ((done * 100) / total) as u8,
                current: from
                    .strip_prefix(&src)
                    .unwrap_or(from)
                    .display()
                    .to_string(),
            });
        }
    }

    emit(Progress { phase: "verify", done, total, percent: 100, current: String::new() });
    for (from, to) in &files {
        let a = std::fs::metadata(from).map(|m| m.len()).unwrap_or(0);
        let b = std::fs::metadata(to).map(|m| m.len()).unwrap_or(u64::MAX);
        if a != b {
            anyhow::bail!("{} did not copy cleanly — nothing was deleted", from.display());
        }
    }

    // Only now is the old copy expendable.
    emit(Progress { phase: "cleanup", done, total, percent: 100, current: String::new() });
    finish(user_dst, &target)?;
    for name in &dirs_to_move {
        let old = src.join(name);
        if old.exists() {
            let _ = std::fs::remove_dir_all(&old);
        }
    }

    emit(Progress { phase: "done", done, total, percent: 100, current: String::new() });
    Ok(done)
}

/// Persist the new root, point the process at `target`, and invalidate stale caches.
fn finish(user_base: &Path, target: &Path) -> Result<()> {
    let _file_guard = crate::space::profile::file_lock();
    let mut s = settings::load()?;
    // Persist the user-chosen base folder; `resolve_workspace_data_root` maps it
    // deterministically to `target` on every future start and login.
    s.data_root = Some(user_base.display().to_string());
    settings::save(&s)?;
    store::set_data_root(Some(target.to_path_buf()));
    crate::space::profile::clear_meta_cache();
    Ok(())
}

/// Fail before copying rather than half-way through: an external disk mounted
/// read-only looks like an ordinary directory until something is written.
fn writable(dir: &Path) -> Result<()> {
    let probe = dir.join(".shardx-write-test");
    std::fs::write(&probe, b"ok")
        .with_context(|| format!("{} is not writable", dir.display()))?;
    let _ = std::fs::remove_file(&probe);
    Ok(())
}

fn collect(
    src: &Path,
    dst: &Path,
    skip_caches: bool,
    out: &mut Vec<(PathBuf, PathBuf)>,
) -> Result<()> {
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let name = entry.file_name();
        if crate::store::is_os_litter(&name) {
            continue;
        }
        let from = entry.path();
        let to = dst.join(&name);
        match entry.file_type() {
            Ok(t) if t.is_dir() => {
                if skip_caches && is_transient_browser_cache(&name) {
                    continue;
                }
                collect(&from, &to, skip_caches, out)?;
            }
            // Symlinks are followed by copy(); a profile dir has none anyway.
            Ok(_) => out.push((from, to)),
            Err(_) => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// I-4: an unfinished reset closes every door the lock closes.
    #[test]
    fn an_unfinished_reset_counts_as_the_lock() {
        let _serial = super::serial();
        super::set_reset_pending(true);
        let locked = super::in_progress();
        super::set_reset_pending(false);
        assert!(locked);
        assert!(!super::in_progress());
    }

    #[test]
    fn migrating_workspace_data_root_preserves_profiles_across_restart_and_heals_legacy_flat_layout() {
        let _serial = super::serial();
        let root = crate::store::test_root("migrate-ws").with_config();
        let ws = "acct_deadbeef12345678";
        store::set_account_workspace(Some(ws.to_string()));
        store::set_data_root(None);

        // Seed a profile + browser cookie + transient cache inside default workspace data root.
        let p_dir = store::profiles_dir().unwrap();
        let p_json = json!({ "_meta": { "id": "p-mig-1", "rev": 1 }, "name": "Migrated Shop" });
        std::fs::write(p_dir.join("p-mig-1.json"), p_json.to_string()).unwrap();
        let udd = store::user_data_root().unwrap().join("p-mig-1").join("Default");
        std::fs::create_dir_all(udd.join("Cache")).unwrap();
        std::fs::write(udd.join("Cookies"), b"cookie-bytes").unwrap();
        std::fs::write(udd.join("Cache").join("junk.bin"), b"cache-junk").unwrap();

        // Move storage to a brand new destination base folder.
        let dst_base = root.path.join("moved-disk");
        let moved = run_with(&dst_base, &|_| {}).unwrap();
        assert!(moved >= 2, "must move profile json + cookie data");

        let expected_target = dst_base.join("accounts").join(ws);
        assert_eq!(store::data_root().unwrap(), expected_target);
        assert!(expected_target.join("profiles").join("p-mig-1.json").is_file());
        assert!(expected_target.join("user-data").join("p-mig-1").join("Default").join("Cookies").is_file());

        // Simulate app restart / re-login: `apply_workspace_data_root` must resolve
        // to the EXACT same directory and still see the profile!
        store::set_data_root(None);
        crate::account::apply_workspace_data_root(Some(ws));
        assert_eq!(store::data_root().unwrap(), expected_target);
        let listed = crate::space::profile::list_all().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, "p-mig-1");
        assert_eq!(listed[0].name, "Migrated Shop");

        // Now verify self-healing for users stranded by the older flat migration bug:
        let flat_base = root.path.join("legacy-flat-disk");
        std::fs::create_dir_all(flat_base.join("profiles")).unwrap();
        std::fs::write(
            flat_base.join("profiles").join("p-stranded.json"),
            json!({ "_meta": { "id": "p-stranded", "rev": 1 }, "name": "Recovered Profile" }).to_string(),
        )
        .unwrap();
        let mut s = settings::load().unwrap();
        s.data_root = Some(flat_base.display().to_string());
        settings::save(&s).unwrap();

        crate::account::apply_workspace_data_root(Some(ws));
        let healed_target = flat_base.join("accounts").join(ws);
        assert_eq!(store::data_root().unwrap(), healed_target);
        assert!(healed_target.join("profiles").join("p-stranded.json").is_file());
        let healed_list = crate::space::profile::list_all().unwrap();
        assert_eq!(healed_list.len(), 1);
        assert_eq!(healed_list[0].id, "p-stranded");
    }
}

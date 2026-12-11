use std::path::Path;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

fn read_git_sha() -> String {
    if let Ok(sha) = std::env::var("GITHUB_SHA") {
        let s = sha.trim().to_ascii_lowercase();
        if s.len() >= 7 && s.chars().take(7).all(|c| c.is_ascii_hexdigit()) {
            return s[..7].to_string();
        }
    }
    if let Ok(out) = Command::new("git")
        .args(["rev-parse", "--short=7", "HEAD"])
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).trim().to_ascii_lowercase();
            if s.len() >= 7 && s.chars().all(|c| c.is_ascii_hexdigit()) {
                return s[..7].to_string();
            }
        }
    }
    "unknown".to_string()
}

fn read_build_time() -> u64 {
    if let Ok(raw) = std::env::var("LPBROWSER_BUILD_TIME") {
        if let Ok(ts) = raw.trim().parse::<u64>() {
            if ts > 0 {
                return ts;
            }
        }
    }
    if let Ok(out) = Command::new("git")
        .args(["log", "-1", "--format=%ct"])
        .output()
    {
        if out.status.success() {
            if let Ok(ts) = String::from_utf8_lossy(&out.stdout).trim().parse::<u64>() {
                if ts > 0 {
                    return ts;
                }
            }
        }
    }
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn main() {
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/icon.png");
    println!("cargo:rerun-if-changed=icons/icon.icns");
    println!("cargo:rerun-if-changed=icons/32x32.png");
    println!("cargo:rerun-if-changed=icons/128x128.png");
    println!("cargo:rerun-if-changed=icons/128x128@2x.png");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    println!("cargo:rerun-if-env-changed=GITHUB_SHA");
    println!("cargo:rerun-if-env-changed=LPBROWSER_BUILD_TIME");

    let git_head = Path::new("../.git/HEAD");
    if git_head.is_file() {
        println!("cargo:rerun-if-changed=../.git/HEAD");
        if let Ok(content) = std::fs::read_to_string(git_head) {
            if let Some(ref_path) = content.trim().strip_prefix("ref:") {
                let target = format!("../.git/{}", ref_path.trim());
                if Path::new(&target).is_file() {
                    println!("cargo:rerun-if-changed={target}");
                }
            }
        }
    }

    let sha = read_git_sha();
    let build_time = read_build_time();
    println!("cargo:rustc-env=LPBROWSER_BUILD_SHA={sha}");
    println!("cargo:rustc-env=LPBROWSER_BUILD_TIME={build_time}");

    // Tauri builds every async command's future on the main thread. Windows gives that thread
    // 1 MB (macOS and Linux 8 MB), and 2.1.7's launch outgrew it: the same 8 MB here.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
    {
        println!("cargo:rustc-link-arg-bins=/STACK:8388608");
    }

    tauri_build::build()
}

//! ShardBrowser team server — the binary: its setup from the environment,
//! then [`Server::serve`] until Ctrl-C.
//!
//! * `SHARDBROWSER_TEAM_DATA_DIR` — the directory holding `team.sqlite` and
//!   `server.key`. Default `./data`, made if it is not there. Back up both,
//!   together: the database without its key is unreadable by design.
//! * `SHARDBROWSER_TEAM_BIND` — host and port to listen on. Default
//!   `127.0.0.1:8787`.
//! * `SHARDBROWSER_TEAM_NAME` — the team's name, read on the first run only
//!   (`PATCH /admin/team` renames it later). Default `Team`.
//! * `SHARDBROWSER_TEAM_TRASH_DAYS` — how many days a deleted team item stays
//!   in the trash before it is purged. Default 30.
//! * `SHARDBROWSER_TEAM_PUBLIC_URL` — the address launchers reach the server
//!   at, as the printed invite starts with it. Default `http://` and the bind
//!   address. Given, the admin's launcher starts member invites with it too.
//!
//! The old `SHARDX_TEAM_*` names still work when the new one is not set, with
//! a warning in the log.
//!
//! `--print-invite` prints a fresh admin invite for the team in the data
//! directory and exits; the server may be running meanwhile.
//!
//! Launchers reach it at plain `http://`, then switch the connection to TLS
//! with the team's own key (`team-wire`): no certificate or domain to set up.
//! Only `GET /health` answers in the clear, and only that the server is up.
//!
//! `RUST_LOG` picks the log level, `info` if it says nothing.

use std::io::IsTerminal;
use std::path::PathBuf;

use anyhow::{bail, Context, Result};
use shardbrowser_team_server::{Config, PublicUrl, Server, DEFAULT_TRASH_DAYS};
use tokio::net::TcpListener;

/// A setting's environment variable, and its old `SHARDX_TEAM_*` name, still read.
struct Var {
    lp: &'static str,
    name: &'static str,
    old: &'static str,
}

const ENV_DATA_DIR: Var = Var { lp: "LPBROWSER_TEAM_DATA_DIR", name: "SHARDBROWSER_TEAM_DATA_DIR", old: "SHARDX_TEAM_DATA_DIR" };
const ENV_BIND: Var = Var { lp: "LPBROWSER_TEAM_BIND", name: "SHARDBROWSER_TEAM_BIND", old: "SHARDX_TEAM_BIND" };
const ENV_TEAM_NAME: Var = Var { lp: "LPBROWSER_TEAM_NAME", name: "SHARDBROWSER_TEAM_NAME", old: "SHARDX_TEAM_NAME" };
const ENV_TRASH_DAYS: Var = Var { lp: "LPBROWSER_TEAM_TRASH_DAYS", name: "SHARDBROWSER_TEAM_TRASH_DAYS", old: "SHARDX_TEAM_TRASH_DAYS" };
const ENV_PUBLIC_URL: Var = Var { lp: "LPBROWSER_TEAM_PUBLIC_URL", name: "SHARDBROWSER_TEAM_PUBLIC_URL", old: "SHARDX_TEAM_PUBLIC_URL" };
const ENV_ADMIN_USER: Var = Var { lp: "LPBROWSER_ADMIN_USER", name: "SHARDBROWSER_ADMIN_USER", old: "SHARDX_ADMIN_USER" };
const ENV_ADMIN_PASSWORD: Var = Var { lp: "LPBROWSER_ADMIN_PASSWORD", name: "SHARDBROWSER_ADMIN_PASSWORD", old: "SHARDX_ADMIN_PASSWORD" };

impl Var {
    /// The value under LPBROWSER_*, else SHARDBROWSER_*, else SHARDX_*; `true` when it was the old one.
    fn lookup(&self, env: impl Fn(&str) -> Option<String>) -> Option<(String, bool)> {
        env(self.lp)
            .map(|v| (v, false))
            .or_else(|| env(self.name).map(|v| (v, false)))
            .or_else(|| env(self.old).map(|v| (v, true)))
    }

    /// From this process's environment; a value under the old name logs that it is deprecated.
    fn get(&self) -> Option<String> {
        let (value, old) = self.lookup(|k| std::env::var(k).ok())?;
        if old {
            tracing::warn!("{} is deprecated: use {} instead", self.old, self.lp);
        }
        Some(value)
    }
}

const USAGE: &str = "\
Usage: shardbrowser-team-server [COMMAND]

  (no flag)                                      serve the team on LPBROWSER_TEAM_BIND (default 127.0.0.1:8787)
  --print-invite                                 print a fresh admin invite for that team, then exit
  --set-admin <username> <password>              set or reset the Admin account login credentials
  --create-user <username> <password> [name]     create a user login account provisioned by Admin
  --passwd <username> <new_password>             reset a user account's password
  --list-users                                   list all accounts on this server
";

/// What the command line asks for.
#[derive(Debug, PartialEq, Eq)]
enum Mode {
    Serve,
    PrintInvite,
    SetAdmin { username: String, password: String },
    CreateUser { username: String, password: String, display_name: Option<String> },
    Passwd { username: String, password: String },
    ListUsers,
    Help,
}

fn mode(args: impl IntoIterator<Item = String>) -> Result<Mode> {
    let args: Vec<String> = args.into_iter().collect();
    if args.iter().any(|a| matches!(a.as_str(), "-h" | "--help")) {
        return Ok(Mode::Help);
    }
    match args.as_slice() {
        [] => Ok(Mode::Serve),
        [flag] if flag == "--print-invite" => Ok(Mode::PrintInvite),
        [flag] if flag == "--list-users" => Ok(Mode::ListUsers),
        [flag, u, p] if flag == "--set-admin" => {
            Ok(Mode::SetAdmin { username: u.clone(), password: p.clone() })
        }
        [flag, u, p] if flag == "--create-user" => {
            Ok(Mode::CreateUser { username: u.clone(), password: p.clone(), display_name: None })
        }
        [flag, u, p, name] if flag == "--create-user" => {
            Ok(Mode::CreateUser {
                username: u.clone(),
                password: p.clone(),
                display_name: Some(name.clone()),
            })
        }
        [flag, u, p] if flag == "--passwd" => {
            Ok(Mode::Passwd { username: u.clone(), password: p.clone() })
        }
        [other, ..] => bail!("unknown or incomplete argument {other:?}\n\n{USAGE}"),
    }
}

const DEFAULT_DATA_DIR: &str = "./data";
/// Loopback, because this is somebody's own machine: facing the open internet
/// should be a decision the owner makes, not one we make for them.
const DEFAULT_BIND: &str = "127.0.0.1:8787";

#[tokio::main]
async fn main() -> Result<()> {
    let mode = mode(std::env::args().skip(1))?;
    if mode == Mode::Help {
        print!("{USAGE}");
        return Ok(());
    }
    // No colour codes where nobody reads them as colour: `docker logs`, a file.
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .with_ansi(std::io::stdout().is_terminal())
        .init();

    let bind = ENV_BIND.get().unwrap_or_else(|| DEFAULT_BIND.to_string());
    let url = PublicUrl::new(ENV_PUBLIC_URL.get().as_deref(), &bind)?;
    let cfg = Config {
        data_dir: PathBuf::from(ENV_DATA_DIR.get().unwrap_or_else(|| DEFAULT_DATA_DIR.to_string())),
        team_name: ENV_TEAM_NAME.get(),
        trash_days: trash_days(ENV_TRASH_DAYS.get().as_deref())?,
        url: Some(url.clone()),
        admin_username: ENV_ADMIN_USER.get(),
        admin_password: ENV_ADMIN_PASSWORD.get(),
    };

    match mode {
        Mode::PrintInvite => {
            // A wrong directory would quietly make a second team; say so instead.
            let db = cfg.data_dir.join("team.sqlite");
            if !db.exists() {
                bail!(
                    "no team in {}: point {} at the server's data directory",
                    cfg.data_dir.display(),
                    ENV_DATA_DIR.lp
                );
            }
            let server = Server::open(&cfg, &mut std::io::sink()).context("open the team")?;
            return server.print_invite(&url, &mut std::io::stdout().lock());
        }
        Mode::SetAdmin { username, password } => {
            let server = Server::open(&cfg, &mut std::io::sink()).context("open the server")?;
            let u = server.set_admin_login(&username, &password)?;
            println!("Admin account updated: username = {u}");
            return Ok(());
        }
        Mode::CreateUser { username, password, display_name } => {
            let server = Server::open(&cfg, &mut std::io::sink()).context("open the server")?;
            let m = server.create_user_account(&username, &password, display_name.as_deref())?;
            println!(
                "Created user account: username = {}, name = {}, id = {}",
                m.username.as_deref().unwrap_or(&username),
                m.name,
                m.id
            );
            return Ok(());
        }
        Mode::Passwd { username, password } => {
            let server = Server::open(&cfg, &mut std::io::sink()).context("open the server")?;
            let m = server.set_user_password(&username, &password)?;
            println!(
                "Password updated for user: username = {}, name = {}",
                m.username.as_deref().unwrap_or(&username),
                m.name
            );
            return Ok(());
        }
        Mode::ListUsers => {
            let db = cfg.data_dir.join("team.sqlite");
            if !db.exists() {
                bail!("no server database in {}", cfg.data_dir.display());
            }
            let server = Server::open(&cfg, &mut std::io::sink()).context("open the server")?;
            let (admin_user, members) = server.list_accounts()?;
            println!("ROLE    STATUS   USERNAME                  DISPLAY NAME");
            println!("admin   active   {:<25} Admin", admin_user);
            for m in members {
                let status = if m.active { "active" } else { "off" };
                let u = m.username.as_deref().unwrap_or("(token-only)");
                println!("user    {:<8} {:<25} {}", status, u, m.name);
            }
            return Ok(());
        }
        Mode::Help => unreachable!(),
        Mode::Serve => {}
    }

    let server = Server::open(&cfg, &mut std::io::stdout().lock())
        .context("start the team server")?;

    let listener = TcpListener::bind(&bind)
        .await
        .with_context(|| format!("listen on {bind}"))?;
    tracing::info!(
        "team {} on {} — {}",
        server.team_id(),
        listener.local_addr()?,
        server.db_path().display()
    );

    // Stop accepting and let the requests already in flight answer.
    server
        .serve(listener, async {
            stop_asked().await;
            tracing::info!("stopping: finishing the requests already in flight");
        })
        .await
        .context("serve")?;

    tracing::info!("stopped");
    Ok(())
}

/// Ctrl-C, or SIGTERM, which is how `docker stop` and systemd ask.
async fn stop_asked() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        if let Ok(mut term) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = term.recv() => {}
            }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}

/// Days in the trash: unset or blank is the default, anything else a whole number.
fn trash_days(raw: Option<&str>) -> Result<u64> {
    match raw.map(str::trim) {
        None | Some("") => Ok(DEFAULT_TRASH_DAYS),
        Some(v) => v
            .parse()
            .with_context(|| format!("{} is not a whole number of days: {v:?}", ENV_TRASH_DAYS.name)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trash_days_come_from_the_environment_or_the_default() {
        assert_eq!(trash_days(None).unwrap(), DEFAULT_TRASH_DAYS);
        assert_eq!(trash_days(Some("  ")).unwrap(), DEFAULT_TRASH_DAYS);
        assert_eq!(trash_days(Some(" 7 ")).unwrap(), 7);
        assert_eq!(trash_days(Some("0")).unwrap(), 0);
        for bad in ["-1", "seven", "1.5"] {
            assert!(trash_days(Some(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn the_new_name_wins_and_the_old_one_is_still_read() {
        let env = |set: &'static [(&'static str, &'static str)]| {
            move |k: &str| set.iter().find(|(n, _)| *n == k).map(|(_, v)| v.to_string())
        };
        let both = env(&[("SHARDBROWSER_TEAM_BIND", "0.0.0.0:1"), ("SHARDX_TEAM_BIND", "0.0.0.0:2")]);
        assert_eq!(ENV_BIND.lookup(both), Some(("0.0.0.0:1".into(), false)));
        let old = env(&[("SHARDX_TEAM_BIND", "0.0.0.0:2")]);
        assert_eq!(ENV_BIND.lookup(old), Some(("0.0.0.0:2".into(), true)));
        assert_eq!(ENV_BIND.lookup(env(&[("SHARDX_TEAM_NAME", "Ads")])), None);
        // Each setting's old name is its new one under the old prefix.
        for v in [&ENV_DATA_DIR, &ENV_BIND, &ENV_TEAM_NAME, &ENV_TRASH_DAYS, &ENV_PUBLIC_URL] {
            let rest = v.name.strip_prefix("SHARDBROWSER_TEAM_").expect(v.name);
            assert_eq!(v.old, format!("SHARDX_TEAM_{rest}"));
        }
    }

    #[test]
    fn the_command_line_serves_prints_an_invite_or_explains_itself() {
        let args = |a: &[&str]| mode(a.iter().map(|s| s.to_string()));
        assert_eq!(args(&[]).unwrap(), Mode::Serve);
        assert_eq!(args(&["--print-invite"]).unwrap(), Mode::PrintInvite);
        assert_eq!(args(&["--list-users"]).unwrap(), Mode::ListUsers);
        assert_eq!(
            args(&["--set-admin", "admin", "secret123"]).unwrap(),
            Mode::SetAdmin { username: "admin".into(), password: "secret123".into() }
        );
        assert_eq!(
            args(&["--create-user", "vera", "secret123", "Vera"]).unwrap(),
            Mode::CreateUser {
                username: "vera".into(),
                password: "secret123".into(),
                display_name: Some("Vera".into()),
            }
        );
        assert_eq!(
            args(&["--passwd", "vera", "secret456"]).unwrap(),
            Mode::Passwd { username: "vera".into(), password: "secret456".into() }
        );
        assert_eq!(args(&["--help"]).unwrap(), Mode::Help);
        assert_eq!(args(&["--print-invite", "-h"]).unwrap(), Mode::Help);
        let e = args(&["--print-invites"]).unwrap_err().to_string();
        assert!(e.contains("--print-invites") && e.contains("Usage:"), "{e}");
    }
}

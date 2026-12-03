//! The server as a launcher test runs it: in-process, on a free port, reached
//! at plain `http://` and then switched to the team's own TLS, as a launcher does.

use shardbrowser_team_server::{Action, Grant, Scope, TestServer};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// Connect, ask for the switch, shake hands with the key the server shows.
async fn wire(url: &str, key: &str) -> tokio_rustls::client::TlsStream<tokio::net::TcpStream> {
    let host = url.strip_prefix("http://").unwrap();
    let mut s = tokio::net::TcpStream::connect(host).await.unwrap();
    let ask = format!(
        "GET {} HTTP/1.1\r\nHost: {host}\r\nConnection: Upgrade\r\nUpgrade: {}\r\n\r\n",
        team_wire::PATH,
        team_wire::UPGRADE
    );
    s.write_all(ask.as_bytes()).await.unwrap();
    let mut head = Vec::new();
    while !head.ends_with(b"\r\n\r\n") {
        let mut b = [0u8; 1];
        assert_eq!(s.read(&mut b).await.unwrap(), 1, "closed during the switch");
        head.push(b[0]);
    }
    assert!(head.starts_with(b"HTTP/1.1 101"), "{}", String::from_utf8_lossy(&head));
    let pin = team_wire::Pin::to(team_wire::key_from_text(key).expect("the team's key"));
    let name = tokio_rustls::rustls::pki_types::ServerName::try_from("127.0.0.1").unwrap();
    tokio_rustls::TlsConnector::from(team_wire::client_config(pin)).connect(name, s).await.unwrap()
}

/// One request on its own connection inside the wire: status and body.
async fn http(url: &str, key: &str, method: &str, path: &str, token: &str, body: &str) -> (u16, String) {
    let host = url.strip_prefix("http://").unwrap();
    let mut s = wire(url, key).await;
    let mut req = format!("{method} {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n");
    if !token.is_empty() {
        req += &format!("Authorization: Bearer {token}\r\n");
    }
    req += &format!("Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len());
    s.write_all(req.as_bytes()).await.unwrap();
    let mut raw = String::new();
    s.read_to_string(&mut raw).await.unwrap();
    let (head, body) = raw.split_once("\r\n\r\n").unwrap();
    (head[9..12].parse().unwrap(), body.to_owned())
}

#[tokio::test]
async fn a_test_can_run_a_server_and_reach_it_over_plain_http() {
    let dir = std::env::temp_dir().join(format!("shardx-embed-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);

    let srv = TestServer::start(&dir).await.unwrap();
    assert!(srv.url.starts_with("http://127.0.0.1:"), "{}", srv.url);
    let key = srv.server.public_key();
    assert_eq!(http(&srv.url, &key, "GET", "/health", "", "").await.0, 200);

    let see = Grant { scope: Scope::Team, action: Action::See, allow: true };
    let vera = srv.add_member("Vera", &[see]).unwrap();
    let (code, me) = http(&srv.url, &key, "GET", "/me", &vera.token, "").await;
    assert_eq!(code, 200, "{me}");
    assert!(me.contains(srv.server.team_id()) && me.contains(&key), "{me}");
    let (code, p) = http(&srv.url, &key, "GET", "/permission", &vera.token, "").await;
    assert!(code == 200 && p.contains("\"permission\""), "{code} {p}");
    let (code, _) = http(&srv.url, &key, "POST", "/admin/folders", &srv.admin_token, r#"{"name":"Ads"}"#).await;
    assert_eq!(code, 201);

    // The data directory is the server: started again on it, it is the same
    // team, and the key launchers hold it to is the same one.
    let team = srv.server.team_id().to_owned();
    drop(srv);
    let again = TestServer::start(&dir).await.unwrap();
    assert_eq!(again.server.team_id(), team);
    assert_eq!(again.server.public_key(), key);
    assert_eq!(http(&again.url, &key, "GET", "/me", &vera.token, "").await.0, 200);
    drop(again);
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn account_login_syncs_across_devices_and_enforces_admin_controls() {
    let dir = std::env::temp_dir().join(format!("lpbrowser-auth-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);

    let mut cfg = shardbrowser_team_server::Config::new(&dir);
    cfg.admin_username = Some("boss".into());
    cfg.admin_password = Some("BossPass123!".into());
    let srv = TestServer::start_with(cfg).await.unwrap();
    let key = srv.server.public_key();

    // Admin logs in with username + password
    let (code, admin_login) = http(
        &srv.url,
        &key,
        "POST",
        "/auth/login",
        "",
        r#"{"username":"BOSS","password":"BossPass123!"}"#,
    )
    .await;
    assert_eq!(code, 200, "{admin_login}");
    let admin_json: serde_json::Value = serde_json::from_str(&admin_login).unwrap();
    assert_eq!(admin_json["account"]["admin"], true);
    assert_eq!(admin_json["account"]["username"], "boss");
    let admin_tok = admin_json["token"].as_str().unwrap();

    // Admin creates a user account via API
    let (code, created) = http(
        &srv.url,
        &key,
        "POST",
        "/admin/members",
        admin_tok,
        r#"{"name":"Minh Nguyen","username":"minh.nguyen","password":"UserPass999"}"#,
    )
    .await;
    assert_eq!(code, 201, "{created}");
    let created_json: serde_json::Value = serde_json::from_str(&created).unwrap();
    let user_id = created_json["id"].as_str().unwrap();
    assert_eq!(created_json["username"], "minh.nguyen");
    assert_eq!(created_json["has_password"], true);

    // Wrong password rejected
    let (code, _) = http(
        &srv.url,
        &key,
        "POST",
        "/auth/login",
        "",
        r#"{"username":"minh.nguyen","password":"WrongPassword"}"#,
    )
    .await;
    assert_eq!(code, 401);

    // User logs in on Device 1 and uploads a personal profile to /me/profiles
    let (code, login1) = http(
        &srv.url,
        &key,
        "POST",
        "/auth/login",
        "",
        r#"{"username":"Minh.Nguyen","password":"UserPass999"}"#,
    )
    .await;
    assert_eq!(code, 200, "{login1}");
    let tok1 = serde_json::from_str::<serde_json::Value>(&login1).unwrap()["token"]
        .as_str()
        .unwrap()
        .to_owned();

    let (code, put_res) = http(
        &srv.url,
        &key,
        "PUT",
        "/me/profiles/p-sync-1",
        &tok1,
        r#"{"name":"Shopee Store 1","folder":"Ecom","data":"eyJuYW1lIjoiU2hvcGVlIFN0b3JlIDEifQ==","base_revision":0}"#,
    )
    .await;
    assert_eq!(code, 201, "{put_res}");

    // User logs in on Device 2: Device 1 stays valid and Device 2 sees the synced profile immediately!
    let (code, login2) = http(
        &srv.url,
        &key,
        "POST",
        "/auth/login",
        "",
        r#"{"username":"minh.nguyen","password":"UserPass999"}"#,
    )
    .await;
    assert_eq!(code, 200, "{login2}");
    let tok2 = serde_json::from_str::<serde_json::Value>(&login2).unwrap()["token"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_eq!(http(&srv.url, &key, "GET", "/me", &tok1, "").await.0, 200, "Device 1 remains active");
    let (code, profiles_on_dev2) = http(&srv.url, &key, "GET", "/me/profiles", &tok2, "").await;
    assert_eq!(code, 200);
    assert!(profiles_on_dev2.contains("Shopee Store 1"), "{profiles_on_dev2}");

    // User changes own password -> old tokens become token_replaced, new password works
    let (code, pw_changed) = http(
        &srv.url,
        &key,
        "POST",
        "/me/password",
        &tok2,
        r#"{"current_password":"UserPass999","new_password":"NewPass2027!"}"#,
    )
    .await;
    assert_eq!(code, 200, "{pw_changed}");
    let (code, old_try) = http(&srv.url, &key, "GET", "/me", &tok1, "").await;
    assert_eq!(code, 401, "{old_try}");
    assert!(old_try.contains("token_replaced"), "{old_try}");

    // Admin disables user -> login refused with switched_off
    let (code, _) = http(
        &srv.url,
        &key,
        "PATCH",
        &format!("/admin/members/{user_id}"),
        admin_tok,
        r#"{"active":false}"#,
    )
    .await;
    assert_eq!(code, 200);
    let (code, off_login) = http(
        &srv.url,
        &key,
        "POST",
        "/auth/login",
        "",
        r#"{"username":"minh.nguyen","password":"NewPass2027!"}"#,
    )
    .await;
    assert_eq!(code, 403, "{off_login}");
    assert!(off_login.contains("switched_off"), "{off_login}");

    drop(srv);
    let _ = std::fs::remove_dir_all(&dir);
}

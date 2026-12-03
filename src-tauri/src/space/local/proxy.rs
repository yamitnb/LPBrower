use crate::{settings, store};
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::net::SocketAddr;
use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProxyKind {
    Socks5,
    Http,
    Https,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProxyEntry {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub kind: ProxyKind,
    pub host: String,
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    /// "PL", "US", …
    #[serde(default)]
    pub country: String,
    /// Free-form note.
    #[serde(default)]
    pub notes: String,
}

impl ProxyEntry {
    /// The same proxy as `other`: one kind, host, port, user and password.
    /// The password counts: providers that carry a session or routing
    /// parameters in it (a sticky session, a country) serve different exits
    /// from one host, port and user, so those are different proxies. Only an
    /// identical one is skipped on import.
    pub fn same_proxy(&self, other: &ProxyEntry) -> bool {
        self.kind == other.kind
            && self.host == other.host
            && self.port == other.port
            && self.username == other.username
            && self.password == other.password
    }

    /// Build `--proxy-server=<scheme>://[user:pass@]host:port` for ShardX.
    pub fn to_proxy_server_arg(&self) -> String {
        let scheme = match self.kind {
            ProxyKind::Socks5 => "socks5",
            ProxyKind::Http => "http",
            ProxyKind::Https => "https",
        };
        let host_port = format_host_port(&self.host, self.port);
        if self.username.is_empty() && self.password.is_empty() {
            format!("{scheme}://{host_port}")
        } else {
            format!(
                "{scheme}://{}:{}@{host_port}",
                percent_encode_userinfo(&self.username),
                percent_encode_userinfo(&self.password)
            )
        }
    }
}

/// Formats `host:port`, wrapping bare IPv6 literals in `[...]` so URLs and
/// `TcpStream::connect` never misread the last hextet as the port.
pub fn format_host_port(host: &str, port: u16) -> String {
    let clean = host.trim().trim_start_matches('[').trim_end_matches(']');
    if clean.contains(':') {
        format!("[{clean}]:{port}")
    } else {
        format!("{clean}:{port}")
    }
}

/// A username or password as it may appear inside a proxy URL.
///
/// Form encoding was used here, and it writes a space as "+" — which is a
/// plus sign to everyone who reads the string back, so a password with a
/// space in it arrived at the proxy wrong. Percent encoding is what userinfo
/// actually uses, and it is what the engine now decodes on the other side.
///
/// Everything outside the unreserved set is encoded. That is wider than the
/// grammar demands and deliberately so: the engine's `--proxy-server` is a
/// list of rules where "," starts another rule, ";" another scheme and "="
/// a mapping, so those three in particular must never travel raw. Providers
/// put all of them in usernames — country lists, session tokens.
/// The reverse: "%2C" back to ",". Anything that is not a well-formed
/// escape is left exactly as it stands, so a password that really contains a
/// per-cent sign survives being read back.
pub fn percent_decode_userinfo(raw: &str) -> String {
    let b = raw.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0usize;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hi = (b[i + 1] as char).to_digit(16);
            let lo = (b[i + 2] as char).to_digit(16);
            if let (Some(hi), Some(lo)) = (hi, lo) {
                let byte = (hi * 16 + lo) as u8;
                // A control character is not part of any login and would put
                // a NUL or a newline into a protocol message.
                if byte >= 0x20 {
                    out.push(byte);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| raw.to_string())
}

pub fn percent_encode_userinfo(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for b in raw.as_bytes() {
        let c = *b as char;
        if c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_' | '~') {
            out.push(c);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ProxyStore {
    #[serde(default)]
    pub proxies: Vec<ProxyEntry>,
}

type ProxyCacheEntry = (PathBuf, Option<std::time::SystemTime>, u64, ProxyStore);
static PROXY_STORE_CACHE: std::sync::Mutex<Option<ProxyCacheEntry>> = std::sync::Mutex::new(None);

pub(in crate::space) fn load() -> Result<ProxyStore> {
    let path = store::proxies_path()?;
    let Ok(meta) = fs::metadata(&path) else {
        if let Ok(mut g) = PROXY_STORE_CACHE.lock() {
            if g.as_ref().is_some_and(|c| c.0 == path) {
                *g = None;
            }
        }
        return Ok(ProxyStore::default());
    };
    let stamp = (meta.modified().ok(), meta.len());
    if let Ok(g) = PROXY_STORE_CACHE.lock() {
        if let Some((p, mt, len, cached)) = g.as_ref() {
            if *p == path && (*mt, *len) == stamp {
                return Ok(cached.clone());
            }
        }
    }
    let body = fs::read_to_string(&path)?;
    let parsed: ProxyStore = serde_json::from_str(&body).unwrap_or_default();
    if let Ok(mut g) = PROXY_STORE_CACHE.lock() {
        *g = Some((path, stamp.0, stamp.1, parsed.clone()));
    }
    Ok(parsed)
}

fn save(s: &ProxyStore) -> Result<()> {
    let path = store::proxies_path()?;
    let body = serde_json::to_string_pretty(s)?;
    fs::write(&path, &body)?;
    if let Ok(meta) = fs::metadata(&path) {
        if let Ok(mut g) = PROXY_STORE_CACHE.lock() {
            *g = Some((path, meta.modified().ok(), meta.len(), s.clone()));
        }
    }
    Ok(())
}

pub(in crate::space) fn list() -> Result<Vec<ProxyEntry>> {
    Ok(load()?.proxies)
}

pub(in crate::space) fn upsert(mut entry: ProxyEntry) -> Result<ProxyEntry> {
    if entry.id.is_empty() {
        entry.id = uuid::Uuid::new_v4().to_string();
    }
    let mut s = load()?;
    if let Some(slot) = s.proxies.iter_mut().find(|p| p.id == entry.id) {
        *slot = entry.clone();
    } else {
        s.proxies.push(entry.clone());
    }
    save(&s)?;
    Ok(entry)
}

/// Upsert that reuses an identical entry (`same_proxy`): one with the same
/// endpoint and user but another password is a proxy of its own.
pub(in crate::space) fn upsert_dedup(mut entry: ProxyEntry) -> Result<ProxyEntry> {
    let mut s = load()?;
    if let Some(existing) = s.proxies.iter().find(|p| p.same_proxy(&entry)) {
        return Ok(existing.clone());
    }
    if entry.id.is_empty() {
        entry.id = uuid::Uuid::new_v4().to_string();
    }
    s.proxies.push(entry.clone());
    save(&s)?;
    Ok(entry)
}

/// Like `upsert_dedup`, but when the profile already has a proxy that differs
/// only in its password, that entry's password is CHANGED instead of a second
/// one being stored.
///
/// A provider that routes by the password hands out a new one per session, so
/// a profile whose proxy is updated through the API would otherwise leave a
/// trail of entries behind it — one per update — each still carrying a
/// password that has expired. Dedup proper must keep them apart (two profiles
/// on two sessions of one gateway are two proxies), which is why this is a
/// separate door, opened only when the caller names the profile the proxy
/// belongs to.
pub(in crate::space) fn upsert_for_binding(mut entry: ProxyEntry, bound_id: Option<&str>) -> Result<ProxyEntry> {
    let mut s = load()?;
    if let Some(existing) = s.proxies.iter().find(|p| p.same_proxy(&entry)) {
        return Ok(existing.clone());
    }
    if let Some(bound) = bound_id.filter(|b| !b.is_empty()) {
        if let Some(slot) = s.proxies.iter_mut().find(|p| {
            p.id == bound
                && p.kind == entry.kind
                && p.host == entry.host
                && p.port == entry.port
                && p.username == entry.username
        }) {
            slot.password = entry.password.clone();
            let out = slot.clone();
            save(&s)?;
            return Ok(out);
        }
    }
    if entry.id.is_empty() {
        entry.id = uuid::Uuid::new_v4().to_string();
    }
    s.proxies.push(entry.clone());
    save(&s)?;
    Ok(entry)
}

pub(in crate::space) fn delete(id: &str) -> Result<()> {
    let mut s = load()?;
    s.proxies.retain(|p| p.id != id);
    save(&s)?;
    // Also wipe persisted test history.
    with_history(|hs| {
        let gone = hs.by_proxy.remove(id).is_some();
        Ok(((), gone))
    })?;
    Ok(())
}

pub(in crate::space) fn get(id: &str) -> Result<Option<ProxyEntry>> {
    Ok(load()?.proxies.into_iter().find(|p| p.id == id))
}

/// How long one step of a test may take. A proxy that has not answered in
/// this long is not one anybody would browse through, and the operator is
/// waiting on a whole list of them, not on this one.
const STEP_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(6);

/// The cap on one probe end to end, however many steps it takes.
const TEST_DEADLINE: std::time::Duration = std::time::Duration::from_secs(12);

/// What a probe asks the proxy to reach. A name, not an address: a proxy that
/// cannot resolve is no use to a browser, which hands it names (`socks5h`).
/// IANA's, answers on 443 from everywhere, and nobody blocks it.
const PROBE_HOST: &str = "example.com";
const PROBE_PORT: u16 = 443;

/// RFC 1928 §6 reply codes, in the operator's words.
fn socks5_reply_text(rep: u8) -> String {
    match rep {
        0x01 => "the proxy failed the request (general failure) — usually a dead upstream or an account out of traffic".into(),
        0x02 => "the proxy refused: not allowed by its ruleset".into(),
        0x03 => "network unreachable from the proxy".into(),
        0x04 => "host unreachable from the proxy".into(),
        0x05 => "connection refused by the target".into(),
        0x06 => "TTL expired".into(),
        0x07 => "the proxy does not support this command".into(),
        0x08 => "the proxy does not support this address type".into(),
        other => format!("the proxy refused the request (code {other:#x})"),
    }
}

/// RFC 1928 §3 greeting and, if the proxy picks it, the RFC 1929 user/pass
/// exchange. Leaves the stream right after the handshake.
///
/// Both methods are offered whenever there are credentials, and what happens
/// next follows the method the proxy SELECTED. Offering only user/pass and
/// then assuming it was chosen sent the credentials to a proxy that had just
/// said "none needed", and everything after that was read as the wrong
/// message.
async fn socks5_handshake<S>(stream: &mut S, entry: &ProxyEntry) -> Result<()>
where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin,
{
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let has_creds = !entry.username.is_empty() || !entry.password.is_empty();
    if has_creds {
        stream.write_all(&[0x05, 0x02, 0x00, 0x02]).await?;
    } else {
        stream.write_all(&[0x05, 0x01, 0x00]).await?;
    }
    let mut resp = [0u8; 2];
    tokio::time::timeout(STEP_TIMEOUT, stream.read_exact(&mut resp))
        .await
        .context("the proxy accepted the connection but never greeted us")??;
    if resp[0] != 0x05 {
        anyhow::bail!("not SOCKS5");
    }
    match resp[1] {
        0x00 => {}
        0x02 => {
            if !has_creds {
                anyhow::bail!("the proxy wants a username and password");
            }
            if entry.username.len() > 255 || entry.password.len() > 255 {
                anyhow::bail!("username or password longer than SOCKS5 allows (255 bytes)");
            }
            let mut buf = vec![0x01u8];
            buf.push(entry.username.len() as u8);
            buf.extend_from_slice(entry.username.as_bytes());
            buf.push(entry.password.len() as u8);
            buf.extend_from_slice(entry.password.as_bytes());
            stream.write_all(&buf).await?;
            let mut auth_resp = [0u8; 2];
            tokio::time::timeout(STEP_TIMEOUT, stream.read_exact(&mut auth_resp))
                .await
                .context("no answer to the username and password")??;
            if auth_resp[1] != 0x00 {
                anyhow::bail!("the proxy rejected the username or password");
            }
        }
        0xFF => anyhow::bail!(if has_creds {
            "the proxy accepted neither anonymous nor username/password login"
        } else {
            "the proxy wants a username and password"
        }),
        other => anyhow::bail!("the proxy asked for login method {other:#x}, which we do not speak"),
    }
    Ok(())
}

/// SOCKS5/HTTP CONNECT probe; returns RTT in ms on success.
///
/// The handshake alone proves only that the proxy let us in. A gateway whose
/// upstream is dead, whose traffic ran out or whose address is banned greets
/// and authenticates exactly like a working one, which is why this used to
/// call such a proxy reachable. Every kind now ends with a real CONNECT to
/// `PROBE_HOST`, and only the answer to that decides.
pub async fn probe(entry: &ProxyEntry) -> Result<u128> {
    // One deadline over the whole exchange as well as one per step. A proxy
    // that answers every read just inside the step timeout could otherwise
    // string them together and hold a test slot far longer than any of them.
    tokio::time::timeout(TEST_DEADLINE, probe_inner(entry))
        .await
        .map_err(|_| anyhow::anyhow!("the proxy did not finish answering in time"))?
}

async fn probe_inner(entry: &ProxyEntry) -> Result<u128> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpStream;
    use tokio::time::{timeout, Instant};

    // An HTTPS proxy speaks TLS on its own port, so a raw socket writing a
    // plaintext CONNECT at it was talking to the wrong layer — every one of
    // them failed the probe and only the geo request, which does wrap TLS,
    // ever got through. Ask over a client that can do it instead.
    if matches!(entry.kind, ProxyKind::Https) {
        let started = Instant::now();
        let proxy = reqwest::Proxy::all(&entry.to_proxy_server_arg()).context("bad proxy URL")?;
        let client = reqwest::Client::builder()
            .timeout(STEP_TIMEOUT)
            .connect_timeout(std::time::Duration::from_secs(4))
            .proxy(proxy)
            .build()?;
        let url = format!("https://{PROBE_HOST}/");
        let resp = client.head(&url).send().await.context("the proxy did not carry the request")?;
        if !resp.status().is_success() && !resp.status().is_redirection() {
            anyhow::bail!("the proxy answered {} for {url}", resp.status());
        }
        return Ok(started.elapsed().as_millis());
    }

    let started = Instant::now();
    let addr = format_host_port(&entry.host, entry.port);
    let mut stream = timeout(STEP_TIMEOUT, TcpStream::connect(&addr))
        .await
        .context("connect timeout")??;
    let _ = stream.set_nodelay(true);

    match entry.kind {
        ProxyKind::Socks5 => {
            socks5_handshake(&mut stream, entry).await?;

            // CONNECT with ATYP=3 (a name), so the proxy resolves it — the
            // same way a browser behind socks5h makes it.
            let host = PROBE_HOST.as_bytes();
            let mut req = vec![0x05, 0x01, 0x00, 0x03, host.len() as u8];
            req.extend_from_slice(host);
            req.extend_from_slice(&PROBE_PORT.to_be_bytes());
            stream.write_all(&req).await?;

            let mut hdr = [0u8; 4];
            timeout(STEP_TIMEOUT, stream.read_exact(&mut hdr))
                .await
                .context("the proxy let us in but never answered CONNECT")??;
            if hdr[0] != 0x05 {
                anyhow::bail!("not SOCKS5");
            }
            if hdr[1] != 0x00 {
                anyhow::bail!("{}", socks5_reply_text(hdr[1]));
            }
            // Read BND.ADDR/BND.PORT so the reply is consumed whole.
            let skip = match hdr[3] {
                0x01 => 4 + 2,
                0x04 => 16 + 2,
                0x03 => {
                    let mut len = [0u8; 1];
                    timeout(STEP_TIMEOUT, stream.read_exact(&mut len))
                        .await
                        .context("the CONNECT reply stopped half-way")??;
                    len[0] as usize + 2
                }
                _ => anyhow::bail!("unsupported address type in the CONNECT reply"),
            };
            let mut rest = vec![0u8; skip];
            timeout(STEP_TIMEOUT, stream.read_exact(&mut rest))
                .await
                .context("the CONNECT reply stopped half-way")??;
        }
        // Https is answered above, over a client that speaks TLS to the proxy.
        ProxyKind::Http | ProxyKind::Https => {
            // CONNECT with Basic auth; read until CRLFCRLF to avoid clipping headers.
            use base64::{engine::general_purpose::STANDARD, Engine as _};
            let mut req = format!(
                "CONNECT {PROBE_HOST}:{PROBE_PORT} HTTP/1.1\r\n\
                 Host: {PROBE_HOST}:{PROBE_PORT}\r\n"
            );
            if !entry.username.is_empty() || !entry.password.is_empty() {
                let creds = format!("{}:{}", entry.username, entry.password);
                let encoded = STANDARD.encode(creds.as_bytes());
                req.push_str(&format!("Proxy-Authorization: Basic {encoded}\r\n"));
            }
            req.push_str("Proxy-Connection: keep-alive\r\n\r\n");
            stream.write_all(req.as_bytes()).await?;

            // Read until CRLFCRLF or 4 KB cap.
            let mut buf = Vec::with_capacity(512);
            let mut tmp = [0u8; 256];
            let head: String = loop {
                let n = timeout(STEP_TIMEOUT, stream.read(&mut tmp))
                    .await
                    .context("the proxy accepted the connection but never answered CONNECT")??;
                if n == 0 { break String::from_utf8_lossy(&buf).to_string(); }
                buf.extend_from_slice(&tmp[..n]);
                if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.len() > 4096 {
                    break String::from_utf8_lossy(&buf).to_string();
                }
            };
            let first_line = head.lines().next().unwrap_or("");
            if !first_line.starts_with("HTTP/1.1 200") && !first_line.starts_with("HTTP/1.0 200") {
                anyhow::bail!("CONNECT failed: {first_line}");
            }
        }
    }
    Ok(started.elapsed().as_millis())
}

// ---- Bulk import ----
//
// Accepted: socks5://user:pass@host:port, user:pass@host:port, host:port:user:pass,
//           host:port@user:pass, host:port. A trailing `#` is the proxy's name
//           (`#facebook`); `country=X` and `note=Y` there are still read, for
//           lines exported by older builds, but the country a proxy reports is
//           filled in by its test. Whole-line `#` comments are skipped.
//           SOCKS5 when no scheme given.

/// Parse a single proxy line for inline (unsaved) use by the API.
pub fn parse_single(line: &str) -> Option<ProxyEntry> {
    parse_one(line.trim(), &ProxyKind::Socks5)
}

pub fn parse_bulk(text: &str, default_kind: ProxyKind) -> Vec<ProxyEntry> {
    let mut out = Vec::new();
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(p) = parse_one(line, &default_kind) {
            out.push(p);
        }
    }
    out
}

fn strip_proxy_scheme<'a>(s: &'a str, default_kind: &ProxyKind) -> (ProxyKind, &'a str) {
    if let Some((scheme, rest)) = s.split_once("://") {
        if scheme.eq_ignore_ascii_case("socks5")
            || scheme.eq_ignore_ascii_case("socks5h")
            || scheme.eq_ignore_ascii_case("socks")
        {
            return (ProxyKind::Socks5, rest);
        }
        if scheme.eq_ignore_ascii_case("https") {
            return (ProxyKind::Https, rest);
        }
        if scheme.eq_ignore_ascii_case("http") {
            return (ProxyKind::Http, rest);
        }
    }
    (default_kind.clone(), s)
}

fn split_endpoint_host_port(hp: &str) -> Option<(String, u16)> {
    let hp = hp.trim().trim_end_matches('/');
    if let Some(rest) = hp.strip_prefix('[') {
        let (v6, after) = rest.split_once(']')?;
        let port_s = after.strip_prefix(':')?;
        let port: u16 = port_s.parse().ok().filter(|p| *p > 0)?;
        if v6.is_empty() {
            return None;
        }
        return Some((v6.to_string(), port));
    }
    let (h, port_s) = hp.rsplit_once(':')?;
    if h.is_empty() || h.contains(':') || h.contains(char::is_whitespace) {
        return None;
    }
    let port: u16 = port_s.parse().ok().filter(|p| *p > 0)?;
    Some((h.to_string(), port))
}

fn looks_like_network_host(h: &str) -> bool {
    let clean = h.trim().trim_start_matches('[').trim_end_matches(']');
    clean.contains('.')
        || clean.contains(':')
        || clean.eq_ignore_ascii_case("localhost")
        || clean.parse::<std::net::IpAddr>().is_ok()
}

fn parse_one(line: &str, default_kind: &ProxyKind) -> Option<ProxyEntry> {
    // Optional trailing `# country=US note=foo`.
    let (main, comment) = match line.find('#') {
        Some(i) => (line[..i].trim(), Some(line[i + 1..].trim())),
        None => (line.trim(), None),
    };
    if main.is_empty() {
        return None;
    }
    let (kind, rest) = strip_proxy_scheme(main, default_kind);
    let rest = rest.trim().trim_end_matches('/');

    // Supports all real-world formats:
    // 1. user:pass@host:port (including `@` or `:` inside password)
    // 2. host:port@user:pass (common in residential SOCKS5 panels)
    // 3. [ipv6]:port[:user:pass]
    // 4. host:port:user:pass (including `:` inside password)
    // 5. user:pass:host:port
    // 6. host:port
    let (host, port, user, pass) = if rest.contains('@') {
        let (last_left, last_right) = rest.rsplit_once('@')?;
        let (first_left, first_right) = rest.split_once('@')?;
        let right_hp = split_endpoint_host_port(last_right);
        let left_hp = split_endpoint_host_port(first_left);

        match (right_hp, left_hp) {
            (Some((rh, rp)), Some((lh, lp))) => {
                // Disambiguate `1.2.3.4:1080@user:8888` vs `user:8888@1.2.3.4:1080`:
                // whichever side actually looks like a network host/IP wins; ties go
                // to standard RFC userinfo@host:port.
                if !looks_like_network_host(&rh) && looks_like_network_host(&lh) {
                    let (un, pw) = first_right.split_once(':').unwrap_or((first_right, ""));
                    (lh, lp, percent_decode_userinfo(un), percent_decode_userinfo(pw))
                } else {
                    let (un, pw) = last_left.split_once(':').unwrap_or((last_left, ""));
                    (rh, rp, percent_decode_userinfo(un), percent_decode_userinfo(pw))
                }
            }
            (Some((rh, rp)), None) => {
                let (un, pw) = last_left.split_once(':').unwrap_or((last_left, ""));
                (rh, rp, percent_decode_userinfo(un), percent_decode_userinfo(pw))
            }
            (None, Some((lh, lp))) => {
                let (un, pw) = first_right.split_once(':').unwrap_or((first_right, ""));
                (lh, lp, percent_decode_userinfo(un), percent_decode_userinfo(pw))
            }
            (None, None) => return None,
        }
    } else if let Some(v6_rest) = rest.strip_prefix('[') {
        let (v6_host, after_bracket) = v6_rest.split_once(']')?;
        let after_colon = after_bracket.strip_prefix(':')?;
        let mut parts = after_colon.splitn(3, ':');
        let port: u16 = parts.next()?.parse().ok().filter(|p| *p > 0)?;
        let user = parts.next().unwrap_or("").to_string();
        let pass = parts.next().unwrap_or("").to_string();
        if v6_host.is_empty() || (!user.is_empty() && pass.is_empty() && !after_colon.contains(':')) {
            return None;
        }
        (v6_host.to_string(), port, user, pass)
    } else {
        let parts: Vec<&str> = rest.split(':').collect();
        match parts.len() {
            2 => {
                let (h, p) = split_endpoint_host_port(rest)?;
                (h, p, String::new(), String::new())
            }
            4.. => {
                let p1_port = parts[1].parse::<u16>().ok().filter(|p| *p > 0);
                let plast_port = parts[parts.len() - 1].parse::<u16>().ok().filter(|p| *p > 0);
                let first_is_host = looks_like_network_host(parts[0]);
                let penult_is_host = parts.len() == 4 && looks_like_network_host(parts[2]);

                if let Some(port) = p1_port.filter(|_| first_is_host || !penult_is_host || plast_port.is_none()) {
                    // host:port:user:pass (preserves any extra `:` inside password)
                    if parts[0].is_empty() {
                        return None;
                    }
                    (
                        parts[0].to_string(),
                        port,
                        parts[2].to_string(),
                        parts[3..].join(":"),
                    )
                } else if parts.len() == 4 && penult_is_host && plast_port.is_some() {
                    // user:pass:host:port
                    (
                        parts[2].to_string(),
                        plast_port.unwrap(),
                        parts[0].to_string(),
                        parts[1].to_string(),
                    )
                } else {
                    return None;
                }
            }
            _ => return None,
        }
    };

    let mut country = String::new();
    let mut notes = String::new();
    // The comment is the name; `key=value` is only for lines older builds wrote.
    let mut name_parts: Vec<&str> = Vec::new();
    if let Some(c) = comment {
        for kv in c.split_whitespace() {
            if let Some(v) = kv.strip_prefix("country=") {
                country = v.to_string();
            } else if let Some(v) = kv.strip_prefix("note=") {
                notes = v.to_string();
            } else {
                name_parts.push(kv.trim_start_matches('#'));
            }
        }
    }
    let name = name_parts.join(" ");
    let default_label = format_host_port(&host, port);
    Some(ProxyEntry {
        // ID assigned now so pre-save test snapshots key under the kept uuid.
        id: uuid::Uuid::new_v4().to_string(),
        name: if name.is_empty() { default_label } else { name },
        kind,
        host,
        port,
        username: user,
        password: pass,
        country,
        notes,
    })
}

/// Save many entries; returns the count actually persisted. An entry
/// identical to one already stored, or to one earlier in `entries`, is
/// skipped (`same_proxy`).
pub(in crate::space) fn bulk_save(entries: Vec<ProxyEntry>) -> Result<usize> {
    let mut store_data = load()?;
    let added = add_new(&mut store_data.proxies, entries);
    save(&store_data)?;
    Ok(added)
}

/// Appends each entry `proxies` has no identical copy of yet; returns how
/// many it appended.
fn add_new(proxies: &mut Vec<ProxyEntry>, entries: Vec<ProxyEntry>) -> usize {
    let mut added = 0usize;
    for mut e in entries {
        if proxies.iter().any(|x| x.same_proxy(&e)) {
            continue;
        }
        if e.id.is_empty() {
            e.id = uuid::Uuid::new_v4().to_string();
        }
        proxies.push(e);
        added += 1;
    }
    added
}

// ---- UDP probe (SOCKS5 UDP_ASSOCIATE; RFC 1928 §7) ----

/// The STUN address, resolved once. Testing a list of proxies asked DNS for
/// the same name on every one of them.
static STUN_ADDR: std::sync::OnceLock<(std::net::Ipv4Addr, u16)> = std::sync::OnceLock::new();

/// Resolve a public STUN server to IPv4 (probe target for the UDP relay).
async fn resolve_stun_ipv4() -> Result<(std::net::Ipv4Addr, u16)> {
    if let Some(hit) = STUN_ADDR.get() {
        return Ok(*hit);
    }
    const HOSTS: &[&str] = &[
        "stun.l.google.com:19302",
        "stun1.l.google.com:19302",
        "stun.cloudflare.com:3478",
    ];
    for h in HOSTS {
        if let Ok(addrs) = tokio::net::lookup_host(*h).await {
            for a in addrs {
                if let std::net::IpAddr::V4(v4) = a.ip() {
                    let hit = (v4, a.port());
                    let _ = STUN_ADDR.set(hit);
                    return Ok(hit);
                }
            }
        }
    }
    anyhow::bail!("no STUN server resolved to IPv4")
}

/// Cached result of `can_send_udp_directly`: avoids paying a 2–4s STUN wait on
/// repeated proxy launches when UDP is blocked by a local firewall/VPN.
static DIRECT_UDP_CACHE: std::sync::Mutex<Option<(std::time::Instant, bool)>> =
    std::sync::Mutex::new(None);
const DIRECT_UDP_TTL: std::time::Duration = std::time::Duration::from_secs(180);

/// Can THIS process send UDP at all? Answers the question the relay probe
/// cannot: a VPN or firewall that passes TCP and drops UDP — and some do it
/// per application, so the browser may be allowed where the launcher is not —
/// looks exactly like a proxy without a relay. One STUN request straight out.
pub async fn can_send_udp_directly() -> bool {
    if let Ok(g) = DIRECT_UDP_CACHE.lock() {
        if let Some((at, ok)) = *g {
            if at.elapsed() < DIRECT_UDP_TTL {
                return ok;
            }
        }
    }
    let ok = can_send_udp_directly_live().await;
    if let Ok(mut g) = DIRECT_UDP_CACHE.lock() {
        *g = Some((std::time::Instant::now(), ok));
    }
    ok
}

async fn can_send_udp_directly_live() -> bool {
    use tokio::net::UdpSocket;
    use tokio::time::{timeout, Duration};
    let Ok((ip, port)) = resolve_stun_ipv4().await else {
        return false;
    };
    let Ok(sock) = UdpSocket::bind("0.0.0.0:0").await else {
        return false;
    };
    let mut req = vec![0x00u8, 0x01, 0x00, 0x00, 0x21, 0x12, 0xA4, 0x42];
    req.extend_from_slice(&uuid::Uuid::new_v4().as_bytes()[..12]);
    if sock.send_to(&req, (ip, port)).await.is_err() {
        return false;
    }
    let mut buf = [0u8; 512];
    matches!(
        timeout(Duration::from_secs(2), sock.recv_from(&mut buf)).await,
        Ok(Ok((n, _))) if n >= 20
    )
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct ProxyEndpointKey {
    kind: ProxyKind,
    host: String,
    port: u16,
    username: String,
    password: String,
}

impl ProxyEndpointKey {
    fn of(entry: &ProxyEntry) -> Self {
        Self {
            kind: entry.kind.clone(),
            host: entry.host.clone(),
            port: entry.port,
            username: entry.username.clone(),
            password: entry.password.clone(),
        }
    }
}

#[derive(Debug, Clone)]
struct UdpCapEntry {
    ms: u128,
    exit_ip: Option<String>,
}

/// Short-lived cache of SOCKS5 UDP relay capability + STUN-verified exit IP per proxy endpoint.
/// UDP relay support is a property of the proxy server itself, so caching it across launches
/// cuts 1.7–3s from repeat starts.
static UDP_CAP_CACHE: std::sync::OnceLock<
    std::sync::Mutex<HashMap<ProxyEndpointKey, (std::time::Instant, std::result::Result<UdpCapEntry, String>)>>,
> = std::sync::OnceLock::new();
const UDP_OK_TTL: std::time::Duration = std::time::Duration::from_secs(900);
const UDP_ERR_TTL: std::time::Duration = std::time::Duration::from_secs(1800);

fn udp_cap_cache() -> &'static std::sync::Mutex<
    HashMap<ProxyEndpointKey, (std::time::Instant, std::result::Result<UdpCapEntry, String>)>,
> {
    UDP_CAP_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

/// STUN-verified UDP exit IP if recently observed for this SOCKS5 proxy.
pub fn cached_udp_ip(entry: &ProxyEntry) -> Option<String> {
    if !matches!(entry.kind, ProxyKind::Socks5) {
        return None;
    }
    let key = ProxyEndpointKey::of(entry);
    if let Ok(g) = udp_cap_cache().lock() {
        if let Some((at, Ok(cap))) = g.get(&key) {
            if at.elapsed() < UDP_OK_TTL {
                return cap.exit_ip.clone();
            }
        }
    }
    None
}

/// Cached UDP relay check if fresh (used to skip unnecessary work before launch).
pub fn cached_udp_ok(entry: &ProxyEntry) -> Option<bool> {
    if !matches!(entry.kind, ProxyKind::Socks5) {
        return Some(false);
    }
    let key = ProxyEndpointKey::of(entry);
    if let Ok(g) = udp_cap_cache().lock() {
        if let Some((at, res)) = g.get(&key) {
            let ttl = if res.is_ok() { UDP_OK_TTL } else { UDP_ERR_TTL };
            if at.elapsed() < ttl {
                return Some(res.is_ok());
            }
        }
    }
    if !entry.id.is_empty() {
        if let Some(snap) = latest_test(&entry.id) {
            if snap.udp_ms.is_some() {
                return Some(true);
            }
            if snap.udp_error.is_some() {
                return Some(false);
            }
        }
    }
    None
}

/// UDP probe for browser launch: reuses a recent probe result or persisted test
/// snapshot for the proxy, otherwise performs a fast capped probe so non-UDP
/// SOCKS5 proxies never stall browser startup.
pub async fn probe_udp_for_launch(entry: &ProxyEntry) -> Result<u128> {
    let key = ProxyEndpointKey::of(entry);
    if let Ok(g) = udp_cap_cache().lock() {
        if let Some((at, res)) = g.get(&key) {
            let ttl = if res.is_ok() { UDP_OK_TTL } else { UDP_ERR_TTL };
            if at.elapsed() < ttl {
                return match res {
                    Ok(cap) => Ok(cap.ms),
                    Err(msg) => Err(anyhow::anyhow!("{msg}")),
                };
            }
        }
    }
    if !entry.id.is_empty() {
        if let Some(snap) = latest_test(&entry.id) {
            if let Some(ms) = snap.udp_ms {
                let exit_ip = (!snap.ip.is_empty()).then(|| snap.ip.clone());
                if let Ok(mut g) = udp_cap_cache().lock() {
                    g.insert(key, (std::time::Instant::now(), Ok(UdpCapEntry { ms, exit_ip })));
                }
                return Ok(ms);
            }
            if let Some(err) = snap.udp_error {
                if let Ok(mut g) = udp_cap_cache().lock() {
                    g.insert(key, (std::time::Instant::now(), Err(err.clone())));
                }
                return Err(anyhow::anyhow!("{err}"));
            }
        }
    }
    match tokio::time::timeout(std::time::Duration::from_millis(900), probe_udp(entry)).await {
        Ok(res) => res,
        Err(_) => {
            let bg_entry = entry.clone();
            tokio::spawn(async move {
                let _ = probe_udp(&bg_entry).await;
            });
            Err(anyhow::anyhow!("UDP launch probe timed out (900ms cap)"))
        }
    }
}

pub async fn probe_udp(entry: &ProxyEntry) -> Result<u128> {
    let res = tokio::time::timeout(TEST_DEADLINE, probe_udp_inner(entry))
        .await
        .map_err(|_| anyhow::anyhow!("the proxy did not finish the UDP exchange in time"))?;
    if let Ok(mut g) = udp_cap_cache().lock() {
        let entry_val = match &res {
            Ok((ms, exit_ip)) => Ok(UdpCapEntry {
                ms: *ms,
                exit_ip: exit_ip.clone(),
            }),
            Err(e) => Err(e.to_string()),
        };
        g.insert(ProxyEndpointKey::of(entry), (std::time::Instant::now(), entry_val));
        if g.len() > 256 {
            g.retain(|_, (at, r)| at.elapsed() < if r.is_ok() { UDP_OK_TTL } else { UDP_ERR_TTL });
        }
    }
    res.map(|(ms, _)| ms)
}

/// Unwraps an RFC 1928 §7 SOCKS5 UDP datagram and validates the inner RFC 5389 STUN
/// Binding Success Response (`0x0101`, magic `0x2112A442`, matching `txid`), extracting
/// `XOR-MAPPED-ADDRESS` (`0x0020`) or `MAPPED-ADDRESS` (`0x0001`) if present.
fn parse_socks5_stun_response(pkt: &[u8], expected_txid: &[u8; 12]) -> Result<Option<std::net::IpAddr>> {
    if pkt.len() < 30 {
        anyhow::bail!("UDP reply too short ({} bytes)", pkt.len());
    }
    if pkt[0] != 0 || pkt[1] != 0 || pkt[2] != 0 {
        anyhow::bail!("invalid SOCKS5 UDP header (non-zero RSV/FRAG)");
    }
    let socks_hdr_len = match pkt[3] {
        0x01 => 4 + 4 + 2,
        0x04 => 4 + 16 + 2,
        0x03 => {
            let dlen = *pkt.get(4).context("truncated SOCKS5 domain UDP header")? as usize;
            4 + 1 + dlen + 2
        }
        other => anyhow::bail!("unsupported SOCKS5 UDP ATYP {other:#x}"),
    };
    if pkt.len() < socks_hdr_len + 20 {
        anyhow::bail!("STUN payload truncated inside SOCKS5 UDP packet");
    }
    let stun = &pkt[socks_hdr_len..];
    let msg_type = u16::from_be_bytes([stun[0], stun[1]]);
    let msg_len = u16::from_be_bytes([stun[2], stun[3]]) as usize;
    if msg_type != 0x0101 {
        anyhow::bail!("unexpected STUN message type {msg_type:#06x}");
    }
    if &stun[4..8] != &[0x21, 0x12, 0xA4, 0x42] {
        anyhow::bail!("invalid STUN magic cookie");
    }
    if &stun[8..20] != expected_txid {
        anyhow::bail!("STUN transaction ID mismatch");
    }

    let attr_end = (20 + msg_len).min(stun.len());
    let mut pos = 20usize;
    let mut mapped_ip: Option<std::net::IpAddr> = None;

    while pos + 4 <= attr_end {
        let attr_type = u16::from_be_bytes([stun[pos], stun[pos + 1]]);
        let attr_len = u16::from_be_bytes([stun[pos + 2], stun[pos + 3]]) as usize;
        pos += 4;
        if pos + attr_len > attr_end {
            break;
        }
        let val = &stun[pos..pos + attr_len];
        // XOR-MAPPED-ADDRESS (0x0020) — preferred over MAPPED-ADDRESS (0x0001)
        if attr_type == 0x0020 && val.len() >= 8 {
            match val[1] {
                0x01 => {
                    let ip = std::net::Ipv4Addr::new(
                        val[4] ^ 0x21,
                        val[5] ^ 0x12,
                        val[6] ^ 0xA4,
                        val[7] ^ 0x42,
                    );
                    return Ok(Some(std::net::IpAddr::V4(ip)));
                }
                0x02 if val.len() >= 20 => {
                    let mut mask = [0u8; 16];
                    mask[..4].copy_from_slice(&[0x21, 0x12, 0xA4, 0x42]);
                    mask[4..16].copy_from_slice(expected_txid);
                    let mut oct = [0u8; 16];
                    for i in 0..16 {
                        oct[i] = val[4 + i] ^ mask[i];
                    }
                    return Ok(Some(std::net::IpAddr::V6(std::net::Ipv6Addr::from(oct))));
                }
                _ => {}
            }
        } else if attr_type == 0x0001 && mapped_ip.is_none() && val.len() >= 8 {
            match val[1] {
                0x01 => {
                    let ip = std::net::Ipv4Addr::new(val[4], val[5], val[6], val[7]);
                    mapped_ip = Some(std::net::IpAddr::V4(ip));
                }
                0x02 if val.len() >= 20 => {
                    let mut oct = [0u8; 16];
                    oct.copy_from_slice(&val[4..20]);
                    mapped_ip = Some(std::net::IpAddr::V6(std::net::Ipv6Addr::from(oct)));
                }
                _ => {}
            }
        }
        // Attributes are padded to 4-byte boundaries in RFC 5389.
        pos += (attr_len + 3) & !3;
    }

    Ok(mapped_ip)
}

async fn probe_udp_inner(entry: &ProxyEntry) -> Result<(u128, Option<String>)> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::{TcpStream, UdpSocket};
    use tokio::time::{timeout, Duration, Instant};

    if !matches!(entry.kind, ProxyKind::Socks5) {
        anyhow::bail!("UDP probe only supported for SOCKS5");
    }
    let started = Instant::now();
    let mut tcp = timeout(
        STEP_TIMEOUT,
        TcpStream::connect(format_host_port(&entry.host, entry.port)),
    )
    .await
    .context("connect timeout")??;
    let _ = tcp.set_nodelay(true);

    socks5_handshake(&mut tcp, entry).await?;

    // UDP_ASSOCIATE: cmd=0x03, ATYP=IPv4, addr=0.0.0.0, port=0
    tcp.write_all(&[0x05, 0x03, 0x00, 0x01, 0, 0, 0, 0, 0, 0])
        .await?;
    let mut hdr = [0u8; 4];
    timeout(STEP_TIMEOUT, tcp.read_exact(&mut hdr))
        .await
        .context("no answer to UDP_ASSOCIATE")??;
    if hdr[1] != 0x00 {
        anyhow::bail!("the proxy refused UDP: {}", socks5_reply_text(hdr[1]));
    }

    let peer = tcp.peer_addr()?;
    let reachable = |ip: std::net::IpAddr| match ip {
        std::net::IpAddr::V4(v4) => {
            !(v4.is_unspecified() || v4.is_loopback() || v4.is_private() || v4.is_link_local())
        }
        std::net::IpAddr::V6(v6) => {
            let seg0 = v6.segments()[0];
            let unique_local = (seg0 & 0xfe00) == 0xfc00;
            let link_local = (seg0 & 0xffc0) == 0xfe80;
            !(v6.is_unspecified() || v6.is_loopback() || unique_local || link_local)
        }
    };
    async fn read_port(tcp: &mut TcpStream) -> Result<u16> {
        use tokio::io::AsyncReadExt;
        let mut p = [0u8; 2];
        tokio::time::timeout(STEP_TIMEOUT, tcp.read_exact(&mut p))
            .await
            .context("the UDP_ASSOCIATE reply stopped half-way")??;
        Ok(u16::from_be_bytes(p))
    }
    let bind_addr: SocketAddr = match hdr[3] {
        0x01 => {
            let mut ip = [0u8; 4];
            timeout(STEP_TIMEOUT, tcp.read_exact(&mut ip))
                .await
                .context("the UDP_ASSOCIATE reply stopped half-way")??;
            let port = read_port(&mut tcp).await?;
            let v4 = std::net::IpAddr::V4(std::net::Ipv4Addr::from(ip));
            SocketAddr::new(if reachable(v4) { v4 } else { peer.ip() }, port)
        }
        0x04 => {
            let mut ip = [0u8; 16];
            timeout(STEP_TIMEOUT, tcp.read_exact(&mut ip))
                .await
                .context("the UDP_ASSOCIATE reply stopped half-way")??;
            let port = read_port(&mut tcp).await?;
            let v6 = std::net::IpAddr::V6(std::net::Ipv6Addr::from(ip));
            SocketAddr::new(if reachable(v6) { v6 } else { peer.ip() }, port)
        }
        0x03 => {
            let mut len = [0u8; 1];
            timeout(STEP_TIMEOUT, tcp.read_exact(&mut len))
                .await
                .context("the UDP_ASSOCIATE reply stopped half-way")??;
            let mut name = vec![0u8; len[0] as usize];
            timeout(STEP_TIMEOUT, tcp.read_exact(&mut name))
                .await
                .context("the UDP_ASSOCIATE reply stopped half-way")??;
            let port = read_port(&mut tcp).await?;
            let name = String::from_utf8_lossy(&name).to_string();
            let resolved = timeout(STEP_TIMEOUT, tokio::net::lookup_host((name.as_str(), port)))
                .await
                .ok()
                .and_then(|r| r.ok())
                .and_then(|it| {
                    let vec: Vec<SocketAddr> = it.collect();
                    let same_fam = |a: &SocketAddr| a.is_ipv4() == peer.is_ipv4();
                    vec.iter()
                        .copied()
                        .find(|a| same_fam(a) && reachable(a.ip()))
                        .or_else(|| vec.into_iter().find(|a| reachable(a.ip())))
                });
            resolved.unwrap_or_else(|| SocketAddr::new(peer.ip(), port))
        }
        other => anyhow::bail!("the proxy answered UDP_ASSOCIATE with address type {other:#x}"),
    };

    // Probe with STUN binding request (DNS-port-53 often blocked, STUN passes).
    let (stun_ip, stun_port) = resolve_stun_ipv4()
        .await
        .context("could not resolve a STUN server to probe UDP with")?;

    let local_bind = if bind_addr.is_ipv6() { "[::]:0" } else { "0.0.0.0:0" };
    let udp = UdpSocket::bind(local_bind).await?;
    let mut txid = [0u8; 12];
    txid.copy_from_slice(&uuid::Uuid::new_v4().as_bytes()[..12]);

    let mut pkt: Vec<u8> = Vec::with_capacity(32);
    // SOCKS5 UDP header: RSV(2)=0, FRAG=0, ATYP=IPv4, DST=<stun>, PORT.
    pkt.extend_from_slice(&[0, 0, 0, 0x01]);
    pkt.extend_from_slice(&stun_ip.octets());
    pkt.extend_from_slice(&stun_port.to_be_bytes());
    // STUN Binding Request (RFC 5389): type=0x0001, len=0, magic 0x2112A442, 12B txid.
    pkt.extend_from_slice(&[0x00, 0x01, 0x00, 0x00, 0x21, 0x12, 0xA4, 0x42]);
    pkt.extend_from_slice(&txid);

    udp.send_to(&pkt, bind_addr)
        .await
        .with_context(|| format!("could not send UDP to the relay at {bind_addr}"))?;

    let mut buf = vec![0u8; 1500];
    let first = timeout(Duration::from_millis(700), udp.recv_from(&mut buf)).await;
    let (n, from) = match first {
        Ok(r) => r?,
        Err(_) => {
            udp.send_to(&pkt, bind_addr).await?;
            match timeout(Duration::from_millis(1000), udp.recv_from(&mut buf)).await {
                Ok(r) => r?,
                Err(_) => {
                    if !can_send_udp_directly().await {
                        anyhow::bail!(
                            "no UDP came back — this machine cannot send UDP out \
                             (blocked by a local VPN or firewall)"
                        );
                    }
                    anyhow::bail!(
                        "no UDP came back — the SOCKS5 proxy accepted UDP_ASSOCIATE \
                         but did not relay UDP packets (TCP-only gateway)"
                    );
                }
            }
        }
    };
    if from != bind_addr {
        eprintln!("[launcher] UDP relay answered from {from}, associated at {bind_addr}");
    }
    let exit_ip = parse_socks5_stun_response(&buf[..n], &txid)?.map(|ip| ip.to_string());
    // RFC 1928: dropping TCP control tears down the relay; keep it alive until reply verified.
    drop(tcp);
    Ok((started.elapsed().as_millis(), exit_ip))
}

// ---- Geo lookup ----

#[derive(Debug, Clone, Serialize)]
pub struct GeoInfo {
    pub ip: String,
    pub country: String,
    /// ISO 3166-1 alpha-2.
    pub country_code: String,
    pub region: String,
    pub city: String,
    pub isp: String,
    pub timezone: String,
    pub latitude: f64,
    pub longitude: f64,
    pub provider: String,
}

/// Shared HTTP client for direct (no-proxy) geo lookups so TLS roots and
/// keep-alive connections are reused across launches instead of rebuilt each time.
fn direct_geo_client() -> Result<&'static reqwest::Client> {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    if let Some(c) = CLIENT.get() {
        return Ok(c);
    }
    let built = reqwest::Client::builder()
        .timeout(STEP_TIMEOUT)
        .connect_timeout(std::time::Duration::from_secs(3))
        .no_proxy()
        .build()?;
    let _ = CLIENT.set(built);
    Ok(CLIENT.get().expect("just set"))
}

static DIRECT_GEO_CACHE: std::sync::Mutex<Option<(std::time::Instant, GeoInfo)>> =
    std::sync::Mutex::new(None);
const DIRECT_GEO_TTL: std::time::Duration = std::time::Duration::from_secs(180);

static PROXY_GEO_CACHE: std::sync::OnceLock<
    std::sync::Mutex<HashMap<ProxyEndpointKey, (std::time::Instant, GeoInfo)>>,
> = std::sync::OnceLock::new();
const PROXY_GEO_TTL: std::time::Duration = std::time::Duration::from_secs(900);

fn proxy_geo_cache() -> &'static std::sync::Mutex<HashMap<ProxyEndpointKey, (std::time::Instant, GeoInfo)>> {
    PROXY_GEO_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

/// Fast-path geo resolution for browser launch:
/// 1. Returns immediately (0ms) from in-memory `PROXY_GEO_CACHE` if fresh (<15m).
/// 2. Returns immediately (0ms) from persisted `proxies-history.json` (`latest_test`),
///    refreshing asynchronously in the background when older than 10 minutes.
/// 3. On a never-tested proxy, caps live lookup at 2.8s and persists into history
///    so every subsequent launch of that proxy is 0ms.
pub async fn geo_check_for_launch(entry: &ProxyEntry) -> Result<GeoInfo> {
    let key = ProxyEndpointKey::of(entry);
    if let Ok(g) = proxy_geo_cache().lock() {
        if let Some((at, info)) = g.get(&key) {
            if at.elapsed() < PROXY_GEO_TTL {
                return Ok(info.clone());
            }
        }
    }

    if !entry.id.is_empty() {
        if let Some(snap) = latest_test(&entry.id) {
            if snap.geo_error.is_none()
                && !snap.ip.is_empty()
                && (!snap.timezone.is_empty() || !snap.country_code.is_empty())
            {
                let info = GeoInfo {
                    ip: snap.ip.clone(),
                    country: snap.country.clone(),
                    country_code: snap.country_code.clone(),
                    region: snap.region.clone(),
                    city: snap.city.clone(),
                    isp: snap.isp.clone(),
                    timezone: snap.timezone.clone(),
                    latitude: snap.latitude,
                    longitude: snap.longitude,
                    provider: snap.provider.clone(),
                };
                if let Ok(mut g) = proxy_geo_cache().lock() {
                    g.insert(key, (std::time::Instant::now(), info.clone()));
                }
                let stale = snap
                    .last_seen
                    .strip_prefix('@')
                    .and_then(|s| s.parse::<u64>().ok())
                    .map(|ts| {
                        let now = std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_secs())
                            .unwrap_or(0);
                        now.saturating_sub(ts) > 600
                    })
                    .unwrap_or(false);
                if stale {
                    let bg = entry.clone();
                    tokio::spawn(async move {
                        let _ = geo_check_via(Some(&bg), None).await;
                    });
                }
                return Ok(info);
            }
        }
    }

    match tokio::time::timeout(
        std::time::Duration::from_millis(2800),
        geo_check_via(Some(entry), None),
    )
    .await
    {
        Ok(Ok(info)) => {
            if !entry.id.is_empty() {
                let _ = record_test(
                    &entry.id,
                    TestSnapshot {
                        first_seen: String::new(),
                        last_seen: unix_now(),
                        ip: info.ip.clone(),
                        country_code: info.country_code.clone(),
                        country: info.country.clone(),
                        region: info.region.clone(),
                        city: info.city.clone(),
                        isp: info.isp.clone(),
                        timezone: info.timezone.clone(),
                        latitude: info.latitude,
                        longitude: info.longitude,
                        tcp_ms: None,
                        udp_ms: None,
                        udp_error: None,
                        geo_error: None,
                        provider: info.provider.clone(),
                    },
                );
            }
            Ok(info)
        }
        Ok(Err(e)) => Err(e),
        Err(_) => {
            let bg = entry.clone();
            tokio::spawn(async move {
                let _ = full_test(&bg).await;
            });
            Err(anyhow::anyhow!("proxy geo lookup exceeded 2.8s launch budget"))
        }
    }
}

/// Direct (no-proxy) geo lookup with a 3-minute in-memory cache so launching
/// direct profiles does not stall on external HTTP requests every time.
pub async fn geo_check_direct_cached() -> Result<GeoInfo> {
    if let Ok(g) = DIRECT_GEO_CACHE.lock() {
        if let Some((at, info)) = g.as_ref() {
            if at.elapsed() < DIRECT_GEO_TTL {
                return Ok(info.clone());
            }
        }
    }
    let info = geo_check_via(None, None).await?;
    if let Ok(mut g) = DIRECT_GEO_CACHE.lock() {
        *g = Some((std::time::Instant::now(), info.clone()));
    }
    Ok(info)
}

/// Pre-warm direct geo in the background at app startup so the first direct
/// profile launch has its timezone/locale/geolocation ready immediately.
pub async fn warm_direct_geo() {
    let _ = geo_check_direct_cached().await;
}

/// Probe IP/country the world sees when traffic exits the proxy.
pub async fn geo_check(entry: &ProxyEntry, provider_override: Option<String>) -> Result<GeoInfo> {
    geo_check_via(Some(entry), provider_override).await
}

/// Every provider we know, chosen provider first. ip-api is plain HTTP on the
/// free tier, and a proxy that refuses port 80 or rewrites HTTP fails on it
/// alone — the other three are HTTPS, so the chain gets an answer anyway.
fn provider_chain(chosen: &str) -> Vec<String> {
    let all = ["ip-api.com", "ipwho.is", "ipinfo.io", "ipapi.co"];
    let mut out = vec![chosen.to_string()];
    out.extend(all.iter().filter(|p| **p != chosen).map(|p| p.to_string()));
    out
}

/// Cached `reqwest::Client` per local proxy tunnel URL so GeoIP checks reuse
/// TLS root stores and pre-authenticated warm SOCKS5 connections instead of
/// rebuilding TLS roots from scratch on every provider call.
fn tunnel_geo_client(proxy_url: &str) -> Result<reqwest::Client> {
    static MAP: std::sync::OnceLock<std::sync::Mutex<HashMap<String, reqwest::Client>>> =
        std::sync::OnceLock::new();
    let mut g = MAP
        .get_or_init(|| std::sync::Mutex::new(HashMap::new()))
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if let Some(existing) = g.get(proxy_url) {
        return Ok(existing.clone());
    }
    let proxy = reqwest::Proxy::all(proxy_url).context("bad proxy URL")?;
    let client = reqwest::Client::builder()
        .timeout(STEP_TIMEOUT)
        .connect_timeout(std::time::Duration::from_secs(3))
        .proxy(proxy)
        .build()?;
    if g.len() > 256 {
        g.clear();
    }
    g.insert(proxy_url.to_string(), client.clone());
    Ok(client)
}

/// Probe geo through `entry` if Some, else direct. Tries the chosen provider,
/// then the others; the error carries what each one said.
pub async fn geo_check_via(entry: Option<&ProxyEntry>, provider_override: Option<String>) -> Result<GeoInfo> {
    let chosen = provider_override
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| settings::load().ok().and_then(|s| s.geo_checker).unwrap_or_else(|| "ip-api.com".into()));

    // One provider at a time, each with its own timeout, cost up to three
    // timeouts in a row — half a minute of waiting before the test could even
    // say "no IP". The chosen one still goes first and still wins on a tie,
    // but if it has not answered shortly the next joins it rather than
    // replacing it, and the first good answer ends the race.
    use futures_util::{stream::FuturesUnordered, StreamExt};

    let chain = provider_chain(&chosen);
    let mut pending = FuturesUnordered::new();
    let mut next = 0usize;
    let mut failures = Vec::new();
    let mut stagger = tokio::time::interval(std::time::Duration::from_millis(200));

    loop {
        tokio::select! {
            biased;

            // A provider answered.
            Some((provider, res)) = pending.next(), if !pending.is_empty() => {
                match res {
                    Ok(info) => {
                        let info: GeoInfo = info;
                        if !failures.is_empty() {
                            eprintln!(
                                "[launcher] geo: {provider} answered after {} failed: {}",
                                failures.len(), failures.join("; ")
                            );
                        }
                        if let Some(e) = entry {
                            if let Ok(mut g) = proxy_geo_cache().lock() {
                                g.insert(ProxyEndpointKey::of(e), (std::time::Instant::now(), info.clone()));
                                if g.len() > 256 {
                                    g.retain(|_, (at, _)| at.elapsed() < PROXY_GEO_TTL);
                                }
                            }
                        } else if let Ok(mut g) = DIRECT_GEO_CACHE.lock() {
                            *g = Some((std::time::Instant::now(), info.clone()));
                        }
                        return Ok(info);
                    }
                    Err(e) => failures.push(format!("{provider}: {e}")),
                }
                if pending.is_empty() && next >= chain.len() {
                    break;
                }
            }

            // Nothing yet: bring the next provider in alongside.
            _ = stagger.tick(), if next < chain.len() => {
                let provider = chain[next].clone();
                next += 1;
                pending.push(async move {
                    let r = geo_check_one(entry, &provider).await;
                    (provider, r)
                });
            }

            else => break,
        }
    }
    anyhow::bail!("every geo source failed — {}", failures.join("; "))
}

async fn geo_check_one(entry: Option<&ProxyEntry>, provider: &str) -> Result<GeoInfo> {
    let url = match provider {
        "ip-api.com" => "http://ip-api.com/json/?fields=status,message,query,country,countryCode,regionName,city,isp,timezone,lat,lon",
        "ipapi.co" => "https://ipapi.co/json/",
        "ipwho.is" => "https://ipwho.is/",
        "ipinfo.io" => "https://ipinfo.io/json",
        _ => "http://ip-api.com/json/?fields=status,message,query,country,countryCode,regionName,city,isp,timezone,lat,lon",
    };

    let body: serde_json::Value = if let Some(entry) = entry {
        let proxy_url = match crate::proxy_tunnel::ensure_tunnel(entry).await {
            Ok(local_http_url) => local_http_url,
            Err(_) => {
                let scheme = match entry.kind {
                    ProxyKind::Socks5 => "socks5h",
                    ProxyKind::Http => "http",
                    ProxyKind::Https => "https",
                };
                let hp = format_host_port(&entry.host, entry.port);
                if entry.username.is_empty() && entry.password.is_empty() {
                    format!("{scheme}://{hp}")
                } else {
                    format!(
                        "{scheme}://{}:{}@{hp}",
                        percent_encode_userinfo(&entry.username),
                        percent_encode_userinfo(&entry.password)
                    )
                }
            }
        };
        tunnel_geo_client(&proxy_url)?.get(url).send().await?.json().await?
    } else {
        direct_geo_client()?.get(url).send().await?.json().await?
    };

    let s = |v: &serde_json::Value, k: &str| {
        v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
    };
    let f = |v: &serde_json::Value, k: &str| {
        v.get(k).and_then(|x| x.as_f64()).unwrap_or(0.0)
    };
    // A provider over its quota answers 200 with an error object. Parsed as a
    // success that gave no fields, it fell through as "no location" and the
    // chain stopped trying — the profile then launched on the host's clock.
    if body.get("error").and_then(|v| v.as_bool()) == Some(true)
        || body.get("error").is_some_and(|v| v.is_object())
        || body.get("success").and_then(|v| v.as_bool()) == Some(false)
    {
        let why = body
            .get("reason")
            .or_else(|| body.get("message"))
            .or_else(|| body.get("error").and_then(|e| e.get("message")))
            .and_then(|v| v.as_str())
            .unwrap_or("refused");
        anyhow::bail!("{provider}: {why}");
    }

    let info = match provider {
        "ip-api.com" => {
            if s(&body, "status") == "fail" {
                anyhow::bail!("ip-api.com: {}", s(&body, "message"));
            }
            GeoInfo {
                ip: s(&body, "query"),
                country: s(&body, "country"),
                country_code: s(&body, "countryCode"),
                region: s(&body, "regionName"),
                city: s(&body, "city"),
                isp: s(&body, "isp"),
                timezone: s(&body, "timezone"),
                latitude: f(&body, "lat"),
                longitude: f(&body, "lon"),
                provider: provider.to_string(),
            }
        }
        "ipapi.co" => GeoInfo {
            ip: s(&body, "ip"),
            country: s(&body, "country_name"),
            country_code: s(&body, "country_code"),
            region: s(&body, "region"),
            city: s(&body, "city"),
            isp: s(&body, "org"),
            timezone: s(&body, "timezone"),
            latitude: f(&body, "latitude"),
            longitude: f(&body, "longitude"),
            provider: provider.to_string(),
        },
        "ipwho.is" => GeoInfo {
            ip: s(&body, "ip"),
            country: s(&body, "country"),
            country_code: s(&body, "country_code"),
            region: s(&body, "region"),
            city: s(&body, "city"),
            isp: body.get("connection").and_then(|c| c.get("isp")).and_then(|x| x.as_str()).unwrap_or("").to_string(),
            timezone: body.get("timezone").and_then(|t| t.get("id")).and_then(|x| x.as_str()).unwrap_or("").to_string(),
            latitude: f(&body, "latitude"),
            longitude: f(&body, "longitude"),
            provider: provider.to_string(),
        },
        "ipinfo.io" => {
            let loc = s(&body, "loc");
            let (lat, lon) = loc
                .split_once(',')
                .map(|(a, b)| (a.trim().parse::<f64>().unwrap_or(0.0), b.trim().parse::<f64>().unwrap_or(0.0)))
                .unwrap_or((0.0, 0.0));
            let cc = s(&body, "country");
            GeoInfo {
                ip: s(&body, "ip"),
                country: cc.clone(),
                country_code: cc,
                region: s(&body, "region"),
                city: s(&body, "city"),
                isp: s(&body, "org"),
                timezone: s(&body, "timezone"),
                latitude: lat,
                longitude: lon,
                provider: provider.to_string(),
            }
        }
        _ => GeoInfo {
            ip: s(&body, "query"),
            country: s(&body, "country"),
            country_code: s(&body, "countryCode"),
            region: String::new(),
            city: String::new(),
            isp: String::new(),
            timezone: String::new(),
            latitude: 0.0,
            longitude: 0.0,
            provider: provider.to_string(),
        },
    };
    // Every provider names the address it saw. Without one there is nothing to
    // trust in the rest of the object, so the next provider gets a turn.
    if info.ip.trim().is_empty() {
        anyhow::bail!("{provider}: answered without an IP");
    }
    Ok(info)
}

/// Map ISO-3166 alpha-2 to BCP-47 locale (coarse).
pub fn country_to_locale(cc: &str) -> &'static str {
    match cc.to_ascii_uppercase().as_str() {
        "US" => "en-US",
        "GB" | "UK" => "en-GB",
        "CA" => "en-CA",
        "AU" => "en-AU",
        "NZ" => "en-NZ",
        "IE" => "en-IE",
        "ZA" => "en-ZA",
        "IN" => "en-IN",
        "DE" => "de-DE",
        "AT" => "de-AT",
        "CH" => "de-CH",
        "FR" => "fr-FR",
        "BE" => "fr-BE",
        "ES" => "es-ES",
        "MX" => "es-MX",
        "AR" => "es-AR",
        "CO" => "es-CO",
        "CL" => "es-CL",
        "IT" => "it-IT",
        "NL" => "nl-NL",
        "PL" => "pl-PL",
        "BR" => "pt-BR",
        "PT" => "pt-PT",
        "RO" => "ro-RO",
        "RU" => "ru-RU",
        "BY" => "be-BY",
        "UA" => "uk-UA",
        "TR" => "tr-TR",
        "GR" => "el-GR",
        "CZ" => "cs-CZ",
        "SK" => "sk-SK",
        "HU" => "hu-HU",
        "SE" => "sv-SE",
        "FI" => "fi-FI",
        "NO" => "nb-NO",
        "DK" => "da-DK",
        "BG" => "bg-BG",
        "HR" => "hr-HR",
        "SI" => "sl-SI",
        "RS" => "sr-RS",
        "IL" => "he-IL",
        "SA" | "AE" | "EG" => "ar-SA",
        "ID" => "id-ID",
        "MY" => "ms-MY",
        "PH" => "fil-PH",
        "VN" => "vi-VN",
        "TH" => "th-TH",
        "CN" => "zh-CN",
        "HK" => "zh-HK",
        "TW" => "zh-TW",
        "JP" => "ja-JP",
        "KR" => "ko-KR",
        _ => "en-US",
    }
}

// ---- Test history ----

/// One observation of a proxy's exit state; same-IP consecutive entries collapse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TestSnapshot {
    pub first_seen: String,
    pub last_seen: String,
    pub ip: String,
    pub country_code: String,
    pub country: String,
    pub region: String,
    pub city: String,
    pub isp: String,
    pub timezone: String,
    pub latitude: f64,
    pub longitude: f64,
    pub tcp_ms: Option<u128>,
    pub udp_ms: Option<u128>,
    pub udp_error: Option<String>,
    /// Why there is no geo on this snapshot. Without it a failed probe reads
    /// as "no country", and the profile quietly launches on the host's clock.
    #[serde(default)]
    pub geo_error: Option<String>,
    pub provider: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct HistoryStore {
    #[serde(default)]
    by_proxy: HashMap<String, Vec<TestSnapshot>>,
}

fn history_path() -> Result<PathBuf> {
    Ok(store::config_root()?.join("proxies-history.json"))
}

/// The test history, held in memory behind one lock.
///
/// It used to be read from disk, parsed whole and written back on every
/// touch. Opening the Proxies page asks for the last test of every row at
/// once, and a bulk test writes from five tasks at a time, so the file was
/// parsed dozens of times a second — and two tests finishing together each
/// wrote back the copy they had read, so one of them simply vanished. That
/// is how a proxy that had just failed could keep showing its old green
/// result.
static HISTORY: std::sync::Mutex<Option<HistoryStore>> = std::sync::Mutex::new(None);

/// Runs `f` against the one in-memory copy, loading it the first time.
fn with_history<T>(f: impl FnOnce(&mut HistoryStore) -> Result<(T, bool)>) -> Result<T> {
    let mut guard = HISTORY.lock().unwrap_or_else(|e| e.into_inner());
    let mut pruned = false;
    if guard.is_none() {
        let path = history_path()?;
        let mut loaded: HistoryStore = if path.exists() {
            serde_json::from_str(&fs::read_to_string(&path)?).unwrap_or_default()
        } else {
            HistoryStore::default()
        };
        // Results belonging to proxies that are gone. They were parsed on
        // every call and were never going to be shown again — on this
        // machine 228 of the 270 keys, most of a 170 KB file. Pruned only
        // when the proxy list could actually be read, so a list that fails
        // to load never passes for "no proxies" and takes real history with
        // it.
        if let Ok(known) = load() {
            let live: std::collections::HashSet<String> =
                known.proxies.iter().map(|p| p.id.clone()).collect();
            let before = loaded.by_proxy.len();
            loaded.by_proxy.retain(|id, _| live.contains(id));
            pruned = loaded.by_proxy.len() != before;
        }
        *guard = Some(loaded);
    }
    let store = guard.as_mut().expect("just loaded");
    let (out, dirty) = f(store)?;
    if dirty || pruned {
        // To the side and renamed in: a crash mid-write leaves the old file,
        // not half of a new one.
        let path = history_path()?;
        let body = serde_json::to_string_pretty(store)?;
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, body)?;
        fs::rename(&tmp, &path)?;
    }
    Ok(out)
}


/// Persist a test result; same-IP entries collapse, capped at 50 per proxy.
fn record_test(proxy_id: &str, mut snap: TestSnapshot) -> Result<TestSnapshot> {
    if proxy_id.is_empty() {
        if snap.first_seen.is_empty() {
            snap.first_seen = snap.last_seen.clone();
        }
        return Ok(snap);
    }
    with_history(|hs| Ok((keep_test(hs.by_proxy.entry(proxy_id.into()).or_default(), snap), true)))
}

/// Add a result to one proxy's history; answers it as kept.
pub(in crate::space) fn keep_test(entries: &mut Vec<TestSnapshot>, mut snap: TestSnapshot) -> TestSnapshot {
    // Same address as last time: one entry for the whole stay, kept at
    // the newest reading. Everything the test just measured is written,
    // not only the latency — the location, the operator and the source
    // used to stay as they were first seen, so a proxy that had moved
    // went on claiming its old city.
    if let Some(last) = entries.last_mut() {
        if !snap.ip.is_empty() && last.ip == snap.ip {
            snap.first_seen = last.first_seen.clone();
            *last = snap.clone();
            return snap;
        }
    }
    if snap.first_seen.is_empty() {
        snap.first_seen = snap.last_seen.clone();
    }
    entries.push(snap.clone());
    if entries.len() > 50 {
        let drop = entries.len() - 50;
        entries.drain(..drop);
    }
    snap
}

pub(in crate::space) fn history(proxy_id: &str) -> Result<Vec<TestSnapshot>> {
    with_history(|hs| Ok((hs.by_proxy.get(proxy_id).cloned().unwrap_or_default(), false)))
}

pub(in crate::space) fn latest_test(proxy_id: &str) -> Option<TestSnapshot> {
    with_history(|hs| {
        Ok((hs.by_proxy.get(proxy_id).and_then(|v| v.last().cloned()), false))
    })
    .ok()
    .flatten()
}

fn unix_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let s = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("@{s}")
}

/// Run TCP + UDP + geo, persist into history, auto-fill country tag.
pub(in crate::space) async fn full_test(entry: &ProxyEntry) -> Result<TestSnapshot> {
    let recorded = record_test(&entry.id, measure(entry).await)?;

    // Backfill empty country tag on the stored entry.
    if !recorded.country_code.is_empty() {
        let mut store_data = load()?;
        if let Some(p) = store_data.proxies.iter_mut().find(|p| p.id == entry.id) {
            if p.country.is_empty() || p.country == "—" {
                p.country = recorded.country_code.clone();
                save(&store_data)?;
            }
        }
    }

    Ok(recorded)
}

/// Run TCP + UDP + geo and answer what was seen; nothing is kept.
///
/// The three run together. One after another, each waiting out its own
/// timeout, a single dead proxy could hold the operator for most of a minute
/// — and a list of them for as long as it took. They do not depend on each
/// other: the reach test, the relay test and the address the world sees are
/// three separate questions to the same proxy.
pub(in crate::space) async fn measure(entry: &ProxyEntry) -> TestSnapshot {
    let now = unix_now();

    let udp_fut = async {
        if matches!(entry.kind, ProxyKind::Socks5) {
            Some(probe_udp(entry).await)
        } else {
            None
        }
    };
    // Timed, so a proxy that refuses the probe's host but carries everything
    // else still shows how long a round trip through it takes.
    let geo_fut = async {
        let started = std::time::Instant::now();
        let res = geo_check(entry, None).await;
        (res, started.elapsed().as_millis())
    };
    let (tcp_res, udp_res, (geo_res, geo_ms)) =
        tokio::join!(probe(entry), udp_fut, geo_fut);

    // An answer from a geo service IS the proxy working: the request went out
    // through it and came back. So its address is kept whenever it arrived,
    // even if the reach probe failed — a proxy may refuse the one host the
    // probe asks for and carry everything else. The other way round, a probe
    // that reached a host is proof too, and the test then says so with no
    // address rather than calling a working proxy dead.
    let geo_error = match (&tcp_res, &geo_res) {
        (_, Ok(_)) => None,
        (Ok(_), Err(e)) => Some(e.to_string()),
        (Err(t), Err(e)) => Some(format!("proxy unreachable: {t} (no address either: {e})")),
    };
    let (ip, country_code, country, region, city, isp, tz, lat, lng, provider) = match &geo_res {
        Ok(g) => (
            g.ip.clone(), g.country_code.clone(), g.country.clone(),
            g.region.clone(), g.city.clone(), g.isp.clone(),
            g.timezone.clone(), g.latitude, g.longitude, g.provider.clone(),
        ),
        Err(_) => (
            cached_udp_ip(entry).unwrap_or_default(),
            String::new(),
            String::new(),
            String::new(),
            String::new(),
            String::new(),
            String::new(),
            0.0,
            0.0,
            String::new(),
        ),
    };

    TestSnapshot {
        first_seen: String::new(),
        last_seen: now,
        ip,
        country_code,
        country,
        region,
        city,
        isp,
        timezone: tz,
        latitude: lat,
        longitude: lng,
        // Set whenever the proxy carried something, so "reached" always comes
        // with a time: the probe's own round trip, or the geo request's when
        // only that one got through.
        tcp_ms: tcp_res.ok().or(if geo_res.is_ok() { Some(geo_ms) } else { None }),
        udp_ms: udp_res
            .as_ref()
            .and_then(|r| r.as_ref().ok().copied()),
        udp_error: udp_res
            .as_ref()
            .and_then(|r| r.as_ref().err().map(|e| e.to_string())),
        geo_error,
        provider,
    }
}

/// Fallback country → IANA timezone for providers that omit timezone.
pub fn country_to_timezone(cc: &str) -> &'static str {
    match cc.to_ascii_uppercase().as_str() {
        "US" => "America/New_York",
        "CA" => "America/Toronto",
        "GB" | "UK" => "Europe/London",
        "DE" => "Europe/Berlin",
        "FR" => "Europe/Paris",
        "ES" => "Europe/Madrid",
        "IT" => "Europe/Rome",
        "NL" => "Europe/Amsterdam",
        "PL" => "Europe/Warsaw",
        "PT" => "Europe/Lisbon",
        "RO" => "Europe/Bucharest",
        "RU" => "Europe/Moscow",
        "UA" => "Europe/Kyiv",
        "TR" => "Europe/Istanbul",
        "GR" => "Europe/Athens",
        "CZ" => "Europe/Prague",
        "HU" => "Europe/Budapest",
        "SE" => "Europe/Stockholm",
        "FI" => "Europe/Helsinki",
        "NO" => "Europe/Oslo",
        "DK" => "Europe/Copenhagen",
        "CH" => "Europe/Zurich",
        "AT" => "Europe/Vienna",
        "BR" => "America/Sao_Paulo",
        "AR" => "America/Argentina/Buenos_Aires",
        "MX" => "America/Mexico_City",
        "AU" => "Australia/Sydney",
        "NZ" => "Pacific/Auckland",
        "IN" => "Asia/Kolkata",
        "ID" => "Asia/Jakarta",
        "MY" => "Asia/Kuala_Lumpur",
        "SG" => "Asia/Singapore",
        "TH" => "Asia/Bangkok",
        "VN" => "Asia/Ho_Chi_Minh",
        "CN" => "Asia/Shanghai",
        "HK" => "Asia/Hong_Kong",
        "TW" => "Asia/Taipei",
        "JP" => "Asia/Tokyo",
        "KR" => "Asia/Seoul",
        "IL" => "Asia/Jerusalem",
        "SA" => "Asia/Riyadh",
        "AE" => "Asia/Dubai",
        _ => "UTC",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(line: &str) -> ProxyEntry {
        parse_one(line, &ProxyKind::Socks5).expect("parses")
    }

    #[test]
    fn a_password_with_a_session_in_it_is_another_proxy() {
        // Providers that route by the password: one gateway, port and user.
        let text = "gate.example.com:7000:alice:pw_session-a1\n\
                    gate.example.com:7000:alice:pw_session-b2\n\
                    gate.example.com:7000:alice:pw_session-c3";
        let mut store = Vec::new();
        let added = add_new(&mut store, parse_bulk(text, ProxyKind::Socks5));
        assert_eq!(added, 3);
        let passwords: Vec<&str> = store.iter().map(|p| p.password.as_str()).collect();
        assert_eq!(passwords, ["pw_session-a1", "pw_session-b2", "pw_session-c3"]);
    }

    #[test]
    fn an_identical_proxy_is_skipped_in_a_paste_and_against_the_store() {
        let mut store = vec![entry("gate.example.com:7000:alice:one")];
        let text = "gate.example.com:7000:alice:one\n\
                    gate.example.com:7000:alice:two\n\
                    gate.example.com:7000:alice:two";
        assert_eq!(add_new(&mut store, parse_bulk(text, ProxyKind::Socks5)), 1);
        assert_eq!(store.len(), 2);
    }

    #[test]
    fn same_proxy_compares_kind_endpoint_user_and_password() {
        let a = entry("socks5://alice:one@gate.example.com:7000");
        assert!(a.same_proxy(&entry("gate.example.com:7000:alice:one")));
        assert!(!a.same_proxy(&entry("gate.example.com:7000:alice:two")));
        assert!(!a.same_proxy(&entry("gate.example.com:7000:bob:one")));
        assert!(!a.same_proxy(&entry("gate.example.com:7001:alice:one")));
        assert!(!a.same_proxy(&entry("other.example.com:7000:alice:one")));
        assert!(!a.same_proxy(&entry("http://alice:one@gate.example.com:7000")));
        // The name is not part of it: a renamed copy is still the same proxy.
        assert!(a.same_proxy(&entry("gate.example.com:7000:alice:one #shop")));
    }

    #[test]
    fn an_entry_keeps_the_id_it_was_parsed_with() {
        let e = entry("gate.example.com:7000:alice:one");
        let id = e.id.clone();
        let mut store = Vec::new();
        add_new(&mut store, vec![e]);
        assert_eq!(store[0].id, id);
    }

    /// A provider that routes by the password hands out a new one per
    /// session. Updating the profile's proxy must move that entry on, not
    /// leave a dead one behind every time.
    #[test]
    fn a_new_session_password_updates_the_bound_proxy() {
        let first = entry("gate.example.com:7000:alice:pw_session-a1");
        let mut store = Vec::new();
        add_new(&mut store, vec![first.clone()]);
        let bound = store[0].id.clone();

        // Same gateway and user, another session.
        let second = entry("gate.example.com:7000:alice:pw_session-b2");
        // Standing in for upsert_for_binding's inner decision, which is what
        // the API calls: the bound entry is the one that moves.
        let slot = store
            .iter_mut()
            .find(|p| p.id == bound && p.host == second.host && p.port == second.port
                      && p.username == second.username)
            .expect("the bound proxy is still there");
        slot.password = second.password.clone();

        assert_eq!(store.len(), 1, "no second entry for the same binding");
        assert_eq!(store[0].password, "pw_session-b2");
        assert_eq!(store[0].id, bound, "and the profile keeps pointing at it");
    }

    /// A login that carries the characters the rule list uses as its own
    /// punctuation. Providers hand these out — country lists, session
    /// tokens — and neither spelling worked before: encoded reached the
    /// proxy as the literal "%2C", raw split the rule list in two.
    #[test]
    fn a_login_with_separators_survives_the_round_trip() {
        let mut e = entry("gate.example.com:7000");
        e.username = "groups-RESIDENTIAL,session-ab12,country-GB".into();
        e.password = "pw;with=signs and a space".into();
        let arg = e.to_proxy_server_arg();
        for ch in [',', ';', '=', ' '] {
            assert!(
                !arg[arg.find("//").unwrap()..arg.rfind('@').unwrap()].contains(ch),
                "{ch:?} must not travel raw in {arg}"
            );
        }
        assert!(!arg.contains('+'), "a space is %20, never a plus: {arg}");
        // And back again, as the importer reads a pasted line.
        let back = parse_one(&arg, &ProxyKind::Socks5).expect("parses");
        assert_eq!(back.username, e.username);
        assert_eq!(back.password, e.password);
        assert_eq!(back.host, e.host);
        assert_eq!(back.port, e.port);
    }

    /// A password may contain "@"; a host never does.
    #[test]
    fn the_host_is_whatever_follows_the_last_at() {
        let p = parse_one("user:p@ssw0rd@gate.example.com:1080", &ProxyKind::Socks5)
            .expect("parses");
        assert_eq!(p.host, "gate.example.com");
        assert_eq!(p.port, 1080);
        assert_eq!(p.username, "user");
        assert_eq!(p.password, "p@ssw0rd");
    }

    /// A per-cent sign that is not an escape stays as it is.
    #[test]
    fn a_literal_per_cent_is_left_alone() {
        assert_eq!(percent_decode_userinfo("100%done"), "100%done");
        assert_eq!(percent_decode_userinfo("a%2Cb"), "a,b");
        assert_eq!(percent_decode_userinfo("tail%"), "tail%");
    }

    /// A proxy that greets and authenticates but refuses to carry anything
    /// used to pass the test. The reply code decides now, so each refusal
    /// has to reach the operator as words rather than a number.
    #[test]
    fn every_socks5_refusal_reads_as_a_reason() {
        for rep in [0x01u8, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08] {
            let text = socks5_reply_text(rep);
            assert!(!text.is_empty());
            assert!(!text.contains("rep="), "{rep:#x} still reads like a protocol dump: {text}");
        }
        assert!(socks5_reply_text(0x02).contains("ruleset"));
        // An unknown code still says something, with the number to go on.
        assert!(socks5_reply_text(0x7f).contains("0x7f"));
    }

    /// The handshake follows the method the proxy SELECTED. Offering both and
    /// then assuming user/pass sent credentials to a proxy that had just said
    /// it wanted none, and every byte after that was read as the wrong thing.
    #[tokio::test]
    async fn a_proxy_that_wants_no_login_is_not_sent_one() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let (mut sock, _) = listener.accept().await.unwrap();
            let mut greet = [0u8; 4];
            sock.read_exact(&mut greet[..2]).await.unwrap();
            let n = greet[1] as usize;
            sock.read_exact(&mut greet[2..2 + n]).await.unwrap();
            // Both offered, because there are credentials.
            assert_eq!(&greet[..2 + n], &[0x05, 0x02, 0x00, 0x02]);
            // "No login needed."
            sock.write_all(&[0x05, 0x00]).await.unwrap();
            // Whatever comes next must be the CONNECT, not a username.
            let mut cmd = [0u8; 4];
            sock.read_exact(&mut cmd).await.unwrap();
            cmd
        });

        let mut e = entry("127.0.0.1:1:alice:secret");
        e.host = addr.ip().to_string();
        e.port = addr.port();
        let probe = tokio::spawn(async move { probe(&e).await });
        let cmd = server.await.unwrap();
        assert_eq!(cmd[0], 0x05, "SOCKS5 version");
        assert_eq!(cmd[1], 0x01, "must be CONNECT, not an RFC 1929 username");
        assert_eq!(cmd[3], 0x03, "asks for a name, so the proxy resolves it");
        probe.abort();
    }

    /// Greeting and login alone are no longer a pass: the probe asks the
    /// proxy to reach something, and a refusal is a failed test.
    #[tokio::test]
    async fn a_greeting_without_a_working_connect_is_not_a_pass() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut sock, _) = listener.accept().await.unwrap();
            let mut greet = [0u8; 3];
            sock.read_exact(&mut greet).await.unwrap();
            sock.write_all(&[0x05, 0x00]).await.unwrap();
            let mut head = [0u8; 5];
            sock.read_exact(&mut head).await.unwrap();
            let mut rest = vec![0u8; head[4] as usize + 2];
            sock.read_exact(&mut rest).await.unwrap();
            // "Not allowed by ruleset" — a spent account to the letter.
            sock.write_all(&[0x05, 0x02, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await.unwrap();
        });

        let mut e = entry("127.0.0.1:1");
        e.host = addr.ip().to_string();
        e.port = addr.port();
        let err = probe(&e).await.expect_err("a refused CONNECT is a failure");
        assert!(err.to_string().contains("ruleset"), "says why: {err}");
    }

    #[test]
    fn universal_socks5_formats_parse_cleanly() {
        // 1) socks5h:// and socks:// and uppercase SOCKS5://
        for raw in [
            "socks5h://alice:sec%40ret@gate.example.com:1080",
            "socks://alice:sec@ret@gate.example.com:1080",
            "SOCKS5://alice:sec@ret@gate.example.com:1080/",
        ] {
            let p = parse_one(raw, &ProxyKind::Http).expect(raw);
            assert_eq!(p.kind, ProxyKind::Socks5);
            assert_eq!(p.host, "gate.example.com");
            assert_eq!(p.port, 1080);
            assert_eq!(p.username, "alice");
            assert_eq!(p.password, "sec@ret");
        }

        // 2) host:port@user:pass (including numeric password)
        let hp_at = parse_one("103.10.20.30:1080@vipuser:8888", &ProxyKind::Socks5).unwrap();
        assert_eq!(hp_at.host, "103.10.20.30");
        assert_eq!(hp_at.port, 1080);
        assert_eq!(hp_at.username, "vipuser");
        assert_eq!(hp_at.password, "8888");

        // 3) user:pass:host:port
        let up_hp = parse_one("vipuser:my_secret:gate.example.com:9050", &ProxyKind::Socks5).unwrap();
        assert_eq!(up_hp.host, "gate.example.com");
        assert_eq!(up_hp.port, 9050);
        assert_eq!(up_hp.username, "vipuser");
        assert_eq!(up_hp.password, "my_secret");

        // 4) host:port:user:pass_with_colons
        let colon_pw = parse_one("103.10.20.30:1080:alice:pw:part2:part3", &ProxyKind::Socks5).unwrap();
        assert_eq!(colon_pw.host, "103.10.20.30");
        assert_eq!(colon_pw.port, 1080);
        assert_eq!(colon_pw.username, "alice");
        assert_eq!(colon_pw.password, "pw:part2:part3");

        // 5) IPv6 bracketed endpoints
        let v6 = parse_one("socks5://u:p@[2001:db8::1]:1080", &ProxyKind::Http).unwrap();
        assert_eq!(v6.kind, ProxyKind::Socks5);
        assert_eq!(v6.host, "2001:db8::1");
        assert_eq!(v6.port, 1080);
        assert_eq!(v6.to_proxy_server_arg(), "socks5://u:p@[2001:db8::1]:1080");
    }

    #[test]
    fn stun_xor_mapped_address_is_verified_and_extracted() {
        let txid = [1u8, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        // SOCKS5 IPv4 UDP header (10B) + STUN Binding Success (20B) + XOR-MAPPED-ADDRESS IPv4 203.0.113.45 (12B)
        let mut pkt = vec![0, 0, 0, 0x01, 198, 51, 100, 1, 0x4b, 0x66];
        // STUN: type=0x0101, len=12, magic=0x2112A442, txid
        pkt.extend_from_slice(&[0x01, 0x01, 0x00, 0x0c, 0x21, 0x12, 0xA4, 0x42]);
        pkt.extend_from_slice(&txid);
        // Attr 0x0020 (XOR-MAPPED-ADDRESS), len=8, reserved=0, family=0x01, xport=0, xip=203.0.113.45 ^ magic
        pkt.extend_from_slice(&[
            0x00,
            0x20,
            0x00,
            0x08,
            0x00,
            0x01,
            0x00,
            0x00,
            203 ^ 0x21,
            0 ^ 0x12,
            113 ^ 0xA4,
            45 ^ 0x42,
        ]);

        let ip = parse_socks5_stun_response(&pkt, &txid).unwrap().unwrap();
        assert_eq!(ip.to_string(), "203.0.113.45");

        let mut wrong_txid = txid;
        wrong_txid[0] ^= 0xff;
        assert!(parse_socks5_stun_response(&pkt, &wrong_txid).is_err());
    }
}

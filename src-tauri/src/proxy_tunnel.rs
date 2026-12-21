//! High-performance local loopback Smart Proxy Bridge (`127.0.0.1:<port>`) supporting BOTH:
//! - `http://127.0.0.1:<port>` (HTTP CONNECT + origin-form HTTP forwarder)
//! - `socks5://127.0.0.1:<port>` (Native RFC 1928 SOCKS5 `CONNECT` + `UDP_ASSOCIATE` relay)
//!
//! Key capabilities:
//! 1. Preemptive `Proxy-Authorization: Basic ...` injection (eliminating 407 double-RTTs on HTTP/HTTPS proxies)
//! 2. Pre-authenticated warm socket pooling for SOCKS5/HTTP/HTTPS upstreams (cutting 1–3 international RTTs)
//!    with residential-safe 4s warm TTL + 2.5s fast warm failover for SOCKS5 gateways
//! 3. Full local SOCKS5 `UDP_ASSOCIATE` bridge that translates upstream `ATYP=0x03` (Domain) and `ATYP=0x04` (IPv6)
//!    `BND.ADDR` replies into local `127.0.0.1:<port>` IPv4 for Chromium's `Socks5UdpAssociator`, while keeping
//!    non-UDP SOCKS5 proxies on `http://127.0.0.1:<port>` to eliminate `UDP_ASSOCIATE` reconnect storms
//! 4. Happy-Eyeballs staggered upstream TCP racing (250ms), cached DNS (IPv4-first), `TCP_NODELAY`,
//!    proxy-signal header stripping (`Proxy-Connection`, `Via`, `Forwarded`, `X-Forwarded-*`), and 64 KiB streaming.

use crate::space::proxy::{ProxyEntry, ProxyKind};
use anyhow::{Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use futures_util::{stream::FuturesUnordered, StreamExt};
use std::collections::{HashMap, VecDeque};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::time::timeout;

const WARM_POOL_TARGET: usize = 3;
const HTTP_WARM_SOCKET_TTL: Duration = Duration::from_secs(12);
/// Residential SOCKS5 gateways (922, PIA, BrightData, IPRoyal, etc.) often drop
/// authenticated pre-CONNECT sockets silently after ~5s. Keeping SOCKS5 warm TTL
/// at 4s + fast warm failover avoids 6-second stale-socket stalls.
const SOCKS5_WARM_SOCKET_TTL: Duration = Duration::from_secs(4);
const WARM_CONNECT_TIMEOUT: Duration = Duration::from_millis(2500);
const DNS_CACHE_TTL: Duration = Duration::from_secs(120);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(6);
const HEADER_TIMEOUT: Duration = Duration::from_secs(15);
const HAPPY_EYEBALLS_DELAY: Duration = Duration::from_millis(250);
const COPY_BUF_SIZE: usize = 65_536;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct TunnelKey {
    kind: ProxyKind,
    host: String,
    port: u16,
    username: String,
    password: String,
}

impl TunnelKey {
    fn of(e: &ProxyEntry) -> Self {
        Self {
            kind: e.kind.clone(),
            host: e.host.trim().to_string(),
            port: e.port,
            username: e.username.clone(),
            password: e.password.clone(),
        }
    }
}

enum UpstreamConn {
    Tcp(TcpStream),
    Tls(Box<tokio_rustls::client::TlsStream<TcpStream>>),
    /// Connected TCP stream that has already completed SOCKS5 greeting + RFC 1929 auth.
    Socks5(TcpStream),
}

struct Tunnel {
    entry: ProxyEntry,
    http_url: String,
    socks5_url: String,
    basic_auth_line: Option<String>,
    dns_cache: Mutex<Option<(Instant, Vec<SocketAddr>)>>,
    warm_pool: Mutex<VecDeque<(Instant, UpstreamConn)>>,
    warming: AtomicUsize,
    closed: AtomicBool,
}

#[derive(Debug)]
enum Socks5ConnectErr {
    Reply(u8),
    Io(anyhow::Error),
}

impl Socks5ConnectErr {
    fn into_anyhow(self) -> anyhow::Error {
        match self {
            Self::Reply(rep) => anyhow::anyhow!("SOCKS5 CONNECT refused ({rep:#x})"),
            Self::Io(e) => e,
        }
    }

    fn reply_code(&self) -> u8 {
        match self {
            Self::Reply(rep) if *rep != 0 => *rep,
            _ => 0x01,
        }
    }
}

fn tunnels() -> &'static Mutex<HashMap<TunnelKey, Arc<Tunnel>>> {
    static MAP: OnceLock<Mutex<HashMap<TunnelKey, Arc<Tunnel>>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

fn rustls_client_config() -> Arc<rustls::ClientConfig> {
    static CFG: OnceLock<Arc<rustls::ClientConfig>> = OnceLock::new();
    CFG.get_or_init(|| {
        let roots = rustls::RootCertStore {
            roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
        };
        let mut cfg = rustls::ClientConfig::builder_with_provider(Arc::new(
            rustls::crypto::ring::default_provider(),
        ))
        .with_safe_default_protocol_versions()
        .expect("ring TLS")
        .with_root_certificates(roots)
        .with_no_client_auth();
        cfg.alpn_protocols = vec![b"http/1.1".to_vec()];
        Arc::new(cfg)
    })
    .clone()
}

async fn ensure_tunnel_obj(entry: &ProxyEntry) -> Result<Arc<Tunnel>> {
    let key = TunnelKey::of(entry);
    if let Some(existing) = tunnels().lock().unwrap_or_else(|e| e.into_inner()).get(&key).cloned() {
        existing.prewarm();
        return Ok(existing);
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .context("bind local proxy tunnel")?;
    let local_port = listener.local_addr()?.port();
    let http_url = format!("http://127.0.0.1:{local_port}");
    let socks5_url = format!("socks5://127.0.0.1:{local_port}");

    let basic_auth_line = if entry.username.is_empty() && entry.password.is_empty() {
        None
    } else {
        let encoded = STANDARD.encode(format!("{}:{}", entry.username, entry.password));
        Some(format!("Proxy-Authorization: Basic {encoded}\r\n"))
    };

    let mut cleaned_entry = entry.clone();
    cleaned_entry.host = cleaned_entry
        .host
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();

    let tunnel = Arc::new(Tunnel {
        entry: cleaned_entry,
        http_url,
        socks5_url,
        basic_auth_line,
        dns_cache: Mutex::new(None),
        warm_pool: Mutex::new(VecDeque::with_capacity(WARM_POOL_TARGET + 1)),
        warming: AtomicUsize::new(0),
        closed: AtomicBool::new(false),
    });

    {
        let mut g = tunnels().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(raced) = g.get(&key).cloned() {
            drop(listener);
            raced.prewarm();
            return Ok(raced);
        }
        g.insert(key, tunnel.clone());
    }

    let accept_tunnel = tunnel.clone();
    tokio::spawn(async move {
        loop {
            if accept_tunnel.closed.load(Ordering::Relaxed) {
                break;
            }
            let accepted = tokio::select! {
                res = listener.accept() => res,
                _ = tokio::time::sleep(Duration::from_secs(2)) => continue,
            };
            if accept_tunnel.closed.load(Ordering::Relaxed) {
                break;
            }
            let Ok((client, _)) = accepted else {
                tokio::time::sleep(Duration::from_millis(20)).await;
                continue;
            };
            let _ = client.set_nodelay(true);
            let t = accept_tunnel.clone();
            tokio::spawn(async move {
                let _ = t.handle_client(client).await;
            });
        }
    });

    tunnel.prewarm();
    Ok(tunnel)
}

/// Tear down all active local loopback proxy tunnels and drop cached warm
/// upstream sockets (called on account logout so paid proxy credentials never
/// remain exposed on loopback after sign-out).
pub fn clear_all() {
    let drained: Vec<Arc<Tunnel>> = {
        let mut g = tunnels().lock().unwrap_or_else(|e| e.into_inner());
        g.drain().map(|(_, t)| t).collect()
    };
    for t in drained {
        t.closed.store(true, Ordering::Relaxed);
        if let Ok(mut pool) = t.warm_pool.lock() {
            pool.clear();
        }
    }
}

/// Ensure a local loopback HTTP proxy tunnel (`"http://127.0.0.1:<port>"`) is listening
/// and pre-warming upstream sockets.
pub async fn ensure_tunnel(entry: &ProxyEntry) -> Result<String> {
    Ok(ensure_tunnel_obj(entry).await?.http_url.clone())
}

/// Ensure a local loopback native SOCKS5 tunnel (`"socks5://127.0.0.1:<port>"`) is listening
/// with full `CONNECT` warm-pooling and `UDP_ASSOCIATE` (including `ATYP=0x03` domain & IPv6
/// relay translation for Chromium's `Socks5UdpAssociator`).
pub async fn ensure_socks5_tunnel(entry: &ProxyEntry) -> Result<String> {
    Ok(ensure_tunnel_obj(entry).await?.socks5_url.clone())
}

impl Tunnel {
    fn warm_ttl(&self) -> Duration {
        match self.entry.kind {
            ProxyKind::Socks5 => SOCKS5_WARM_SOCKET_TTL,
            ProxyKind::Http | ProxyKind::Https => HTTP_WARM_SOCKET_TTL,
        }
    }

    /// Pre-open up to `WARM_POOL_TARGET` ready upstream connections in the background.
    fn prewarm(self: &Arc<Self>) {
        let ttl = self.warm_ttl();
        let have = {
            let mut pool = self.warm_pool.lock().unwrap_or_else(|e| e.into_inner());
            pool.retain(|(at, conn)| at.elapsed() < ttl && conn_still_idle(conn));
            pool.len()
        };
        let in_flight = self.warming.load(Ordering::Relaxed);
        let needed = WARM_POOL_TARGET.saturating_sub(have + in_flight);
        for _ in 0..needed {
            self.spawn_one_warm();
        }
    }

    fn maybe_replenish(self: &Arc<Self>) {
        let have = self.warm_pool.lock().map(|p| p.len()).unwrap_or(0);
        let in_flight = self.warming.load(Ordering::Relaxed);
        if have + in_flight < 2 {
            self.spawn_one_warm();
        }
    }

    fn spawn_one_warm(self: &Arc<Self>) {
        self.warming.fetch_add(1, Ordering::Relaxed);
        let t = self.clone();
        tokio::spawn(async move {
            let res = t.connect_upstream_fresh().await;
            t.warming.fetch_sub(1, Ordering::Relaxed);
            if let Ok(conn) = res {
                let ttl = t.warm_ttl();
                let mut pool = t.warm_pool.lock().unwrap_or_else(|e| e.into_inner());
                pool.retain(|(at, c)| at.elapsed() < ttl && conn_still_idle(c));
                if pool.len() < WARM_POOL_TARGET {
                    pool.push_back((Instant::now(), conn));
                }
            }
        });
    }

    fn take_warm(&self) -> Option<UpstreamConn> {
        let ttl = self.warm_ttl();
        let mut pool = self.warm_pool.lock().unwrap_or_else(|e| e.into_inner());
        while let Some((at, conn)) = pool.pop_front() {
            if at.elapsed() < ttl && conn_still_idle(&conn) {
                return Some(conn);
            }
        }
        None
    }

    async fn resolve_upstream(&self) -> Result<Vec<SocketAddr>> {
        if let Ok(ip) = self.entry.host.parse::<IpAddr>() {
            return Ok(vec![SocketAddr::new(ip, self.entry.port)]);
        }
        if let Ok(g) = self.dns_cache.lock() {
            if let Some((at, addrs)) = g.as_ref() {
                if at.elapsed() < DNS_CACHE_TTL && !addrs.is_empty() {
                    return Ok(addrs.clone());
                }
            }
        }
        let host_port = (self.entry.host.as_str(), self.entry.port);
        let resolved = timeout(CONNECT_TIMEOUT, tokio::net::lookup_host(host_port))
            .await
            .context("proxy DNS lookup timeout")??;
        let mut v4 = Vec::new();
        let mut v6 = Vec::new();
        for a in resolved {
            if a.is_ipv4() {
                v4.push(a);
            } else {
                v6.push(a);
            }
        }
        v4.extend(v6);
        if v4.is_empty() {
            anyhow::bail!("proxy host {} resolved to no addresses", self.entry.host);
        }
        if let Ok(mut g) = self.dns_cache.lock() {
            *g = Some((Instant::now(), v4.clone()));
        }
        Ok(v4)
    }

    fn invalidate_dns(&self) {
        if let Ok(mut g) = self.dns_cache.lock() {
            *g = None;
        }
    }

    /// Happy-Eyeballs staggered TCP connect across resolved proxy endpoints.
    async fn connect_tcp(&self) -> Result<TcpStream> {
        let addrs = self.resolve_upstream().await?;
        if addrs.len() == 1 {
            let addr = addrs[0];
            match timeout(CONNECT_TIMEOUT, TcpStream::connect(addr)).await {
                Ok(Ok(tcp)) => {
                    let _ = tcp.set_nodelay(true);
                    return Ok(tcp);
                }
                Ok(Err(e)) => {
                    self.invalidate_dns();
                    return Err(anyhow::Error::from(e));
                }
                Err(_) => {
                    self.invalidate_dns();
                    anyhow::bail!("connect timeout to {addr}");
                }
            }
        }

        let mut pending = FuturesUnordered::new();
        let mut next_idx = 0usize;
        let mut last_err: Option<anyhow::Error> = None;
        let mut stagger = tokio::time::interval(HAPPY_EYEBALLS_DELAY);

        loop {
            tokio::select! {
                biased;

                Some(res) = pending.next(), if !pending.is_empty() => {
                    let res: Result<TcpStream> = res;
                    match res {
                        Ok(tcp) => {
                            let _ = tcp.set_nodelay(true);
                            return Ok(tcp);
                        }
                        Err(e) => {
                            last_err = Some(e);
                            if pending.is_empty() && next_idx >= addrs.len() {
                                break;
                            }
                        }
                    }
                }

                _ = stagger.tick(), if next_idx < addrs.len() => {
                    let addr = addrs[next_idx];
                    next_idx += 1;
                    pending.push(async move {
                        match timeout(CONNECT_TIMEOUT, TcpStream::connect(addr)).await {
                            Ok(Ok(s)) => Ok::<TcpStream, anyhow::Error>(s),
                            Ok(Err(e)) => Err(anyhow::Error::from(e)),
                            Err(_) => Err(anyhow::anyhow!("connect timeout to {addr}")),
                        }
                    });
                }

                else => break,
            }
        }

        self.invalidate_dns();
        Err(last_err.unwrap_or_else(|| anyhow::anyhow!("unable to connect to proxy")))
    }

    async fn connect_upstream_fresh(&self) -> Result<UpstreamConn> {
        let mut tcp = self.connect_tcp().await?;
        match self.entry.kind {
            ProxyKind::Http => Ok(UpstreamConn::Tcp(tcp)),
            ProxyKind::Https => {
                let server_name = rustls::pki_types::ServerName::try_from(self.entry.host.clone())
                    .context("invalid TLS server name for HTTPS proxy")?;
                let tls = timeout(
                    CONNECT_TIMEOUT,
                    tokio_rustls::TlsConnector::from(rustls_client_config()).connect(server_name, tcp),
                )
                .await
                .context("HTTPS proxy TLS timeout")??;
                Ok(UpstreamConn::Tls(Box::new(tls)))
            }
            ProxyKind::Socks5 => {
                socks5_authenticate(&mut tcp, &self.entry).await?;
                Ok(UpstreamConn::Socks5(tcp))
            }
        }
    }

    async fn acquire_upstream(self: &Arc<Self>) -> Result<(UpstreamConn, bool)> {
        if let Some(warm) = self.take_warm() {
            self.maybe_replenish();
            return Ok((warm, true));
        }
        self.maybe_replenish();
        Ok((self.connect_upstream_fresh().await?, false))
    }

    /// Auto-detects incoming protocol on `127.0.0.1:<port>`:
    /// - `0x05` -> Native SOCKS5 (`CONNECT` + `UDP_ASSOCIATE`)
    /// - Otherwise -> HTTP `CONNECT` or plain HTTP proxy request
    async fn handle_client(self: Arc<Self>, mut client: TcpStream) -> Result<()> {
        let mut first = [0u8; 1];
        let n = match timeout(HEADER_TIMEOUT, client.read(&mut first)).await {
            Ok(Ok(n)) => n,
            _ => return Ok(()),
        };
        if n == 0 {
            return Ok(());
        }
        if first[0] == 0x05 {
            return self.handle_socks5_client(client).await;
        }

        let Some((hdr_bytes, leftover)) =
            read_http_header_block_with_prefix(&mut client, &first, HEADER_TIMEOUT).await?
        else {
            return Ok(());
        };
        let hdr_str = String::from_utf8_lossy(&hdr_bytes);
        let mut lines = hdr_str.split("\r\n");
        let Some(req_line) = lines.next() else {
            return Ok(());
        };
        let mut parts = req_line.split_whitespace();
        let (Some(method), Some(target), Some(version)) = (parts.next(), parts.next(), parts.next()) else {
            return Ok(());
        };

        if method.eq_ignore_ascii_case("CONNECT") {
            self.handle_connect(&mut client, target, &leftover).await
        } else {
            self.handle_plain_http(&mut client, method, target, version, &hdr_str, &leftover)
                .await
        }
    }

    /// Handles a local SOCKS5 client (`chrome.exe` with `--proxy-server=socks5://127.0.0.1:<port>`).
    async fn handle_socks5_client(self: Arc<Self>, mut client: TcpStream) -> Result<()> {
        // Version byte `0x05` was already consumed by `handle_client`.
        let mut nm = [0u8; 1];
        timeout(HEADER_TIMEOUT, client.read_exact(&mut nm))
            .await
            .context("local SOCKS5 greeting nmethods timeout")??;
        if nm[0] > 0 {
            let mut methods = vec![0u8; nm[0] as usize];
            timeout(HEADER_TIMEOUT, client.read_exact(&mut methods))
                .await
                .context("local SOCKS5 greeting methods timeout")??;
        }
        // Local loopback needs no credentials; upstream credentials stay inside this process.
        client.write_all(&[0x05, 0x00]).await?;

        let mut hdr = [0u8; 4];
        if timeout(HEADER_TIMEOUT, client.read_exact(&mut hdr)).await.is_err() {
            return Ok(());
        }
        if hdr[0] != 0x05 {
            return Ok(());
        }
        let cmd = hdr[1];
        let (dst_host, dst_port) = match read_socks5_addr_port(&mut client, hdr[3], HEADER_TIMEOUT).await {
            Ok(hp) => hp,
            Err(_) => {
                let _ = client.write_all(&[0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                return Ok(());
            }
        };

        match cmd {
            // CONNECT
            0x01 => {
                if !matches!(self.entry.kind, ProxyKind::Socks5) {
                    let _ = client.write_all(&[0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                    return Ok(());
                }
                let (conn, from_warm) = match self.acquire_upstream().await {
                    Ok(v) => v,
                    Err(_) => {
                        let _ = client.write_all(&[0x05, 0x01, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                        return Ok(());
                    }
                };
                let mut tcp = match conn {
                    UpstreamConn::Socks5(s) => s,
                    _ => unreachable!(),
                };
                let first_budget = if from_warm { WARM_CONNECT_TIMEOUT } else { CONNECT_TIMEOUT };
                if let Err(err) = socks5_connect_target(&mut tcp, &dst_host, dst_port, first_budget).await {
                    if from_warm {
                        let fresh = match self.connect_upstream_fresh().await {
                            Ok(UpstreamConn::Socks5(s)) => s,
                            _ => {
                                let _ = client.write_all(&[0x05, 0x01, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                                return Ok(());
                            }
                        };
                        tcp = fresh;
                        if let Err(err2) = socks5_connect_target(&mut tcp, &dst_host, dst_port, CONNECT_TIMEOUT).await {
                            let rep = err2.reply_code();
                            let _ = client.write_all(&[0x05, rep, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                            return Ok(());
                        }
                    } else {
                        let rep = err.reply_code();
                        let _ = client.write_all(&[0x05, rep, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                        return Ok(());
                    }
                }

                client
                    .write_all(&[0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0])
                    .await?;
                let _ = tokio::io::copy_bidirectional_with_sizes(
                    &mut client,
                    &mut tcp,
                    COPY_BUF_SIZE,
                    COPY_BUF_SIZE,
                )
                .await;
                Ok(())
            }
            // UDP_ASSOCIATE
            0x03 => {
                if !matches!(self.entry.kind, ProxyKind::Socks5) {
                    let _ = client.write_all(&[0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                    return Ok(());
                }
                self.handle_socks5_udp_associate(&mut client).await
            }
            _ => {
                let _ = client.write_all(&[0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                Ok(())
            }
        }
    }

    /// Bridges local IPv4 `UDP_ASSOCIATE` (`127.0.0.1:<port>`) to upstream SOCKS5 `UDP_ASSOCIATE`,
    /// transparently resolving upstream `ATYP=0x03` (Domain) and `ATYP=0x04` (IPv6) `BND.ADDR`s
    /// that Chromium's `Socks5UdpAssociator` cannot handle natively.
    async fn handle_socks5_udp_associate(self: &Arc<Self>, client: &mut TcpStream) -> Result<()> {
        let mut up_tcp = match self.connect_tcp().await {
            Ok(s) => s,
            Err(_) => {
                let _ = client.write_all(&[0x05, 0x01, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                return Ok(());
            }
        };
        if socks5_authenticate(&mut up_tcp, &self.entry).await.is_err() {
            let _ = client.write_all(&[0x05, 0x01, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
            return Ok(());
        }

        // Request UDP_ASSOCIATE on upstream.
        up_tcp
            .write_all(&[0x05, 0x03, 0x00, 0x01, 0, 0, 0, 0, 0, 0])
            .await?;
        let mut up_hdr = [0u8; 4];
        if timeout(CONNECT_TIMEOUT, up_tcp.read_exact(&mut up_hdr)).await.is_err() || up_hdr[0] != 0x05 {
            let _ = client.write_all(&[0x05, 0x01, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
            return Ok(());
        }
        if up_hdr[1] != 0x00 {
            let rep = up_hdr[1];
            let _ = client.write_all(&[0x05, rep, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
            return Ok(());
        }

        let peer = up_tcp.peer_addr()?;
        let up_relay_addr = match resolve_udp_bind_addr(&mut up_tcp, up_hdr[3], peer.ip()).await {
            Ok(addr) => addr,
            Err(_) => {
                let _ = client.write_all(&[0x05, 0x01, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
                return Ok(());
            }
        };

        let local_udp = UdpSocket::bind("127.0.0.1:0").await?;
        let local_udp_port = local_udp.local_addr()?.port();
        let up_bind = if up_relay_addr.is_ipv6() { "[::]:0" } else { "0.0.0.0:0" };
        let up_udp = UdpSocket::bind(up_bind).await?;

        let mut reply = [0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0];
        reply[8..10].copy_from_slice(&local_udp_port.to_be_bytes());
        client.write_all(&reply).await?;

        let mut cbuf = vec![0u8; 65_535];
        let mut ubuf = vec![0u8; 65_535];
        let mut c_eof = [0u8; 64];
        let mut u_eof = [0u8; 64];
        let mut client_udp_addr: Option<SocketAddr> = None;

        loop {
            tokio::select! {
                res = local_udp.recv_from(&mut cbuf) => {
                    let Ok((n, from)) = res else { break };
                    if !from.ip().is_loopback() || n < 10 {
                        continue;
                    }
                    // RFC 1928 §7: RSV=0x0000, FRAG=0x00 (unfragmented).
                    if cbuf[0] != 0 || cbuf[1] != 0 || cbuf[2] != 0 {
                        continue;
                    }
                    client_udp_addr = Some(from);
                    let _ = up_udp.send_to(&cbuf[..n], up_relay_addr).await;
                }
                res = up_udp.recv_from(&mut ubuf) => {
                    let Ok((n, from)) = res else { break };
                    if from.ip() != up_relay_addr.ip() && from.ip() != peer.ip() {
                        continue;
                    }
                    if n < 10 || ubuf[0] != 0 || ubuf[1] != 0 || ubuf[2] != 0 {
                        continue;
                    }
                    if let Some(c_addr) = client_udp_addr {
                        let _ = local_udp.send_to(&ubuf[..n], c_addr).await;
                    }
                }
                res = client.read(&mut c_eof) => {
                    match res {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {}
                    }
                }
                res = up_tcp.read(&mut u_eof) => {
                    match res {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {}
                    }
                }
            }
        }
        Ok(())
    }

    async fn handle_connect(
        self: &Arc<Self>,
        client: &mut TcpStream,
        target: &str,
        leftover: &[u8],
    ) -> Result<()> {
        match self.entry.kind {
            ProxyKind::Http | ProxyKind::Https => {
                let mut req = String::with_capacity(192);
                req.push_str("CONNECT ");
                req.push_str(target);
                req.push_str(" HTTP/1.1\r\nHost: ");
                req.push_str(target);
                req.push_str("\r\n");
                if let Some(auth) = &self.basic_auth_line {
                    req.push_str(auth);
                }
                req.push_str("\r\n");

                let (mut conn, from_warm) = self.acquire_upstream().await?;
                let resp = match send_and_read_headers(&mut conn, req.as_bytes()).await {
                    Ok(Some(r)) => r,
                    _ if from_warm => {
                        conn = self.connect_upstream_fresh().await?;
                        send_and_read_headers(&mut conn, req.as_bytes())
                            .await?
                            .context("upstream proxy closed CONNECT without reply")?
                    }
                    Err(e) => return Err(e),
                    Ok(None) => anyhow::bail!("upstream proxy closed CONNECT without reply"),
                };

                let (up_hdr, up_leftover) = resp;
                let status_ok = {
                    let s = String::from_utf8_lossy(&up_hdr);
                    let first = s.lines().next().unwrap_or("");
                    first.starts_with("HTTP/1.1 200") || first.starts_with("HTTP/1.0 200")
                };
                if !status_ok {
                    client.write_all(&up_hdr).await?;
                    if !up_leftover.is_empty() {
                        client.write_all(&up_leftover).await?;
                    }
                    return Ok(());
                }

                client
                    .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                    .await?;
                if !up_leftover.is_empty() {
                    client.write_all(&up_leftover).await?;
                }
                relay_conn(client, &mut conn, leftover).await
            }
            ProxyKind::Socks5 => {
                let (host, port) = split_host_port(target, 443);
                let (conn, from_warm) = self.acquire_upstream().await?;
                let mut tcp = match conn {
                    UpstreamConn::Socks5(s) => s,
                    _ => unreachable!(),
                };
                let first_budget = if from_warm { WARM_CONNECT_TIMEOUT } else { CONNECT_TIMEOUT };
                if let Err(e) = socks5_connect_target(&mut tcp, &host, port, first_budget).await {
                    if from_warm {
                        let fresh = self.connect_upstream_fresh().await?;
                        tcp = match fresh {
                            UpstreamConn::Socks5(s) => s,
                            _ => unreachable!(),
                        };
                        if socks5_connect_target(&mut tcp, &host, port, CONNECT_TIMEOUT).await.is_err() {
                            let _ = client
                                .write_all(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                                .await;
                            return Ok(());
                        }
                    } else {
                        let _ = client
                            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                            .await;
                        return Err(e.into_anyhow());
                    }
                }

                client
                    .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                    .await?;
                if !leftover.is_empty() {
                    tcp.write_all(leftover).await?;
                }
                let _ = tokio::io::copy_bidirectional_with_sizes(
                    client,
                    &mut tcp,
                    COPY_BUF_SIZE,
                    COPY_BUF_SIZE,
                )
                .await;
                Ok(())
            }
        }
    }

    async fn handle_plain_http(
        self: &Arc<Self>,
        client: &mut TcpStream,
        method: &str,
        target: &str,
        version: &str,
        raw_hdr: &str,
        leftover: &[u8],
    ) -> Result<()> {
        match self.entry.kind {
            ProxyKind::Http | ProxyKind::Https => {
                let mut out = String::with_capacity(raw_hdr.len() + 128);
                let mut lines = raw_hdr.split("\r\n");
                if let Some(first) = lines.next() {
                    out.push_str(first);
                    out.push_str("\r\n");
                }
                for line in lines {
                    if line.is_empty() || is_stripped_proxy_header(line) {
                        continue;
                    }
                    out.push_str(line);
                    out.push_str("\r\n");
                }
                if let Some(auth) = &self.basic_auth_line {
                    out.push_str(auth);
                }
                // Never emit `Proxy-Connection`: non-transparent HTTP proxies can forward
                // it verbatim to origin servers, exposing proxy usage to bot detectors.
                out.push_str("Connection: close\r\n\r\n");

                let (mut conn, from_warm) = self.acquire_upstream().await?;
                if write_conn(&mut conn, out.as_bytes()).await.is_err() && from_warm {
                    conn = self.connect_upstream_fresh().await?;
                    write_conn(&mut conn, out.as_bytes()).await?;
                }
                relay_conn(client, &mut conn, leftover).await
            }
            ProxyKind::Socks5 => {
                let (host, port, origin_path) = parse_plain_http_target(target, raw_hdr)?;
                let mut out = String::with_capacity(raw_hdr.len() + 64);
                out.push_str(method);
                out.push(' ');
                out.push_str(&origin_path);
                out.push(' ');
                out.push_str(version);
                out.push_str("\r\n");
                for line in raw_hdr.split("\r\n").skip(1) {
                    if line.is_empty() || is_stripped_proxy_header(line) {
                        continue;
                    }
                    out.push_str(line);
                    out.push_str("\r\n");
                }
                out.push_str("Connection: close\r\n\r\n");

                let (conn, from_warm) = self.acquire_upstream().await?;
                let mut tcp = match conn {
                    UpstreamConn::Socks5(s) => s,
                    _ => unreachable!(),
                };
                let first_budget = if from_warm { WARM_CONNECT_TIMEOUT } else { CONNECT_TIMEOUT };
                if socks5_connect_target(&mut tcp, &host, port, first_budget).await.is_err() {
                    if !from_warm {
                        let _ = client
                            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                            .await;
                        return Ok(());
                    }
                    let fresh = self.connect_upstream_fresh().await?;
                    tcp = match fresh {
                        UpstreamConn::Socks5(s) => s,
                        _ => unreachable!(),
                    };
                    if socks5_connect_target(&mut tcp, &host, port, CONNECT_TIMEOUT).await.is_err() {
                        let _ = client
                            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                            .await;
                        return Ok(());
                    }
                }
                tcp.write_all(out.as_bytes()).await?;
                if !leftover.is_empty() {
                    tcp.write_all(leftover).await?;
                }
                let _ = tokio::io::copy_bidirectional_with_sizes(
                    client,
                    &mut tcp,
                    COPY_BUF_SIZE,
                    COPY_BUF_SIZE,
                )
                .await;
                Ok(())
            }
        }
    }
}

fn is_stripped_proxy_header(line: &str) -> bool {
    let Some((name, _)) = line.split_once(':') else {
        return false;
    };
    let n = name.trim();
    n.eq_ignore_ascii_case("proxy-authorization")
        || n.eq_ignore_ascii_case("proxy-connection")
        || n.eq_ignore_ascii_case("connection")
        || n.eq_ignore_ascii_case("via")
        || n.eq_ignore_ascii_case("forwarded")
        || n.eq_ignore_ascii_case("x-forwarded-for")
        || n.eq_ignore_ascii_case("x-forwarded-proto")
        || n.eq_ignore_ascii_case("x-real-ip")
}

fn conn_still_idle(conn: &UpstreamConn) -> bool {
    let tcp = match conn {
        UpstreamConn::Tcp(s) | UpstreamConn::Socks5(s) => s,
        UpstreamConn::Tls(tls) => tls.get_ref().0,
    };
    let mut probe = [0u8; 1];
    match tcp.try_read(&mut probe) {
        Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => true,
        _ => false,
    }
}

async fn write_conn(conn: &mut UpstreamConn, data: &[u8]) -> std::io::Result<()> {
    match conn {
        UpstreamConn::Tcp(s) | UpstreamConn::Socks5(s) => s.write_all(data).await,
        UpstreamConn::Tls(s) => s.write_all(data).await,
    }
}

async fn send_and_read_headers(
    conn: &mut UpstreamConn,
    req: &[u8],
) -> Result<Option<(Vec<u8>, Vec<u8>)>> {
    match conn {
        UpstreamConn::Tcp(s) | UpstreamConn::Socks5(s) => {
            s.write_all(req).await?;
            read_http_header_block(s, CONNECT_TIMEOUT).await
        }
        UpstreamConn::Tls(s) => {
            s.write_all(req).await?;
            read_http_header_block(s, CONNECT_TIMEOUT).await
        }
    }
}

async fn relay_conn(client: &mut TcpStream, conn: &mut UpstreamConn, leftover: &[u8]) -> Result<()> {
    match conn {
        UpstreamConn::Tcp(s) | UpstreamConn::Socks5(s) => {
            if !leftover.is_empty() {
                s.write_all(leftover).await?;
            }
            let _ = tokio::io::copy_bidirectional_with_sizes(
                client,
                s,
                COPY_BUF_SIZE,
                COPY_BUF_SIZE,
            )
            .await;
        }
        UpstreamConn::Tls(s) => {
            if !leftover.is_empty() {
                s.write_all(leftover).await?;
            }
            let _ = tokio::io::copy_bidirectional_with_sizes(
                client,
                s,
                COPY_BUF_SIZE,
                COPY_BUF_SIZE,
            )
            .await;
        }
    }
    Ok(())
}

async fn read_http_header_block<S>(
    stream: &mut S,
    budget: Duration,
) -> Result<Option<(Vec<u8>, Vec<u8>)>>
where
    S: AsyncRead + Unpin,
{
    read_http_header_block_with_prefix(stream, &[], budget).await
}

async fn read_http_header_block_with_prefix<S>(
    stream: &mut S,
    prefix: &[u8],
    budget: Duration,
) -> Result<Option<(Vec<u8>, Vec<u8>)>>
where
    S: AsyncRead + Unpin,
{
    let mut buf = Vec::with_capacity(1024);
    buf.extend_from_slice(prefix);
    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
        let end = pos + 4;
        let rest = buf.split_off(end);
        return Ok(Some((buf, rest)));
    }
    let mut tmp = [0u8; 2048];
    let deadline = Instant::now() + budget;
    loop {
        let rem = deadline.saturating_duration_since(Instant::now());
        if rem.is_zero() {
            anyhow::bail!("HTTP header read timed out");
        }
        let n = timeout(rem, stream.read(&mut tmp))
            .await
            .context("HTTP header read timed out")??;
        if n == 0 {
            if buf.is_empty() {
                return Ok(None);
            }
            anyhow::bail!("unexpected EOF before end of HTTP headers");
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            let end = pos + 4;
            let rest = buf.split_off(end);
            return Ok(Some((buf, rest)));
        }
        if buf.len() > 32_768 {
            anyhow::bail!("HTTP header block exceeds 32 KiB");
        }
    }
}

fn split_host_port(target: &str, default_port: u16) -> (String, u16) {
    if let Some(rest) = target.strip_prefix('[') {
        if let Some((v6, after)) = rest.split_once(']') {
            let port = after
                .strip_prefix(':')
                .and_then(|p| p.parse::<u16>().ok())
                .unwrap_or(default_port);
            return (v6.to_string(), port);
        }
    }
    if let Some((h, p)) = target.rsplit_once(':') {
        if !h.contains(':') {
            if let Ok(port) = p.parse::<u16>() {
                return (h.to_string(), port);
            }
        }
    }
    (target.to_string(), default_port)
}

fn parse_plain_http_target(target: &str, raw_hdr: &str) -> Result<(String, u16, String)> {
    if target.len() >= 7 && target[..7].eq_ignore_ascii_case("http://") {
        let parsed = url::Url::parse(target).context("invalid HTTP proxy URL")?;
        let host = parsed
            .host_str()
            .context("missing host in HTTP URL")?
            .trim_start_matches('[')
            .trim_end_matches(']')
            .to_string();
        let port = parsed.port_or_known_default().unwrap_or(80);
        let mut path = parsed.path().to_string();
        if path.is_empty() {
            path.push('/');
        }
        if let Some(q) = parsed.query() {
            path.push('?');
            path.push_str(q);
        }
        return Ok((host, port, path));
    }
    for line in raw_hdr.split("\r\n").skip(1) {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("host") {
                let (h, p) = split_host_port(v.trim(), 80);
                let path = if target.is_empty() { "/" } else { target };
                return Ok((h, p, path.to_string()));
            }
        }
    }
    anyhow::bail!("missing Host header in plain HTTP request")
}

async fn read_socks5_addr_port<S>(
    stream: &mut S,
    atyp: u8,
    budget: Duration,
) -> Result<(String, u16)>
where
    S: AsyncRead + Unpin,
{
    match atyp {
        0x01 => {
            let mut buf = [0u8; 6];
            timeout(budget, stream.read_exact(&mut buf)).await??;
            let ip = Ipv4Addr::new(buf[0], buf[1], buf[2], buf[3]);
            let port = u16::from_be_bytes([buf[4], buf[5]]);
            Ok((ip.to_string(), port))
        }
        0x04 => {
            let mut buf = [0u8; 18];
            timeout(budget, stream.read_exact(&mut buf)).await??;
            let mut octets = [0u8; 16];
            octets.copy_from_slice(&buf[..16]);
            let ip = Ipv6Addr::from(octets);
            let port = u16::from_be_bytes([buf[16], buf[17]]);
            Ok((ip.to_string(), port))
        }
        0x03 => {
            let mut len = [0u8; 1];
            timeout(budget, stream.read_exact(&mut len)).await??;
            let dlen = len[0] as usize;
            let mut buf = vec![0u8; dlen + 2];
            timeout(budget, stream.read_exact(&mut buf)).await??;
            let host = String::from_utf8_lossy(&buf[..dlen]).to_string();
            let port = u16::from_be_bytes([buf[dlen], buf[dlen + 1]]);
            Ok((host, port))
        }
        other => anyhow::bail!("unsupported SOCKS5 ATYP {other:#x}"),
    }
}

fn is_public_routable(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => !(v4.is_unspecified() || v4.is_loopback() || v4.is_private() || v4.is_link_local()),
        IpAddr::V6(v6) => {
            let seg0 = v6.segments()[0];
            let unique_local = (seg0 & 0xfe00) == 0xfc00;
            let link_local = (seg0 & 0xffc0) == 0xfe80;
            !(v6.is_unspecified() || v6.is_loopback() || unique_local || link_local)
        }
    }
}

async fn resolve_udp_bind_addr<S>(stream: &mut S, atyp: u8, peer_ip: IpAddr) -> Result<SocketAddr>
where
    S: AsyncRead + Unpin,
{
    match atyp {
        0x01 => {
            let mut buf = [0u8; 6];
            timeout(CONNECT_TIMEOUT, stream.read_exact(&mut buf)).await??;
            let ip = IpAddr::V4(Ipv4Addr::new(buf[0], buf[1], buf[2], buf[3]));
            let port = u16::from_be_bytes([buf[4], buf[5]]);
            Ok(SocketAddr::new(if is_public_routable(ip) { ip } else { peer_ip }, port))
        }
        0x04 => {
            let mut buf = [0u8; 18];
            timeout(CONNECT_TIMEOUT, stream.read_exact(&mut buf)).await??;
            let mut octets = [0u8; 16];
            octets.copy_from_slice(&buf[..16]);
            let ip = IpAddr::V6(Ipv6Addr::from(octets));
            let port = u16::from_be_bytes([buf[16], buf[17]]);
            Ok(SocketAddr::new(if is_public_routable(ip) { ip } else { peer_ip }, port))
        }
        0x03 => {
            let mut len = [0u8; 1];
            timeout(CONNECT_TIMEOUT, stream.read_exact(&mut len)).await??;
            let dlen = len[0] as usize;
            let mut buf = vec![0u8; dlen + 2];
            timeout(CONNECT_TIMEOUT, stream.read_exact(&mut buf)).await??;
            let name = String::from_utf8_lossy(&buf[..dlen]).to_string();
            let port = u16::from_be_bytes([buf[dlen], buf[dlen + 1]]);
            let resolved = timeout(CONNECT_TIMEOUT, tokio::net::lookup_host((name.as_str(), port)))
                .await
                .ok()
                .and_then(|r| r.ok())
                .and_then(|addrs| {
                    let vec: Vec<SocketAddr> = addrs.collect();
                    let same_fam = |a: &SocketAddr| a.is_ipv4() == peer_ip.is_ipv4();
                    vec.iter()
                        .copied()
                        .find(|a| same_fam(a) && is_public_routable(a.ip()))
                        .or_else(|| vec.iter().copied().find(|a| is_public_routable(a.ip())))
                        .or_else(|| {
                            if peer_ip.is_loopback() {
                                vec.iter()
                                    .copied()
                                    .find(|a| same_fam(a) && a.ip().is_loopback())
                                    .or_else(|| vec.into_iter().find(|a| a.ip().is_loopback()))
                            } else {
                                None
                            }
                        })
                });
            Ok(resolved.unwrap_or_else(|| SocketAddr::new(peer_ip, port)))
        }
        other => anyhow::bail!("unsupported UDP_ASSOCIATE ATYP {other:#x}"),
    }
}

async fn socks5_authenticate<S>(stream: &mut S, entry: &ProxyEntry) -> Result<()>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let has_creds = !entry.username.is_empty() || !entry.password.is_empty();
    if has_creds {
        stream.write_all(&[0x05, 0x02, 0x00, 0x02]).await?;
    } else {
        stream.write_all(&[0x05, 0x01, 0x00]).await?;
    }
    let mut resp = [0u8; 2];
    timeout(CONNECT_TIMEOUT, stream.read_exact(&mut resp))
        .await
        .context("SOCKS5 greeting timeout")??;
    if resp[0] != 0x05 {
        anyhow::bail!("invalid SOCKS5 version");
    }
    match resp[1] {
        0x00 => Ok(()),
        0x02 => {
            if !has_creds {
                anyhow::bail!("SOCKS5 proxy requires credentials");
            }
            if entry.username.len() > 255 || entry.password.len() > 255 {
                anyhow::bail!("SOCKS5 credentials exceed 255 bytes");
            }
            let mut auth = Vec::with_capacity(3 + entry.username.len() + entry.password.len());
            auth.push(0x01);
            auth.push(entry.username.len() as u8);
            auth.extend_from_slice(entry.username.as_bytes());
            auth.push(entry.password.len() as u8);
            auth.extend_from_slice(entry.password.as_bytes());
            stream.write_all(&auth).await?;
            let mut aresp = [0u8; 2];
            timeout(CONNECT_TIMEOUT, stream.read_exact(&mut aresp))
                .await
                .context("SOCKS5 auth timeout")??;
            if aresp[1] != 0x00 {
                anyhow::bail!("SOCKS5 credentials rejected");
            }
            Ok(())
        }
        other => anyhow::bail!("unsupported SOCKS5 auth method {other:#x}"),
    }
}

async fn socks5_connect_target<S>(
    stream: &mut S,
    raw_host: &str,
    port: u16,
    budget: Duration,
) -> std::result::Result<(), Socks5ConnectErr>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let host = raw_host
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.');
    if host.is_empty() {
        return Err(Socks5ConnectErr::Io(anyhow::anyhow!("empty SOCKS5 target host")));
    }

    let mut req = Vec::with_capacity(7 + host.len());
    req.extend_from_slice(&[0x05, 0x01, 0x00]);
    if let Ok(v4) = host.parse::<Ipv4Addr>() {
        req.push(0x01);
        req.extend_from_slice(&v4.octets());
    } else if let Ok(v6) = host.parse::<Ipv6Addr>() {
        req.push(0x04);
        req.extend_from_slice(&v6.octets());
    } else {
        if host.len() > 255 {
            return Err(Socks5ConnectErr::Io(anyhow::anyhow!("SOCKS5 domain too long")));
        }
        req.push(0x03);
        req.push(host.len() as u8);
        req.extend_from_slice(host.as_bytes());
    }
    req.extend_from_slice(&port.to_be_bytes());
    stream
        .write_all(&req)
        .await
        .map_err(|e| Socks5ConnectErr::Io(e.into()))?;

    let mut hdr = [0u8; 4];
    let read_hdr = timeout(budget, stream.read_exact(&mut hdr))
        .await
        .map_err(|_| Socks5ConnectErr::Io(anyhow::anyhow!("SOCKS5 CONNECT reply timeout")))?
        .map_err(|e| Socks5ConnectErr::Io(e.into()))?;

    let _ = read_hdr;
    if hdr[0] != 0x05 {
        return Err(Socks5ConnectErr::Io(anyhow::anyhow!("invalid SOCKS5 reply version")));
    }
    let tail_len = match hdr[3] {
        0x01 => 4 + 2,
        0x04 => 16 + 2,
        0x03 => {
            let mut dlen = [0u8; 1];
            timeout(budget, stream.read_exact(&mut dlen))
                .await
                .map_err(|_| Socks5ConnectErr::Io(anyhow::anyhow!("SOCKS5 reply domain len timeout")))?
                .map_err(|e| Socks5ConnectErr::Io(e.into()))?;
            dlen[0] as usize + 2
        }
        other => {
            return Err(Socks5ConnectErr::Io(anyhow::anyhow!(
                "unsupported SOCKS5 reply ATYP {other:#x}"
            )))
        }
    };
    let mut tail = vec![0u8; tail_len];
    timeout(budget, stream.read_exact(&mut tail))
        .await
        .map_err(|_| Socks5ConnectErr::Io(anyhow::anyhow!("SOCKS5 reply tail timeout")))?
        .map_err(|e| Socks5ConnectErr::Io(e.into()))?;

    if hdr[1] != 0x00 {
        return Err(Socks5ConnectErr::Reply(hdr[1]));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU32;

    #[tokio::test]
    async fn http_connect_injects_preemptive_basic_auth_without_407() {
        let upstream = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let up_port = upstream.local_addr().unwrap().port();
        let packets_seen = Arc::new(AtomicU32::new(0));
        let seen_clone = packets_seen.clone();

        tokio::spawn(async move {
            while let Ok((mut sock, _)) = upstream.accept().await {
                let Some((hdr, _)) = read_http_header_block(&mut sock, Duration::from_secs(2))
                    .await
                    .ok()
                    .flatten()
                else {
                    continue;
                };
                seen_clone.fetch_add(1, Ordering::SeqCst);
                let text = String::from_utf8_lossy(&hdr);
                assert!(
                    text.contains("Proxy-Authorization: Basic dXNlcjE6cGFzczE="),
                    "first packet must carry preemptive Basic auth, got: {text}"
                );
                assert!(
                    !text.to_ascii_lowercase().contains("proxy-connection:"),
                    "must never leak Proxy-Connection header: {text}"
                );
                sock.write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                    .await
                    .unwrap();
                let mut ping = [0u8; 4];
                if sock.read_exact(&mut ping).await.is_ok() && &ping == b"ping" {
                    let _ = sock.write_all(b"pong").await;
                }
            }
        });

        let entry = ProxyEntry {
            id: "t1".into(),
            name: "test-http".into(),
            kind: ProxyKind::Http,
            host: "127.0.0.1".into(),
            port: up_port,
            username: "user1".into(),
            password: "pass1".into(),
            country: String::new(),
            notes: String::new(),
        };

        let url = ensure_tunnel(&entry).await.unwrap();
        let addr = url.strip_prefix("http://").unwrap();
        let mut client = TcpStream::connect(addr).await.unwrap();
        client
            .write_all(b"CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\nping")
            .await
            .unwrap();

        let (resp_hdr, mut extra) = read_http_header_block(&mut client, Duration::from_secs(2))
            .await
            .unwrap()
            .unwrap();
        assert!(String::from_utf8_lossy(&resp_hdr).starts_with("HTTP/1.1 200"));
        while extra.len() < 4 {
            let mut b = [0u8; 4];
            let n = client.read(&mut b).await.unwrap();
            extra.extend_from_slice(&b[..n]);
        }
        assert_eq!(&extra[..4], b"pong");
        assert_eq!(packets_seen.load(Ordering::SeqCst), 1, "single CONNECT, zero 407 retry");
    }

    #[tokio::test]
    async fn socks5_connect_uses_preauthenticated_warm_pool_and_native_socks5_mode() {
        let target_srv = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let target_port = target_srv.local_addr().unwrap().port();
        tokio::spawn(async move {
            while let Ok((mut s, _)) = target_srv.accept().await {
                let mut buf = [0u8; 5];
                if s.read_exact(&mut buf).await.is_ok() && &buf == b"hello" {
                    let _ = s.write_all(b"world").await;
                }
            }
        });

        let socks_srv = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let socks_port = socks_srv.local_addr().unwrap().port();
        tokio::spawn(async move {
            while let Ok((mut sock, _)) = socks_srv.accept().await {
                tokio::spawn(async move {
                    let mut g = [0u8; 4];
                    if sock.read_exact(&mut g).await.is_err() {
                        return;
                    }
                    assert_eq!(&g, &[0x05, 0x02, 0x00, 0x02]);
                    sock.write_all(&[0x05, 0x02]).await.unwrap();
                    let mut ver_ulen = [0u8; 2];
                    sock.read_exact(&mut ver_ulen).await.unwrap();
                    let mut u = vec![0u8; ver_ulen[1] as usize];
                    sock.read_exact(&mut u).await.unwrap();
                    let mut plen = [0u8; 1];
                    sock.read_exact(&mut plen).await.unwrap();
                    let mut p = vec![0u8; plen[0] as usize];
                    sock.read_exact(&mut p).await.unwrap();
                    assert_eq!((&u[..], &p[..]), (&b"suser"[..], &b"spass"[..]));
                    sock.write_all(&[0x01, 0x00]).await.unwrap();

                    let mut cmd = [0u8; 4];
                    if sock.read_exact(&mut cmd).await.is_err() {
                        return;
                    }
                    assert_eq!(cmd[1], 0x01, "must be CONNECT");
                    let target_addr = match cmd[3] {
                        0x01 => {
                            let mut ip_port = [0u8; 6];
                            sock.read_exact(&mut ip_port).await.unwrap();
                            SocketAddr::from((
                                [ip_port[0], ip_port[1], ip_port[2], ip_port[3]],
                                u16::from_be_bytes([ip_port[4], ip_port[5]]),
                            ))
                        }
                        0x03 => {
                            let mut l = [0u8; 1];
                            sock.read_exact(&mut l).await.unwrap();
                            let mut h = vec![0u8; l[0] as usize + 2];
                            sock.read_exact(&mut h).await.unwrap();
                            let port = u16::from_be_bytes([h[l[0] as usize], h[l[0] as usize + 1]]);
                            SocketAddr::from(([127, 0, 0, 1], port))
                        }
                        _ => return,
                    };
                    let mut dst = TcpStream::connect(target_addr).await.unwrap();
                    sock.write_all(&[0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0])
                        .await
                        .unwrap();
                    let _ = tokio::io::copy_bidirectional(&mut sock, &mut dst).await;
                });
            }
        });

        let entry = ProxyEntry {
            id: "t2".into(),
            name: "test-socks".into(),
            kind: ProxyKind::Socks5,
            host: "127.0.0.1".into(),
            port: socks_port,
            username: "suser".into(),
            password: "spass".into(),
            country: String::new(),
            notes: String::new(),
        };

        // 1) Test HTTP CONNECT mode over pre-warmed SOCKS5 pool
        let http_url = ensure_tunnel(&entry).await.unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;

        let addr = http_url.strip_prefix("http://").unwrap();
        let mut client = TcpStream::connect(addr).await.unwrap();
        client
            .write_all(
                format!("CONNECT localhost:{target_port} HTTP/1.1\r\nHost: localhost:{target_port}\r\n\r\nhello")
                    .as_bytes(),
            )
            .await
            .unwrap();
        let (resp_hdr, mut extra) = read_http_header_block(&mut client, Duration::from_secs(2))
            .await
            .unwrap()
            .unwrap();
        assert!(String::from_utf8_lossy(&resp_hdr).starts_with("HTTP/1.1 200"));
        while extra.len() < 5 {
            let mut b = [0u8; 5];
            let n = client.read(&mut b).await.unwrap();
            extra.extend_from_slice(&b[..n]);
        }
        assert_eq!(&extra[..5], b"world");

        // 2) Test Native SOCKS5 mode (`socks5://127.0.0.1:<port>`) on the exact same port!
        let socks_url = ensure_socks5_tunnel(&entry).await.unwrap();
        let saddr = socks_url.strip_prefix("socks5://").unwrap();
        assert_eq!(saddr, addr, "both schemes share the same local listener");
        let mut sclient = TcpStream::connect(saddr).await.unwrap();
        sclient.write_all(&[0x05, 0x01, 0x00]).await.unwrap();
        let mut sresp = [0u8; 2];
        sclient.read_exact(&mut sresp).await.unwrap();
        assert_eq!(sresp, [0x05, 0x00]);

        let mut req = vec![0x05, 0x01, 0x00, 0x03, 9];
        req.extend_from_slice(b"localhost");
        req.extend_from_slice(&target_port.to_be_bytes());
        sclient.write_all(&req).await.unwrap();
        let mut crep = [0u8; 10];
        sclient.read_exact(&mut crep).await.unwrap();
        assert_eq!(&crep[..4], &[0x05, 0x00, 0x00, 0x01]);
        sclient.write_all(b"hello").await.unwrap();
        let mut world = [0u8; 5];
        sclient.read_exact(&mut world).await.unwrap();
        assert_eq!(&world, b"world");
    }

    #[tokio::test]
    async fn socks5_udp_associate_bridges_domain_bnd_addr_for_chromium() {
        // Simulated target UDP echo endpoint
        let echo_udp = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let echo_addr = echo_udp.local_addr().unwrap();
        tokio::spawn(async move {
            let mut buf = [0u8; 256];
            while let Ok((n, from)) = echo_udp.recv_from(&mut buf).await {
                let _ = echo_udp.send_to(&buf[..n], from).await;
            }
        });

        // Upstream SOCKS5 UDP relay that returns ATYP=0x03 ("localhost") in UDP_ASSOCIATE!
        // (Chromium's native Socks5UdpAssociator rejects ATYP=0x03 BND.ADDR, whereas our bridge translates it!)
        let up_relay_udp = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let up_relay_port = up_relay_udp.local_addr().unwrap().port();
        tokio::spawn(async move {
            let mut buf = [0u8; 512];
            while let Ok((n, client_src)) = up_relay_udp.recv_from(&mut buf).await {
                if n <= 10 || buf[3] != 0x01 {
                    continue;
                }
                let dst = SocketAddr::from((
                    [buf[4], buf[5], buf[6], buf[7]],
                    u16::from_be_bytes([buf[8], buf[9]]),
                ));
                let tmp = UdpSocket::bind("127.0.0.1:0").await.unwrap();
                tmp.send_to(&buf[10..n], dst).await.unwrap();
                let mut rbuf = [0u8; 512];
                let (rn, _) = tmp.recv_from(&mut rbuf).await.unwrap();
                let mut out = Vec::with_capacity(10 + rn);
                out.extend_from_slice(&buf[..10]);
                out.extend_from_slice(&rbuf[..rn]);
                up_relay_udp.send_to(&out, client_src).await.unwrap();
            }
        });

        let socks_srv = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let socks_port = socks_srv.local_addr().unwrap().port();
        tokio::spawn(async move {
            while let Ok((mut sock, _)) = socks_srv.accept().await {
                tokio::spawn(async move {
                    let mut g = [0u8; 4];
                    if sock.read_exact(&mut g).await.is_err() {
                        return;
                    }
                    sock.write_all(&[0x05, 0x02]).await.unwrap();
                    let mut uhead = [0u8; 2];
                    sock.read_exact(&mut uhead).await.unwrap();
                    let mut u = vec![0u8; uhead[1] as usize];
                    sock.read_exact(&mut u).await.unwrap();
                    let mut plen = [0u8; 1];
                    sock.read_exact(&mut plen).await.unwrap();
                    let mut p = vec![0u8; plen[0] as usize];
                    sock.read_exact(&mut p).await.unwrap();
                    sock.write_all(&[0x01, 0x00]).await.unwrap();

                    let mut cmd = [0u8; 10];
                    if sock.read_exact(&mut cmd).await.is_err() {
                        return;
                    }
                    if cmd[1] == 0x03 {
                        // Reply with ATYP=0x03 domain "localhost"!
                        let mut rep = vec![0x05, 0x00, 0x00, 0x03, 9];
                        rep.extend_from_slice(b"localhost");
                        rep.extend_from_slice(&up_relay_port.to_be_bytes());
                        sock.write_all(&rep).await.unwrap();
                        let mut hold = [0u8; 16];
                        let _ = sock.read(&mut hold).await;
                    }
                });
            }
        });

        let entry = ProxyEntry {
            id: "t3".into(),
            name: "test-udp-socks".into(),
            kind: ProxyKind::Socks5,
            host: "127.0.0.1".into(),
            port: socks_port,
            username: "u".into(),
            password: "p".into(),
            country: String::new(),
            notes: String::new(),
        };

        let socks_url = ensure_socks5_tunnel(&entry).await.unwrap();
        let saddr = socks_url.strip_prefix("socks5://").unwrap();
        let mut ctrl = TcpStream::connect(saddr).await.unwrap();
        ctrl.write_all(&[0x05, 0x01, 0x00]).await.unwrap();
        let mut gr = [0u8; 2];
        ctrl.read_exact(&mut gr).await.unwrap();
        assert_eq!(gr, [0x05, 0x00]);

        ctrl.write_all(&[0x05, 0x03, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await.unwrap();
        let mut urep = [0u8; 10];
        ctrl.read_exact(&mut urep).await.unwrap();
        // Local bridge MUST translate ATYP=0x03 into clean ATYP=0x01 IPv4 127.0.0.1:<port>!
        assert_eq!(&urep[..8], &[0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1]);
        let local_relay_port = u16::from_be_bytes([urep[8], urep[9]]);

        let client_udp = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let mut dgram = vec![0, 0, 0, 0x01, 127, 0, 0, 1];
        dgram.extend_from_slice(&echo_addr.port().to_be_bytes());
        dgram.extend_from_slice(b"webrtc-stun-payload");
        client_udp
            .send_to(&dgram, ("127.0.0.1", local_relay_port))
            .await
            .unwrap();

        let mut got = [0u8; 128];
        let (n, _) = timeout(Duration::from_secs(2), client_udp.recv_from(&mut got))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(&got[10..n], b"webrtc-stun-payload");
    }
}

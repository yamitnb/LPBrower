/**
 * LPBrowser Cloud Sync — 100% Serverless Cloudflare Backend
 *
 * Features:
 * - Username OR Email login with PBKDF2-HMAC-SHA256
 * - Software License / Seat Management per user: active toggle, expiration timestamp (`expires_at`), profile quota (`max_profiles`), admin notes (`note`), instant session/key revocation
 * - Strict per-user isolation in Cloudflare D1 (`profiles`, `proxies`, `folders`, `items`, `leases`, `user_sessions`)
 * - Real-time Hibernatable WebSocket sync & revocation via `UserHubDO`
 * - Streaming 512 KB chunked session & extension package storage via `BlobStoreDO` (and optional R2 `env.BLOBS`)
 */

import { DurableObject } from "cloudflare:workers";
import { serveAdminPortalHtml, serveBrandIcon } from "./admin-portal.mjs";
import { serveHeroVisual, serveOgImage } from "./media-assets.mjs";

const NATIVE_HTTPS_KEY = "native-https";
const ADMIN_ID = "admin";
const LEASE_TTL_SECS = 90;
const SESSION_MAX_BYTES = 256 * 1024 * 1024;
const PACKAGE_MAX_BYTES = 64 * 1024 * 1024;
const BLOB_CHUNK_BYTES = 512 * 1024;
const PBKDF2_ITERATIONS = 100_000;
const LOGIN_WINDOW_SECS = 60;
const LOGIN_MAX_FAILURES = 10;
const LOGIN_LOCK_SECS = 60;
const ALLOWED_ITEM_KINDS = new Set(["tag", "bookmark", "automation", "extension", "sync"]);
const ALLOWED_PLANS = new Set(["trial", "starter", "pro", "business", "vip", "lifetime"]);
const RULE_KEYS = ["cloud_sync", "proxy_socks5", "automation", "extensions", "api_access", "export_cookies"];

function normalizePlanTier(raw, expiresAt) {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (ALLOWED_PLANS.has(s)) return s;
  if (expiresAt === null || expiresAt === undefined || Number(expiresAt) <= 0) return "lifetime";
  return "starter";
}

function defaultRulesForPlan(planTier) {
  if (planTier === "trial") {
    return {
      cloud_sync: true,
      proxy_socks5: true,
      automation: false,
      extensions: true,
      api_access: false,
      export_cookies: false,
    };
  }
  if (planTier === "starter") {
    return {
      cloud_sync: true,
      proxy_socks5: true,
      automation: false,
      extensions: true,
      api_access: false,
      export_cookies: true,
    };
  }
  return {
    cloud_sync: true,
    proxy_socks5: true,
    automation: true,
    extensions: true,
    api_access: true,
    export_cookies: true,
  };
}

function parseRules(raw, planTier) {
  const base = defaultRulesForPlan(planTier);
  if (!raw) return base;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== "object") return base;
    const out = { ...base };
    for (const k of RULE_KEYS) {
      if (typeof obj[k] === "boolean") out[k] = obj[k];
    }
    return out;
  } catch {
    return base;
  }
}

function normalizeRulesInput(input, fallback) {
  const out = { ...fallback };
  if (input && typeof input === "object") {
    for (const k of RULE_KEYS) {
      if (typeof input[k] === "boolean") out[k] = input[k];
    }
  }
  return out;
}

let userSchemaReady = false;
async function ensureUserSchema(db) {
  if (userSchemaReady) return;
  try {
    const info = await db.prepare("PRAGMA table_info(users)").all();
    const cols = new Set((info.results || []).map((r) => String(r.name || "").toLowerCase()));
    const alters = [];
    if (!cols.has("plan_tier")) alters.push("ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'starter'");
    if (!cols.has("rules_json")) alters.push("ALTER TABLE users ADD COLUMN rules_json TEXT NOT NULL DEFAULT '{}'");
    if (!cols.has("phone")) alters.push("ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
    if (!cols.has("company")) alters.push("ALTER TABLE users ADD COLUMN company TEXT NOT NULL DEFAULT ''");
    if (!cols.has("max_devices")) alters.push("ALTER TABLE users ADD COLUMN max_devices INTEGER NOT NULL DEFAULT 0");
    if (!cols.has("started_at")) alters.push("ALTER TABLE users ADD COLUMN started_at INTEGER");
    for (const sql of alters) {
      try {
        await db.prepare(sql).run();
      } catch {}
    }
    userSchemaReady = true;
  } catch (err) {
    console.error("ensureUserSchema error:", err);
  }
}

function nowSecs() {
  return Math.floor(Date.now() / 1000);
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function errorResponse(status, code, message, extra = {}) {
  return jsonResponse({ error: message, code, ...extra }, status);
}

function toHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function fromHex(hex) {
  const clean = hex.trim();
  if (clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomHex(byteLen = 16) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(digest));
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    keyMat,
    256
  );
  return "pbkdf2$" + PBKDF2_ITERATIONS + "$" + toHex(salt) + "$" + toHex(new Uint8Array(bits));
}

async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 1000000) return false;
  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);
  if (salt.length === 0 || expected.length !== 32) return false;
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    keyMat,
    256
  );
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

function validateUsername(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 64) return null;
  if (!/^[a-zA-Z0-9._@-]+$/.test(trimmed)) return null;
  return { username: trimmed, norm: trimmed.toLowerCase() };
}

function validateEmail(raw) {
  if (raw === null || raw === undefined) return { empty: true, email: "", norm: null };
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return { empty: true, email: "", norm: null };
  if (trimmed.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return null;
  }
  return { empty: false, email: trimmed, norm: trimmed.toLowerCase() };
}

function decodeSeg(raw) {
  try {
    const s = decodeURIComponent(raw);
    if (!s || s === "." || s === "..") return null;
    return s;
  } catch {
    return null;
  }
}

function parseCard(cardJson) {
  const fallback = { proxy_id: null, color: "", notes: "", tags: [] };
  if (!cardJson) return fallback;
  try {
    const p = JSON.parse(cardJson);
    if (!p || typeof p !== "object") return fallback;
    return {
      proxy_id: typeof p.proxy_id === "string" && p.proxy_id.trim() ? p.proxy_id.trim() : null,
      color: typeof p.color === "string" ? p.color : "",
      notes: typeof p.notes === "string" ? p.notes : "",
      tags: Array.isArray(p.tags) ? p.tags.filter((t) => typeof t === "string") : [],
    };
  } catch {
    return fallback;
  }
}

function normalizeCard(input) {
  if (!input || typeof input !== "object") {
    return { proxy_id: null, color: "", notes: "", tags: [] };
  }
  return {
    proxy_id: typeof input.proxy_id === "string" && input.proxy_id.trim() ? input.proxy_id.trim() : null,
    color: typeof input.color === "string" ? input.color : "",
    notes: typeof input.notes === "string" ? input.notes : "",
    tags: Array.isArray(input.tags) ? input.tags.filter((t) => typeof t === "string") : [],
  };
}

async function getMetaMap(db) {
  const res = await db.prepare("SELECT key, value FROM meta").all();
  const map = new Map();
  for (const row of res.results || []) {
    map.set(row.key, row.value);
  }
  return map;
}

async function ensureBootstrap(env) {
  await ensureUserSchema(env.DB);
  let map = await getMetaMap(env.DB);
  if (map.has("team_id") && map.has("admin_password_hash")) {
    return map;
  }
  const teamId = map.get("team_id") || env.SERVER_ID || "lpbrowser-cloud";
  const teamName = map.get("team_name") || env.SERVER_NAME || "LPBrowser Cloud";
  const adminUser = map.get("admin_username") || env.INITIAL_ADMIN_USERNAME || "admin";
  const initialPass = env.INITIAL_ADMIN_PASSWORD || "LPBrowser@2026!";
  const passHash = map.get("admin_password_hash") || (await hashPassword(initialPass));
  const epoch = map.get("admin_epoch") || "1";

  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('team_id', ?)").bind(teamId),
    env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('team_name', ?)").bind(teamName),
    env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('admin_username', ?)").bind(adminUser),
    env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('admin_username_norm', ?)").bind(adminUser.toLowerCase()),
    env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('admin_password_hash', ?)").bind(passHash),
    env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('admin_epoch', ?)").bind(epoch),
  ]);
  return getMetaMap(env.DB);
}

async function putBlob(env, key, bodyStream, maxBytes) {
  if (!bodyStream) {
    return { size: 0 };
  }
  if (env.BLOBS) {
    const buf = await new Response(bodyStream).arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw { status: 413, code: "too_large", message: "payload exceeds " + (maxBytes >> 20) + " MB" };
    }
    await env.BLOBS.put(key, buf);
    return { size: buf.byteLength };
  }
  const stub = env.BLOB_STORE.getByName(key);
  const resp = await stub.fetch(
    new Request("https://blob.internal/blob", {
      method: "PUT",
      headers: { "x-max-bytes": String(maxBytes) },
      body: bodyStream,
    })
  );
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ code: "bad_request", error: "blob write failed" }));
    throw { status: resp.status, code: err.code || "bad_request", message: err.error || "blob write failed" };
  }
  return resp.json();
}

async function getBlob(env, key) {
  if (!key) return null;
  if (env.BLOBS) {
    const obj = await env.BLOBS.get(key);
    if (!obj) return null;
    return { size: obj.size, body: obj.body };
  }
  const stub = env.BLOB_STORE.getByName(key);
  const resp = await stub.fetch("https://blob.internal/blob", { method: "GET" });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error("blob read failed: " + resp.status);
  const size = Number(resp.headers.get("x-blob-size") || resp.headers.get("content-length") || "0");
  return { size, body: resp.body };
}

async function deleteBlob(env, key) {
  if (!key) return;
  try {
    if (env.BLOBS) {
      await env.BLOBS.delete(key);
      return;
    }
    const stub = env.BLOB_STORE.getByName(key);
    await stub.fetch("https://blob.internal/blob", { method: "DELETE" });
  } catch (err) {
    console.error("deleteBlob error", key, err);
  }
}

async function notifyUserHub(env, userId, payload) {
  try {
    const stub = env.USER_HUB.getByName(userId);
    await stub.fetch("https://hub.internal/broadcast", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error("notifyUserHub error", userId, err);
  }
}

async function checkRateLimit(db, ip, now) {
  const row = await db
    .prepare("SELECT failures, window_start, locked_until FROM login_attempts WHERE ip = ?")
    .bind(ip)
    .first();
  if (!row) return true;
  if (row.locked_until > now) return false;
  return true;
}

async function recordLoginFailure(db, ip, now) {
  const row = await db
    .prepare("SELECT failures, window_start FROM login_attempts WHERE ip = ?")
    .bind(ip)
    .first();
  if (!row || now - row.window_start > LOGIN_WINDOW_SECS) {
    await db
      .prepare(
        "INSERT INTO login_attempts (ip, failures, window_start, locked_until) VALUES (?, 1, ?, 0) " +
          "ON CONFLICT(ip) DO UPDATE SET failures = 1, window_start = excluded.window_start, locked_until = 0"
      )
      .bind(ip, now)
      .run();
    return;
  }
  const failures = row.failures + 1;
  const lockedUntil = failures >= LOGIN_MAX_FAILURES ? now + LOGIN_LOCK_SECS : 0;
  await db
    .prepare("UPDATE login_attempts SET failures = ?, locked_until = ? WHERE ip = ?")
    .bind(failures, lockedUntil, ip)
    .run();
}

async function clearLoginFailures(db, ip) {
  await db.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
}

function readDeviceHeaders(request) {
  const deviceId = (request.headers.get("x-device-id") || "").trim().slice(0, 128);
  const rawName = (request.headers.get("x-device-name") || "").trim().slice(0, 128);
  return { deviceId, deviceName: rawName || "LPBrowser PC" };
}

function isExpired(expiresAt, now) {
  return expiresAt !== null && expiresAt !== undefined && Number(expiresAt) > 0 && now >= Number(expiresAt);
}

async function authenticate(request, env, meta) {
  const auth = request.headers.get("authorization") || "";
  if (!auth.toLowerCase().startsWith("bearer ")) {
    return { err: errorResponse(401, "unauthorized", "missing bearer token") };
  }
  const rawToken = auth.slice(7).trim();
  if (!rawToken) {
    return { err: errorResponse(401, "unauthorized", "empty bearer token") };
  }
  const tokenHash = await sha256Hex(rawToken);
  const sess = await env.DB.prepare(
    "SELECT token_hash, user_id, is_admin, epoch FROM user_sessions WHERE token_hash = ?"
  )
    .bind(tokenHash)
    .first();

  if (!sess) {
    return { err: errorResponse(401, "unauthorized", "the server does not know this token") };
  }

  const { deviceId, deviceName } = readDeviceHeaders(request);
  const now = nowSecs();

  if (sess.is_admin) {
    const adminEpoch = parseInt(meta.get("admin_epoch") || "1", 10);
    if (sess.epoch < adminEpoch) {
      return { err: errorResponse(401, "token_replaced", "admin password was changed") };
    }
    const adminUsername = meta.get("admin_username") || "admin";
    const adminEmail = meta.get("admin_email") || "";
    return {
      caller: {
        id: ADMIN_ID,
        username: adminUsername,
        email: adminEmail || null,
        name: "Admin",
        admin: true,
        epoch: adminEpoch,
        expiresAt: null,
        maxProfiles: 0,
        tokenHash,
        deviceId,
        deviceName,
        now,
      },
    };
  }

  const user = await env.DB.prepare(
    "SELECT id, name, username, email, active, expires_at, max_profiles, epoch FROM users WHERE id = ?"
  )
    .bind(sess.user_id)
    .first();

  if (!user) {
    return { err: errorResponse(401, "unauthorized", "account no longer exists") };
  }
  if (!user.active) {
    return { err: errorResponse(403, "switched_off", "this account has been disabled") };
  }
  if (isExpired(user.expires_at, now)) {
    return { err: errorResponse(403, "account_expired", "this account license has expired") };
  }
  if (sess.epoch < user.epoch) {
    return { err: errorResponse(401, "token_replaced", "password was changed") };
  }

  return {
    caller: {
      id: user.id,
      username: user.username,
      email: user.email || null,
      name: user.name,
      admin: false,
      epoch: user.epoch,
      expiresAt: user.expires_at ?? null,
      maxProfiles: Number(user.max_profiles || 0),
      tokenHash,
      deviceId,
      deviceName,
      now,
    },
  };
}

async function handleLogin(request, env, meta) {
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const now = nowSecs();
  if (!(await checkRateLimit(env.DB, ip, now))) {
    return errorResponse(429, "rate_limited", "too many login attempts, please wait a minute");
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "bad_request", "invalid JSON body");
  }

  const rawIdent = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!rawIdent || !password) {
    return errorResponse(401, "invalid_credentials", "invalid username or password");
  }

  const identNorm = rawIdent.toLowerCase();
  const adminUserNorm = (meta.get("admin_username_norm") || "admin").toLowerCase();
  const adminEmailNorm = (meta.get("admin_email_norm") || "").toLowerCase();
  const { deviceId, deviceName } = readDeviceHeaders(request);

  let account = null;
  let isAdmin = false;
  let epoch = 1;

  if (identNorm === adminUserNorm || (adminEmailNorm && identNorm === adminEmailNorm)) {
    const ok = await verifyPassword(password, meta.get("admin_password_hash") || "");
    if (!ok) {
      await recordLoginFailure(env.DB, ip, now);
      return errorResponse(401, "invalid_credentials", "invalid username or password");
    }
    isAdmin = true;
    epoch = parseInt(meta.get("admin_epoch") || "1", 10);
    account = {
      id: ADMIN_ID,
      username: meta.get("admin_username") || "admin",
      email: meta.get("admin_email") || null,
      name: "Admin",
      admin: true,
      plan_tier: "admin",
      rules: defaultRulesForPlan("lifetime"),
      phone: "",
      company: "",
      expires_at: null,
      started_at: null,
      max_profiles: 0,
      max_devices: 0,
    };
  } else {
    const user = await env.DB.prepare(
      "SELECT id, name, username, email, phone, company, plan_tier, rules_json, password_hash, active, expires_at, started_at, created_at, max_profiles, max_devices, epoch " +
        "FROM users WHERE username_norm = ? OR email_norm = ? LIMIT 1"
    )
      .bind(identNorm, identNorm)
      .first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      await recordLoginFailure(env.DB, ip, now);
      return errorResponse(401, "invalid_credentials", "invalid username or password");
    }
    if (!user.active) {
      return errorResponse(403, "switched_off", "this account has been disabled");
    }
    if (isExpired(user.expires_at, now)) {
      return errorResponse(403, "account_expired", "this account license has expired");
    }
    epoch = user.epoch;
    const planTier = normalizePlanTier(user.plan_tier, user.expires_at);
    account = {
      id: user.id,
      username: user.username,
      email: user.email || null,
      phone: user.phone || "",
      company: user.company || "",
      name: user.name,
      admin: false,
      plan_tier: planTier,
      rules: parseRules(user.rules_json, planTier),
      expires_at: user.expires_at ?? null,
      started_at: user.started_at ?? user.created_at ?? null,
      max_profiles: Number(user.max_profiles || 0),
      max_devices: Number(user.max_devices || 0),
    };
    await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?")
      .bind(now, user.id)
      .run();
  }

  await clearLoginFailures(env.DB, ip);

  const token = "lpb_" + randomHex(32);
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare(
    "INSERT INTO user_sessions (token_hash, user_id, is_admin, epoch, device_id, device_name, created_at, last_seen_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(tokenHash, account.id, isAdmin ? 1 : 0, epoch, deviceId, deviceName, now, now)
    .run();

  return jsonResponse({
    token,
    perm_key: NATIVE_HTTPS_KEY,
    account,
    team: {
      id: meta.get("team_id") || "lpbrowser-cloud",
      name: meta.get("team_name") || "LPBrowser Cloud",
    },
  });
}

async function handleChangePassword(request, env, meta, caller, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "bad_request", "invalid JSON body");
  }
  const currentPassword = typeof body?.current_password === "string" ? body.current_password : "";
  const newPassword = typeof body?.new_password === "string" ? body.new_password : "";
  if (newPassword.length < 6) {
    return errorResponse(400, "bad_request", "a password must be at least 6 characters");
  }

  let nextEpoch = caller.epoch + 1;
  const newHash = await hashPassword(newPassword);

  if (caller.admin) {
    const ok = await verifyPassword(currentPassword, meta.get("admin_password_hash") || "");
    if (!ok) {
      return errorResponse(401, "invalid_credentials", "current password is incorrect");
    }
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_password_hash', ?)").bind(newHash),
      env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_epoch', ?)").bind(String(nextEpoch)),
    ]);
  } else {
    const user = await env.DB.prepare("SELECT password_hash, epoch FROM users WHERE id = ?")
      .bind(caller.id)
      .first();
    if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
      return errorResponse(401, "invalid_credentials", "current password is incorrect");
    }
    nextEpoch = user.epoch + 1;
    await env.DB.prepare("UPDATE users SET password_hash = ?, epoch = ? WHERE id = ?")
      .bind(newHash, nextEpoch, caller.id)
      .run();
  }

  const newToken = "lpb_" + randomHex(32);
  const newTokenHash = await sha256Hex(newToken);
  await env.DB.prepare(
    "INSERT INTO user_sessions (token_hash, user_id, is_admin, epoch, device_id, device_name, created_at, last_seen_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(newTokenHash, caller.id, caller.admin ? 1 : 0, nextEpoch, caller.deviceId, caller.deviceName, caller.now, caller.now)
    .run();

  ctx.waitUntil(
    notifyUserHub(env, caller.id, {
      event: { kind: "token-replaced" },
      excludeTokenHash: newTokenHash,
      closeMatched: true,
    })
  );

  return jsonResponse({ ok: true, token: newToken });
}

function formatLease(row) {
  if (!row) return null;
  return {
    member_id: row.user_id,
    member_name: row.member_name || "",
    device_id: row.device_id,
    device_name: row.device_name || "LPBrowser PC",
    acquired_at: row.acquired_at,
    expires_at: row.expires_at,
  };
}

function formatProfileRow(row, leaseRow) {
  const out = {
    id: row.id,
    name: row.name,
    folder: row.folder || "",
    revision: row.revision,
    updated_at: row.updated_at,
    updated_by: row.user_id,
    card: parseCard(row.card_json),
    session_rev: row.session_rev || 0,
    session_size: row.session_size || 0,
    open_on: formatLease(leaseRow),
  };
  if (row.created_at !== null && row.created_at !== undefined) {
    out.created_at = row.created_at;
  }
  return out;
}

async function getActiveLease(db, userId, profileId, now) {
  const row = await db
    .prepare(
      "SELECT user_id, profile_id, device_id, device_name, member_name, acquired_at, expires_at " +
        "FROM leases WHERE user_id = ? AND profile_id = ? AND expires_at > ?"
    )
    .bind(userId, profileId, now)
    .first();
  return row || null;
}

async function handleMe(request, url, env, caller, ctx) {
  const sub = url.pathname.slice(3);
  const method = request.method;

  if ((sub === "" || sub === "/") && method === "GET") {
    const meta = await ensureBootstrap(env);
    return jsonResponse({
      team: {
        id: meta.get("team_id") || "lpbrowser-cloud",
        name: meta.get("team_name") || "LPBrowser Cloud",
      },
      member: caller.admin
        ? null
        : { id: caller.id, name: caller.name, username: caller.username, email: caller.email },
      admin: caller.admin,
      perm_key: NATIVE_HTTPS_KEY,
      account: {
        id: caller.id,
        username: caller.username,
        email: caller.email,
        name: caller.name,
        admin: caller.admin,
        expires_at: caller.expiresAt,
        max_profiles: caller.maxProfiles,
      },
    });
  }

  if (sub === "/password" && method === "POST") {
    const meta = await ensureBootstrap(env);
    return handleChangePassword(request, env, meta, caller, ctx);
  }

  const parts = sub.split("/").filter(Boolean);

  if (parts[0] === "profiles") {
    if (parts.length === 1 && method === "GET") {
      const [profRes, leaseRes] = await env.DB.batch([
        env.DB.prepare(
          "SELECT user_id, id, name, folder, revision, created_at, updated_at, card_json, session_rev, session_size " +
            "FROM profiles WHERE user_id = ? ORDER BY updated_at DESC"
        ).bind(caller.id),
        env.DB.prepare(
          "SELECT user_id, profile_id, device_id, device_name, member_name, acquired_at, expires_at " +
            "FROM leases WHERE user_id = ? AND expires_at > ?"
        ).bind(caller.id, caller.now),
      ]);
      const leaseMap = new Map();
      for (const l of leaseRes.results || []) {
        leaseMap.set(l.profile_id, l);
      }
      const out = (profRes.results || []).map((r) => formatProfileRow(r, leaseMap.get(r.id) || null));
      return jsonResponse(out);
    }

    if (parts.length >= 2) {
      const profileId = decodeSeg(parts[1]);
      if (!profileId) return errorResponse(400, "bad_request", "invalid profile id");

      if (parts.length === 2) {
        if (method === "GET") {
          const row = await env.DB.prepare(
            "SELECT user_id, id, name, folder, revision, created_at, updated_at, card_json, data, session_rev, session_size " +
              "FROM profiles WHERE user_id = ? AND id = ?"
          )
            .bind(caller.id, profileId)
            .first();
          if (!row) return errorResponse(404, "not_found", "profile not found");
          const lease = await getActiveLease(env.DB, caller.id, profileId, caller.now);
          return jsonResponse({ ...formatProfileRow(row, lease), data: row.data || "" });
        }

        if (method === "PUT") {
          let body;
          try {
            body = await request.json();
          } catch {
            return errorResponse(400, "bad_request", "invalid JSON body");
          }
          const name = typeof body?.name === "string" ? body.name.trim() : "";
          if (!name) return errorResponse(400, "bad_request", "profile name is required");
          const folder = typeof body?.folder === "string" ? body.folder : "";
          const data = typeof body?.data === "string" ? body.data : "";
          const baseRev = Number(body?.base_revision ?? 0);
          const createdAt = typeof body?.created_at === "number" && body.created_at > 0 ? Math.floor(body.created_at) : null;

          const existing = await env.DB.prepare(
            "SELECT revision, created_at, card_json, session_rev FROM profiles WHERE user_id = ? AND id = ?"
          )
            .bind(caller.id, profileId)
            .first();

          if (!existing) {
            if (baseRev !== 0) {
              return errorResponse(404, "not_found", "profile not found");
            }
            // Enforce license profile quota if configured on this user account
            if (!caller.admin && caller.maxProfiles > 0) {
              const countRow = await env.DB.prepare(
                "SELECT COUNT(*) AS cnt FROM profiles WHERE user_id = ?"
              )
                .bind(caller.id)
                .first();
              if (Number(countRow?.cnt || 0) >= caller.maxProfiles) {
                return errorResponse(
                  403,
                  "profile_limit_reached",
                  "profile limit reached (" + caller.maxProfiles + " max)"
                );
              }
            }

            const card = normalizeCard(body?.card);
            const finalCreated = createdAt ?? caller.now;
            await env.DB.prepare(
              "INSERT INTO profiles (user_id, id, name, folder, revision, created_at, updated_at, card_json, data) " +
                "VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)"
            )
              .bind(caller.id, profileId, name, folder, finalCreated, caller.now, JSON.stringify(card), data)
              .run();

            ctx.waitUntil(
              notifyUserHub(env, caller.id, {
                event: { kind: "personal-changed", what: "profiles" },
                excludeDeviceId: caller.deviceId,
              })
            );
            return jsonResponse(
              {
                id: profileId,
                name,
                folder,
                revision: 1,
                created_at: finalCreated,
                updated_at: caller.now,
                card,
                session_rev: 0,
              },
              201
            );
          }

          if (baseRev !== existing.revision) {
            return errorResponse(409, "stale", "changed since you read it", {
              current_revision: existing.revision,
            });
          }

          const card = body?.card !== undefined ? normalizeCard(body.card) : parseCard(existing.card_json);
          const nextRev = existing.revision + 1;
          const finalCreated = existing.created_at ?? createdAt;
          await env.DB.prepare(
            "UPDATE profiles SET name = ?, folder = ?, revision = ?, created_at = ?, updated_at = ?, card_json = ?, data = ? " +
              "WHERE user_id = ? AND id = ? AND revision = ?"
          )
            .bind(name, folder, nextRev, finalCreated, caller.now, JSON.stringify(card), data, caller.id, profileId, existing.revision)
            .run();

          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: "profiles" },
              excludeDeviceId: caller.deviceId,
            })
          );
          return jsonResponse({
            id: profileId,
            name,
            folder,
            revision: nextRev,
            created_at: finalCreated,
            updated_at: caller.now,
            card,
            session_rev: existing.session_rev || 0,
          });
        }

        if (method === "DELETE") {
          const existing = await env.DB.prepare(
            "SELECT revision, session_blob_key FROM profiles WHERE user_id = ? AND id = ?"
          )
            .bind(caller.id, profileId)
            .first();
          if (!existing) return errorResponse(404, "not_found", "profile not found");

          const lease = await getActiveLease(env.DB, caller.id, profileId, caller.now);
          if (lease && lease.device_id !== caller.deviceId) {
            return errorResponse(409, "leased", "open on another device", {
              lease: formatLease(lease),
            });
          }

          const baseParam = url.searchParams.get("base_revision");
          if (baseParam !== null && Number(baseParam) !== existing.revision) {
            return errorResponse(409, "stale", "changed since you read it", {
              current_revision: existing.revision,
            });
          }

          await env.DB.batch([
            env.DB.prepare("DELETE FROM profiles WHERE user_id = ? AND id = ?").bind(caller.id, profileId),
            env.DB.prepare("DELETE FROM leases WHERE user_id = ? AND profile_id = ?").bind(caller.id, profileId),
          ]);
          if (existing.session_blob_key) {
            ctx.waitUntil(deleteBlob(env, existing.session_blob_key));
          }
          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: "profiles" },
              excludeDeviceId: caller.deviceId,
            })
          );
          return new Response(null, { status: 204 });
        }
      }

      if (parts.length === 3 && parts[2] === "lease") {
        if (method === "POST") {
          if (!caller.deviceId) {
            return errorResponse(400, "bad_request", "x-device-id header is required");
          }
          const prof = await env.DB.prepare("SELECT id FROM profiles WHERE user_id = ? AND id = ?")
            .bind(caller.id, profileId)
            .first();
          if (!prof) return errorResponse(404, "not_found", "profile not found");

          const takeover = url.searchParams.get("takeover") === "true";
          const existing = await getActiveLease(env.DB, caller.id, profileId, caller.now);
          if (existing && existing.device_id !== caller.deviceId && !takeover) {
            return errorResponse(409, "leased", "open on another device", {
              lease: formatLease(existing),
            });
          }

          const acquiredAt =
            existing && existing.device_id === caller.deviceId ? existing.acquired_at : caller.now;
          const expiresAt = caller.now + LEASE_TTL_SECS;
          await env.DB.prepare(
            "INSERT INTO leases (user_id, profile_id, device_id, device_name, member_name, acquired_at, expires_at) " +
              "VALUES (?, ?, ?, ?, ?, ?, ?) " +
              "ON CONFLICT(user_id, profile_id) DO UPDATE SET " +
              "device_id = excluded.device_id, device_name = excluded.device_name, member_name = excluded.member_name, " +
              "acquired_at = excluded.acquired_at, expires_at = excluded.expires_at"
          )
            .bind(caller.id, profileId, caller.deviceId, caller.deviceName, caller.name, acquiredAt, expiresAt)
            .run();

          if (!existing || existing.device_id !== caller.deviceId) {
            ctx.waitUntil(
              notifyUserHub(env, caller.id, {
                event: { kind: "personal-changed", what: "profiles" },
                excludeDeviceId: caller.deviceId,
              })
            );
          }

          return jsonResponse({
            member_id: caller.id,
            member_name: caller.name,
            device_id: caller.deviceId,
            device_name: caller.deviceName,
            acquired_at: acquiredAt,
            expires_at: expiresAt,
          });
        }

        if (method === "DELETE") {
          const res = await env.DB.prepare(
            "DELETE FROM leases WHERE user_id = ? AND profile_id = ? AND device_id = ?"
          )
            .bind(caller.id, profileId, caller.deviceId)
            .run();
          if ((res.meta?.changes || 0) > 0) {
            ctx.waitUntil(
              notifyUserHub(env, caller.id, {
                event: { kind: "personal-changed", what: "profiles" },
                excludeDeviceId: caller.deviceId,
              })
            );
          }
          return new Response(null, { status: 204 });
        }
      }

      if (parts.length === 3 && parts[2] === "session") {
        const prof = await env.DB.prepare(
          "SELECT id, card_json, updated_at, session_rev, session_size, session_blob_key FROM profiles WHERE user_id = ? AND id = ?"
        )
          .bind(caller.id, profileId)
          .first();
        if (!prof) return errorResponse(404, "not_found", "profile not found");

        const lease = await getActiveLease(env.DB, caller.id, profileId, caller.now);
        if (!lease) {
          return errorResponse(409, "no_lease", "take a lease before reading or writing a session");
        }
        if (lease.device_id !== caller.deviceId) {
          return errorResponse(409, "leased", "open on another device", {
            lease: formatLease(lease),
          });
        }

        if (method === "GET") {
          const card = parseCard(prof.card_json);
          let boundProxy = null;
          if (card.proxy_id) {
            const px = await env.DB.prepare(
              "SELECT id, name, kind, country, revision, updated_at, data FROM proxies WHERE user_id = ? AND id = ?"
            )
              .bind(caller.id, card.proxy_id)
              .first();
            if (px) {
              boundProxy = {
                id: px.id,
                name: px.name,
                kind: px.kind,
                country: px.country,
                revision: px.revision,
                updated_at: px.updated_at,
                data: px.data,
              };
            }
          }

          let blob = null;
          if (prof.session_rev > 0 && prof.session_blob_key && prof.session_size > 0) {
            blob = await getBlob(env, prof.session_blob_key);
          }
          const actualSize = blob ? blob.size : 0;
          const frontObj = {
            session_rev: prof.session_rev || 0,
            size: actualSize,
            updated_at: prof.updated_at,
            updated_by: caller.id,
            proxy_id: card.proxy_id,
            proxy: boundProxy,
          };
          const frontBytes = new TextEncoder().encode(JSON.stringify(frontObj));
          const prefix = new Uint8Array(4 + frontBytes.length);
          new DataView(prefix.buffer).setUint32(0, frontBytes.length, false);
          prefix.set(frontBytes, 4);

          if (!blob || actualSize === 0) {
            return new Response(prefix, {
              status: 200,
              headers: {
                "content-type": "application/vnd.shardx.session",
                "content-length": String(prefix.byteLength),
                "cache-control": "no-store",
              },
            });
          }

          const { readable, writable } = new TransformStream();
          ctx.waitUntil(
            (async () => {
              const writer = writable.getWriter();
              try {
                await writer.write(prefix);
                const reader = blob.body.getReader();
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (value && value.byteLength > 0) {
                    await writer.write(value);
                  }
                }
                await writer.close();
              } catch (err) {
                await writer.abort(err);
              }
            })()
          );

          return new Response(readable, {
            status: 200,
            headers: {
              "content-type": "application/vnd.shardx.session",
              "content-length": String(prefix.byteLength + actualSize),
              "cache-control": "no-store",
            },
          });
        }

        if (method === "PUT") {
          const baseParam = url.searchParams.get("base_session_rev");
          const baseRev = baseParam !== null ? Number(baseParam) : 0;
          if (baseRev !== (prof.session_rev || 0)) {
            return errorResponse(409, "stale", "session changed on another device", {
              current_session_rev: prof.session_rev || 0,
            });
          }

          const declaredLen = Number(request.headers.get("content-length") || "0");
          if (declaredLen > SESSION_MAX_BYTES) {
            return errorResponse(413, "too_large", "session exceeds 256 MB");
          }

          const nextRev = (prof.session_rev || 0) + 1;
          const newBlobKey = "sess/" + caller.id + "/" + profileId + "/r" + nextRev + "_" + randomHex(8);
          let written;
          try {
            written = await putBlob(env, newBlobKey, request.body, SESSION_MAX_BYTES);
          } catch (err) {
            if (err && err.status) {
              return errorResponse(err.status, err.code, err.message);
            }
            throw err;
          }

          const upd = await env.DB.prepare(
            "UPDATE profiles SET session_rev = ?, session_size = ?, session_blob_key = ?, updated_at = ? " +
              "WHERE user_id = ? AND id = ? AND session_rev = ?"
          )
            .bind(nextRev, written.size, newBlobKey, caller.now, caller.id, profileId, prof.session_rev || 0)
            .run();

          if ((upd.meta?.changes || 0) === 0) {
            ctx.waitUntil(deleteBlob(env, newBlobKey));
            const latest = await env.DB.prepare("SELECT session_rev FROM profiles WHERE user_id = ? AND id = ?")
              .bind(caller.id, profileId)
              .first();
            return errorResponse(409, "stale", "session changed concurrently", {
              current_session_rev: latest?.session_rev ?? nextRev,
            });
          }

          if (prof.session_blob_key && prof.session_blob_key !== newBlobKey) {
            ctx.waitUntil(deleteBlob(env, prof.session_blob_key));
          }

          await env.DB.prepare(
            "UPDATE leases SET expires_at = ? WHERE user_id = ? AND profile_id = ? AND device_id = ?"
          )
            .bind(caller.now + LEASE_TTL_SECS, caller.id, profileId, caller.deviceId)
            .run();

          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: "profiles" },
              excludeDeviceId: caller.deviceId,
            })
          );

          return jsonResponse({
            session_rev: nextRev,
            size: written.size,
            updated_at: caller.now,
            updated_by: caller.id,
          });
        }
      }
    }
  }

  if (parts[0] === "proxies") {
    if (parts.length === 1 && method === "GET") {
      const res = await env.DB.prepare(
        "SELECT id, name, kind, country, revision, updated_at FROM proxies WHERE user_id = ? ORDER BY updated_at DESC"
      )
        .bind(caller.id)
        .all();
      return jsonResponse(res.results || []);
    }

    if (parts.length === 2) {
      const proxyId = decodeSeg(parts[1]);
      if (!proxyId) return errorResponse(400, "bad_request", "invalid proxy id");

      if (method === "GET") {
        const row = await env.DB.prepare(
          "SELECT id, name, kind, country, revision, updated_at, data FROM proxies WHERE user_id = ? AND id = ?"
        )
          .bind(caller.id, proxyId)
          .first();
        if (!row) return errorResponse(404, "not_found", "proxy not found");
        return jsonResponse(row);
      }

      if (method === "PUT") {
        let body;
        try {
          body = await request.json();
        } catch {
          return errorResponse(400, "bad_request", "invalid JSON body");
        }
        const name = typeof body?.name === "string" ? body.name.trim() : "";
        if (!name) return errorResponse(400, "bad_request", "proxy name is required");
        const kind = typeof body?.kind === "string" ? body.kind : "socks5";
        const country = typeof body?.country === "string" ? body.country : "";
        const data = typeof body?.data === "string" ? body.data : "";
        const baseRev = Number(body?.base_revision ?? 0);

        const existing = await env.DB.prepare("SELECT revision FROM proxies WHERE user_id = ? AND id = ?")
          .bind(caller.id, proxyId)
          .first();

        if (!existing) {
          if (baseRev !== 0) return errorResponse(404, "not_found", "proxy not found");
          await env.DB.prepare(
            "INSERT INTO proxies (user_id, id, name, kind, country, revision, updated_at, data) VALUES (?, ?, ?, ?, ?, 1, ?, ?)"
          )
            .bind(caller.id, proxyId, name, kind, country, caller.now, data)
            .run();
          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: "proxies" },
              excludeDeviceId: caller.deviceId,
            })
          );
          return jsonResponse({ id: proxyId, name, kind, country, revision: 1, updated_at: caller.now }, 201);
        }

        if (baseRev !== existing.revision) {
          return errorResponse(409, "stale", "changed since you read it", {
            current_revision: existing.revision,
          });
        }
        const nextRev = existing.revision + 1;
        await env.DB.prepare(
          "UPDATE proxies SET name = ?, kind = ?, country = ?, revision = ?, updated_at = ?, data = ? " +
            "WHERE user_id = ? AND id = ? AND revision = ?"
        )
          .bind(name, kind, country, nextRev, caller.now, data, caller.id, proxyId, existing.revision)
          .run();
        ctx.waitUntil(
          notifyUserHub(env, caller.id, {
            event: { kind: "personal-changed", what: "proxies" },
            excludeDeviceId: caller.deviceId,
          })
        );
        return jsonResponse({ id: proxyId, name, kind, country, revision: nextRev, updated_at: caller.now });
      }

      if (method === "DELETE") {
        const existing = await env.DB.prepare("SELECT revision FROM proxies WHERE user_id = ? AND id = ?")
          .bind(caller.id, proxyId)
          .first();
        if (!existing) return errorResponse(404, "not_found", "proxy not found");
        const baseParam = url.searchParams.get("base_revision");
        if (baseParam !== null && Number(baseParam) !== existing.revision) {
          return errorResponse(409, "stale", "changed since you read it", {
            current_revision: existing.revision,
          });
        }
        await env.DB.prepare("DELETE FROM proxies WHERE user_id = ? AND id = ?").bind(caller.id, proxyId).run();
        ctx.waitUntil(
          notifyUserHub(env, caller.id, {
            event: { kind: "personal-changed", what: "proxies" },
            excludeDeviceId: caller.deviceId,
          })
        );
        return new Response(null, { status: 204 });
      }
    }
  }

  if (parts[0] === "folders") {
    if (parts.length === 1 && method === "GET") {
      const res = await env.DB.prepare("SELECT name, color FROM folders WHERE user_id = ? ORDER BY name ASC")
        .bind(caller.id)
        .all();
      return jsonResponse(res.results || []);
    }

    if (parts.length === 1 && method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return errorResponse(400, "bad_request", "invalid JSON body");
      }
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      if (!name) return errorResponse(400, "bad_request", "folder name is required");
      const color = typeof body?.color === "string" ? body.color : "";
      await env.DB.prepare(
        "INSERT INTO folders (user_id, name, color, updated_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(user_id, name) DO UPDATE SET color = excluded.color, updated_at = excluded.updated_at"
      )
        .bind(caller.id, name, color, caller.now)
        .run();
      ctx.waitUntil(
        notifyUserHub(env, caller.id, {
          event: { kind: "personal-changed", what: "folders" },
          excludeDeviceId: caller.deviceId,
        })
      );
      return jsonResponse({ name, color }, 201);
    }

    if (parts.length === 2) {
      const folderName = decodeSeg(parts[1]);
      if (!folderName) return errorResponse(400, "bad_request", "invalid folder name");

      if (method === "PATCH") {
        let body;
        try {
          body = await request.json();
        } catch {
          return errorResponse(400, "bad_request", "invalid JSON body");
        }
        const existing = await env.DB.prepare("SELECT name, color FROM folders WHERE user_id = ? AND name = ?")
          .bind(caller.id, folderName)
          .first();
        if (!existing) return errorResponse(404, "not_found", "folder not found");

        const nextName =
          typeof body?.name === "string" && body.name.trim() ? body.name.trim() : existing.name;
        const nextColor = typeof body?.color === "string" ? body.color : existing.color;

        if (nextName !== existing.name) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM folders WHERE user_id = ? AND name = ?").bind(caller.id, existing.name),
            env.DB.prepare(
              "INSERT OR REPLACE INTO folders (user_id, name, color, updated_at) VALUES (?, ?, ?, ?)"
            ).bind(caller.id, nextName, nextColor, caller.now),
            env.DB.prepare("UPDATE profiles SET folder = ?, updated_at = ? WHERE user_id = ? AND folder = ?").bind(
              nextName,
              caller.now,
              caller.id,
              existing.name
            ),
          ]);
        } else {
          await env.DB.prepare("UPDATE folders SET color = ?, updated_at = ? WHERE user_id = ? AND name = ?")
            .bind(nextColor, caller.now, caller.id, existing.name)
            .run();
        }
        ctx.waitUntil(
          notifyUserHub(env, caller.id, {
            event: { kind: "personal-changed", what: "folders" },
            excludeDeviceId: caller.deviceId,
          })
        );
        return jsonResponse({ name: nextName, color: nextColor });
      }

      if (method === "DELETE") {
        const used = await env.DB.prepare(
          "SELECT 1 AS has_any FROM profiles WHERE user_id = ? AND folder = ? LIMIT 1"
        )
          .bind(caller.id, folderName)
          .first();
        if (used) {
          return errorResponse(409, "conflict", "folder still contains profiles");
        }
        await env.DB.prepare("DELETE FROM folders WHERE user_id = ? AND name = ?")
          .bind(caller.id, folderName)
          .run();
        ctx.waitUntil(
          notifyUserHub(env, caller.id, {
            event: { kind: "personal-changed", what: "folders" },
            excludeDeviceId: caller.deviceId,
          })
        );
        return new Response(null, { status: 204 });
      }
    }
  }

  if (parts[0] === "items" && parts.length >= 2) {
    const kind = parts[1];
    if (!ALLOWED_ITEM_KINDS.has(kind)) {
      return errorResponse(404, "not_found", "unknown item kind");
    }
    const formatItem = (r) => ({
      id: r.id,
      name: r.name || "",
      revision: r.revision,
      updated_at: r.updated_at,
      package:
        r.package_rev > 0
          ? { size: r.package_size || 0, package_rev: r.package_rev }
          : null,
      data: r.data || "",
    });

    if (parts.length === 2 && method === "GET") {
      const res = await env.DB.prepare(
        "SELECT id, name, revision, updated_at, data, package_rev, package_size FROM items WHERE user_id = ? AND kind = ? ORDER BY updated_at DESC"
      )
        .bind(caller.id, kind)
        .all();
      return jsonResponse((res.results || []).map(formatItem));
    }

    if (parts.length >= 3) {
      const itemId = decodeSeg(parts[2]);
      if (!itemId) return errorResponse(400, "bad_request", "invalid item id");

      if (parts.length === 3) {
        if (method === "GET") {
          const row = await env.DB.prepare(
            "SELECT id, name, revision, updated_at, data, package_rev, package_size FROM items WHERE user_id = ? AND kind = ? AND id = ?"
          )
            .bind(caller.id, kind, itemId)
            .first();
          if (!row) return errorResponse(404, "not_found", "item not found");
          return jsonResponse(formatItem(row));
        }

        if (method === "PUT") {
          let body;
          try {
            body = await request.json();
          } catch {
            return errorResponse(400, "bad_request", "invalid JSON body");
          }
          const name = typeof body?.name === "string" ? body.name.slice(0, 200) : "";
          const data = typeof body?.data === "string" ? body.data : "";
          const hasBase = body?.base_revision !== undefined && body?.base_revision !== null;
          const baseRev = hasBase ? Number(body.base_revision) : null;

          const existing = await env.DB.prepare(
            "SELECT revision FROM items WHERE user_id = ? AND kind = ? AND id = ?"
          )
            .bind(caller.id, kind, itemId)
            .first();

          if (!existing) {
            if (hasBase && baseRev !== 0) {
              return errorResponse(404, "not_found", "item not found");
            }
            await env.DB.prepare(
              "INSERT INTO items (user_id, kind, id, name, revision, updated_at, data) VALUES (?, ?, ?, ?, 1, ?, ?)"
            )
              .bind(caller.id, kind, itemId, name, caller.now, data)
              .run();
            ctx.waitUntil(
              notifyUserHub(env, caller.id, {
                event: { kind: "personal-changed", what: kind },
                excludeDeviceId: caller.deviceId,
              })
            );
            return jsonResponse({ id: itemId, name, revision: 1, updated_at: caller.now }, 201);
          }

          if (hasBase && baseRev !== existing.revision) {
            return errorResponse(409, "stale", "changed since you read it", {
              current_revision: existing.revision,
            });
          }

          const nextRev = existing.revision + 1;
          await env.DB.prepare(
            "UPDATE items SET name = ?, revision = ?, updated_at = ?, data = ? WHERE user_id = ? AND kind = ? AND id = ?"
          )
            .bind(name, nextRev, caller.now, data, caller.id, kind, itemId)
            .run();
          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: kind },
              excludeDeviceId: caller.deviceId,
            })
          );
          return jsonResponse({ id: itemId, name, revision: nextRev, updated_at: caller.now });
        }

        if (method === "DELETE") {
          const existing = await env.DB.prepare(
            "SELECT revision, package_blob_key FROM items WHERE user_id = ? AND kind = ? AND id = ?"
          )
            .bind(caller.id, kind, itemId)
            .first();
          if (!existing) return errorResponse(404, "not_found", "item not found");

          const baseParam = url.searchParams.get("base_revision");
          if (baseParam !== null && Number(baseParam) !== existing.revision) {
            return errorResponse(409, "stale", "changed since you read it", {
              current_revision: existing.revision,
            });
          }
          await env.DB.prepare("DELETE FROM items WHERE user_id = ? AND kind = ? AND id = ?")
            .bind(caller.id, kind, itemId)
            .run();
          if (existing.package_blob_key) {
            ctx.waitUntil(deleteBlob(env, existing.package_blob_key));
          }
          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: kind },
              excludeDeviceId: caller.deviceId,
            })
          );
          return new Response(null, { status: 204 });
        }
      }

      if (parts.length === 4 && kind === "extension" && parts[3] === "package") {
        const ext = await env.DB.prepare(
          "SELECT package_rev, package_size, package_blob_key FROM items WHERE user_id = ? AND kind = 'extension' AND id = ?"
        )
          .bind(caller.id, itemId)
          .first();
        if (!ext) return errorResponse(404, "not_found", "extension not found");

        if (method === "GET") {
          if (!ext.package_rev || !ext.package_blob_key) {
            return errorResponse(404, "not_found", "extension package not uploaded yet");
          }
          const blob = await getBlob(env, ext.package_blob_key);
          if (!blob) return errorResponse(404, "not_found", "extension package missing");
          return new Response(blob.body, {
            status: 200,
            headers: {
              "content-type": "application/zip",
              "content-length": String(blob.size),
              "x-package-rev": String(ext.package_rev),
              "cache-control": "no-store",
            },
          });
        }

        if (method === "PUT") {
          const baseParam = url.searchParams.get("base_package_rev");
          const basePkgRev = baseParam !== null ? Number(baseParam) : 0;
          if (basePkgRev !== (ext.package_rev || 0)) {
            return errorResponse(409, "stale", "extension package changed", {
              current_package_rev: ext.package_rev || 0,
            });
          }

          const declaredLen = Number(request.headers.get("content-length") || "0");
          if (declaredLen > PACKAGE_MAX_BYTES) {
            return errorResponse(413, "too_large", "extension package exceeds 64 MB");
          }

          const nextPkgRev = (ext.package_rev || 0) + 1;
          const newBlobKey = "pkg/" + caller.id + "/" + itemId + "/r" + nextPkgRev + "_" + randomHex(8);
          let written;
          try {
            written = await putBlob(env, newBlobKey, request.body, PACKAGE_MAX_BYTES);
          } catch (err) {
            if (err && err.status) {
              return errorResponse(err.status, err.code, err.message);
            }
            throw err;
          }

          const upd = await env.DB.prepare(
            "UPDATE items SET package_rev = ?, package_size = ?, package_blob_key = ?, updated_at = ? " +
              "WHERE user_id = ? AND kind = 'extension' AND id = ? AND package_rev = ?"
          )
            .bind(nextPkgRev, written.size, newBlobKey, caller.now, caller.id, itemId, ext.package_rev || 0)
            .run();

          if ((upd.meta?.changes || 0) === 0) {
            ctx.waitUntil(deleteBlob(env, newBlobKey));
            return errorResponse(409, "stale", "extension package changed concurrently", {
              current_package_rev: nextPkgRev,
            });
          }

          if (ext.package_blob_key && ext.package_blob_key !== newBlobKey) {
            ctx.waitUntil(deleteBlob(env, ext.package_blob_key));
          }

          ctx.waitUntil(
            notifyUserHub(env, caller.id, {
              event: { kind: "personal-changed", what: "extension" },
              excludeDeviceId: caller.deviceId,
            })
          );

          return jsonResponse({
            package_rev: nextPkgRev,
            size: written.size,
            updated_at: caller.now,
          });
        }
      }
    }
  }

  return errorResponse(404, "not_found", "unknown personal sync route");
}

function formatManagedUser(row) {
  const expiresAt = row.expires_at !== null && row.expires_at !== undefined && Number(row.expires_at) > 0
    ? Number(row.expires_at)
    : null;
  const planTier = normalizePlanTier(row.plan_tier, expiresAt);
  const rules = parseRules(row.rules_json, planTier);
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email ? row.email : null,
    phone: row.phone || "",
    company: row.company || "",
    plan_tier: planTier,
    rules,
    active: Boolean(row.active),
    expires_at: expiresAt,
    started_at: row.started_at !== null && row.started_at !== undefined && Number(row.started_at) > 0
      ? Number(row.started_at)
      : row.created_at,
    max_profiles: Number(row.max_profiles || 0),
    max_devices: Number(row.max_devices || 0),
    note: row.note || "",
    created_at: row.created_at,
    epoch: row.epoch || 1,
    last_seen_at: row.last_seen_at ?? null,
    has_password: true,
    profile_count: Number(row.profile_count || 0),
    device_count: Number(row.device_count || 0),
    proxy_count: Number(row.proxy_count || 0),
    folder_count: Number(row.folder_count || 0),
    tag_count: Number(row.tag_count || 0),
    bookmark_count: Number(row.bookmark_count || 0),
    automation_count: Number(row.automation_count || 0),
    extension_count: Number(row.extension_count || 0),
    storage_bytes: Number(row.storage_bytes || 0),
    open_lease_count: Number(row.open_lease_count || 0),
    last_sync_at: row.last_sync_at ?? null,
    grants: [],
  };
}

async function checkIdentAvailable(db, meta, identNorm, excludeUserId) {
  if (!identNorm) return null;
  const adminUserNorm = (meta.get("admin_username_norm") || "admin").toLowerCase();
  const adminEmailNorm = (meta.get("admin_email_norm") || "").toLowerCase();
  if (identNorm === "admin" || identNorm === adminUserNorm || (adminEmailNorm && identNorm === adminEmailNorm)) {
    return "reserved";
  }
  const existing = excludeUserId
    ? await db
        .prepare("SELECT id, username_norm, email_norm FROM users WHERE (username_norm = ? OR email_norm = ?) AND id != ? LIMIT 1")
        .bind(identNorm, identNorm, excludeUserId)
        .first()
    : await db
        .prepare("SELECT id, username_norm, email_norm FROM users WHERE username_norm = ? OR email_norm = ? LIMIT 1")
        .bind(identNorm, identNorm)
        .first();
  return existing ? "taken" : null;
}

async function handleAdmin(request, url, env, meta, caller, ctx) {
  if (!caller.admin) {
    return errorResponse(403, "forbidden", "only the server admin can manage user accounts");
  }

  const parts = url.pathname.slice(6).split("/").filter(Boolean);
  const method = request.method;

  if (parts.length === 1 && parts[0] === "account") {
    if (method === "GET") {
      const adminEmail = meta.get("admin_email") || "";
      const googleClientId = meta.get("google_client_id") || env.GOOGLE_CLIENT_ID || "";
      const hasGoogleSecret = Boolean(meta.get("google_client_secret") || env.GOOGLE_CLIENT_SECRET);
      return jsonResponse({
        username: meta.get("admin_username") || "admin",
        email: adminEmail ? adminEmail : null,
        has_password: true,
        google_client_id: googleClientId,
        has_google_secret: hasGoogleSecret,
      });
    }

    if (method === "PATCH") {
      let body;
      try {
        body = await request.json();
      } catch {
        return errorResponse(400, "bad_request", "invalid JSON body");
      }

      let nextUsername = meta.get("admin_username") || "admin";
      let nextEmail = meta.get("admin_email") || "";

      if (typeof body?.username === "string" && body.username.trim()) {
        const parsed = validateUsername(body.username);
        if (!parsed) {
          return errorResponse(400, "bad_request", "username must be 2-64 characters");
        }
        const collision = await env.DB.prepare(
          "SELECT 1 FROM users WHERE username_norm = ? OR email_norm = ? LIMIT 1"
        )
          .bind(parsed.norm, parsed.norm)
          .first();
        if (collision) {
          return errorResponse(409, "username_taken", "that username is already taken");
        }
        nextUsername = parsed.username;
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_username', ?)").bind(parsed.username),
          env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_username_norm', ?)").bind(parsed.norm),
        ]);
      }

      if (body?.email !== undefined) {
        const parsedEmail = validateEmail(body.email);
        if (!parsedEmail) {
          return errorResponse(400, "bad_request", "invalid email address");
        }
        if (!parsedEmail.empty) {
          const collision = await env.DB.prepare(
            "SELECT 1 FROM users WHERE username_norm = ? OR email_norm = ? LIMIT 1"
          )
            .bind(parsedEmail.norm, parsedEmail.norm)
            .first();
          if (collision) {
            return errorResponse(409, "email_taken", "that email is already used by another account");
          }
        }
        nextEmail = parsedEmail.email;
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_email', ?)").bind(parsedEmail.email),
          env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_email_norm', ?)").bind(parsedEmail.norm || ""),
        ]);
      }

      let rotatedToken = undefined;
      if (typeof body?.new_password === "string" && body.new_password.length > 0) {
        if (body.new_password.length < 6) {
          return errorResponse(400, "bad_request", "a password must be at least 6 characters");
        }
        const newHash = await hashPassword(body.new_password);
        const nextEpoch = caller.epoch + 1;
        rotatedToken = "lpb_" + randomHex(32);
        const newTokenHash = await sha256Hex(rotatedToken);
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_password_hash', ?)").bind(newHash),
          env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('admin_epoch', ?)").bind(String(nextEpoch)),
          env.DB.prepare(
            "INSERT INTO user_sessions (token_hash, user_id, is_admin, epoch, device_id, device_name, created_at, last_seen_at) " +
              "VALUES (?, ?, 1, ?, ?, ?, ?, ?)"
          ).bind(newTokenHash, ADMIN_ID, nextEpoch, caller.deviceId, caller.deviceName, caller.now, caller.now),
        ]);
        ctx.waitUntil(
          notifyUserHub(env, ADMIN_ID, {
            event: { kind: "token-replaced" },
            excludeTokenHash: newTokenHash,
            closeMatched: true,
          })
        );
      }

      if (typeof body?.google_client_id === "string") {
        const cid = body.google_client_id.trim();
        await env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('google_client_id', ?)")
          .bind(cid)
          .run();
        meta.set("google_client_id", cid);
      }
      if (typeof body?.google_client_secret === "string" && body.google_client_secret.trim().length > 0) {
        const csec = body.google_client_secret.trim();
        if (csec === "__CLEAR__") {
          await env.DB.prepare("DELETE FROM meta WHERE key = 'google_client_secret'").run();
          meta.delete("google_client_secret");
        } else {
          await env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('google_client_secret', ?)")
            .bind(csec)
            .run();
          meta.set("google_client_secret", csec);
        }
      }

      return jsonResponse({
        username: nextUsername,
        email: nextEmail ? nextEmail : null,
        has_password: true,
        google_client_id: meta.get("google_client_id") || env.GOOGLE_CLIENT_ID || "",
        has_google_secret: Boolean(meta.get("google_client_secret") || env.GOOGLE_CLIENT_SECRET),
        ...(rotatedToken ? { token: rotatedToken } : {}),
      });
    }
  }

  if (parts.length === 1 && parts[0] === "overview" && method === "GET") {
    const now = caller.now;
    const [
      userRows,
      profAgg,
      proxyAgg,
      folderAgg,
      itemAgg,
      leaseAgg,
      sessAgg,
      recentSessions,
      adminOwnProf,
    ] = await env.DB.batch([
      env.DB.prepare("SELECT active, expires_at, created_at, last_seen_at, plan_tier FROM users"),
      env.DB.prepare("SELECT COUNT(*) AS cnt, COALESCE(SUM(session_size), 0) AS bytes, MAX(updated_at) AS last_sync FROM profiles WHERE user_id != ?").bind(ADMIN_ID),
      env.DB.prepare("SELECT COUNT(*) AS cnt FROM proxies WHERE user_id != ?").bind(ADMIN_ID),
      env.DB.prepare("SELECT COUNT(*) AS cnt FROM folders WHERE user_id != ?").bind(ADMIN_ID),
      env.DB.prepare("SELECT kind, COUNT(*) AS cnt, COALESCE(SUM(package_size), 0) AS bytes FROM items WHERE user_id != ? GROUP BY kind").bind(ADMIN_ID),
      env.DB.prepare("SELECT COUNT(*) AS cnt FROM leases WHERE expires_at > ?").bind(now),
      env.DB.prepare(
        "SELECT COUNT(*) AS sess_cnt, COUNT(DISTINCT CASE WHEN s.device_id != '' THEN s.user_id || ':' || s.device_id ELSE s.token_hash END) AS dev_cnt " +
          "FROM user_sessions s JOIN users u ON u.id = s.user_id AND u.epoch = s.epoch WHERE s.is_admin = 0"
      ),
      env.DB.prepare(
        "SELECT substr(s.token_hash, 1, 16) AS session_id, s.user_id, u.name AS user_name, u.username, s.device_id, s.device_name, s.created_at, s.last_seen_at " +
          "FROM user_sessions s JOIN users u ON u.id = s.user_id AND u.epoch = s.epoch " +
          "WHERE s.is_admin = 0 ORDER BY s.last_seen_at DESC LIMIT 10"
      ),
      env.DB.prepare("SELECT COUNT(*) AS cnt, COALESCE(SUM(session_size), 0) AS bytes FROM profiles WHERE user_id = ?").bind(ADMIN_ID),
    ]);

    let activeCount = 0;
    let soonCount = 0;
    let expiredCount = 0;
    let disabledCount = 0;
    let active24h = 0;
    let active7d = 0;
    let created7d = 0;
    const planCounts = { trial: 0, starter: 0, pro: 0, business: 0, vip: 0, lifetime: 0 };
    const allUsers = userRows.results || [];
    for (const u of allUsers) {
      const pTier = normalizePlanTier(u.plan_tier, u.expires_at);
      planCounts[pTier] = (planCounts[pTier] || 0) + 1;
      if (!u.active) {
        disabledCount++;
      } else if (u.expires_at && now >= Number(u.expires_at)) {
        expiredCount++;
      } else {
        activeCount++;
        if (u.expires_at && Number(u.expires_at) - now <= 7 * 86400) soonCount++;
      }
      if (u.last_seen_at && now - Number(u.last_seen_at) <= 86400) active24h++;
      if (u.last_seen_at && now - Number(u.last_seen_at) <= 7 * 86400) active7d++;
      if (u.created_at && now - Number(u.created_at) <= 7 * 86400) created7d++;
    }

    const itemCounts = { tag: 0, bookmark: 0, automation: 0, extension: 0, sync: 0 };
    let pkgBytes = 0;
    for (const row of itemAgg.results || []) {
      itemCounts[row.kind] = Number(row.cnt || 0);
      pkgBytes += Number(row.bytes || 0);
    }

    const pRow = (profAgg.results || [])[0] || {};
    const prRow = (proxyAgg.results || [])[0] || {};
    const fRow = (folderAgg.results || [])[0] || {};
    const lRow = (leaseAgg.results || [])[0] || {};
    const sRow = (sessAgg.results || [])[0] || {};
    const aRow = (adminOwnProf.results || [])[0] || {};

    return jsonResponse({
      server: {
        id: meta.get("team_id") || "lpbrowser-cloud",
        name: meta.get("team_name") || "LPBrowser Cloud",
        time: now,
        admin_username: meta.get("admin_username") || "admin",
        admin_email: meta.get("admin_email") || null,
        admin_profile_count: Number(aRow.cnt || 0),
        admin_storage_bytes: Number(aRow.bytes || 0),
      },
      users: {
        total: allUsers.length,
        active: activeCount,
        expiring_soon: soonCount,
        expired: expiredCount,
        disabled: disabledCount,
        active_24h: active24h,
        active_7d: active7d,
        created_7d: created7d,
        plans: planCounts,
      },
      resources: {
        profiles: Number(pRow.cnt || 0),
        proxies: Number(prRow.cnt || 0),
        folders: Number(fRow.cnt || 0),
        tags: itemCounts.tag,
        bookmarks: itemCounts.bookmark,
        automation: itemCounts.automation,
        extensions: itemCounts.extension,
        storage_bytes: Number(pRow.bytes || 0) + pkgBytes,
        active_sessions: Number(sRow.sess_cnt || 0),
        active_devices: Number(sRow.dev_cnt || 0),
        open_leases: Number(lRow.cnt || 0),
        last_sync_at: pRow.last_sync ?? null,
      },
      recent_sessions: (recentSessions.results || []).map((r) => ({
        session_id: r.session_id,
        user_id: r.user_id,
        user_name: r.user_name,
        username: r.username,
        device_id: r.device_id || "",
        device_name: r.device_name || "LPBrowser PC",
        created_at: r.created_at,
        last_seen_at: r.last_seen_at,
      })),
    });
  }

  const selectUserSql =
    "SELECT u.id, u.name, u.username, u.email, u.phone, u.company, u.plan_tier, u.rules_json, " +
    "u.active, u.expires_at, u.started_at, u.max_profiles, u.max_devices, u.note, " +
    "u.created_at, u.epoch, u.last_seen_at, " +
    "COALESCE(p.cnt, 0) AS profile_count, " +
    "COALESCE(p.sess_bytes, 0) + COALESCE(it.pkg_bytes, 0) AS storage_bytes, " +
    "p.last_sync_at AS last_sync_at, " +
    "COALESCE(d.dcnt, 0) AS device_count, " +
    "COALESCE(pr.cnt, 0) AS proxy_count, " +
    "COALESCE(f.cnt, 0) AS folder_count, " +
    "COALESCE(it.tag_cnt, 0) AS tag_count, " +
    "COALESCE(it.bm_cnt, 0) AS bookmark_count, " +
    "COALESCE(it.auto_cnt, 0) AS automation_count, " +
    "COALESCE(it.ext_cnt, 0) AS extension_count, " +
    "COALESCE(ls.lcnt, 0) AS open_lease_count " +
    "FROM users u " +
    "LEFT JOIN (SELECT user_id, COUNT(*) AS cnt, COALESCE(SUM(session_size), 0) AS sess_bytes, MAX(updated_at) AS last_sync_at FROM profiles GROUP BY user_id) p ON p.user_id = u.id " +
    "LEFT JOIN (SELECT s.user_id, s.epoch, COUNT(DISTINCT CASE WHEN s.device_id != '' THEN s.device_id ELSE s.token_hash END) AS dcnt FROM user_sessions s GROUP BY s.user_id, s.epoch) d ON d.user_id = u.id AND d.epoch = u.epoch " +
    "LEFT JOIN (SELECT user_id, COUNT(*) AS cnt FROM proxies GROUP BY user_id) pr ON pr.user_id = u.id " +
    "LEFT JOIN (SELECT user_id, COUNT(*) AS cnt FROM folders GROUP BY user_id) f ON f.user_id = u.id " +
    "LEFT JOIN (SELECT user_id, " +
      "SUM(CASE WHEN kind = 'tag' THEN 1 ELSE 0 END) AS tag_cnt, " +
      "SUM(CASE WHEN kind = 'bookmark' THEN 1 ELSE 0 END) AS bm_cnt, " +
      "SUM(CASE WHEN kind = 'automation' THEN 1 ELSE 0 END) AS auto_cnt, " +
      "SUM(CASE WHEN kind = 'extension' THEN 1 ELSE 0 END) AS ext_cnt, " +
      "COALESCE(SUM(package_size), 0) AS pkg_bytes " +
      "FROM items GROUP BY user_id) it ON it.user_id = u.id " +
    "LEFT JOIN (SELECT user_id, COUNT(*) AS lcnt FROM leases WHERE expires_at > ? GROUP BY user_id) ls ON ls.user_id = u.id ";

  if (parts.length >= 1 && (parts[0] === "users" || parts[0] === "members")) {
    if (parts.length === 1 && method === "GET") {
      const res = await env.DB.prepare(selectUserSql + "ORDER BY u.created_at DESC").bind(caller.now).all();
      return jsonResponse((res.results || []).map(formatManagedUser));
    }

    if (parts.length === 1 && method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return errorResponse(400, "bad_request", "invalid JSON body");
      }

      const parsedEmail = validateEmail(body?.email);
      if (!parsedEmail) {
        return errorResponse(400, "bad_request", "invalid email address");
      }

      let rawUsername = typeof body?.username === "string" ? body.username.trim() : "";
      if (!rawUsername && !parsedEmail.empty) {
        // Allow creating an account with email only: use email (or prefix) as username
        rawUsername = parsedEmail.email;
      }
      const parsedUser = validateUsername(rawUsername);
      if (!parsedUser) {
        return errorResponse(400, "bad_request", "username or valid email is required");
      }

      const password = typeof body?.password === "string" ? body.password : "";
      if (password.length < 6) {
        return errorResponse(400, "bad_request", "a password must be at least 6 characters");
      }

      if (await checkIdentAvailable(env.DB, meta, parsedUser.norm, null)) {
        return errorResponse(409, "username_taken", "that username is already taken");
      }
      if (!parsedEmail.empty && parsedEmail.norm !== parsedUser.norm) {
        if (await checkIdentAvailable(env.DB, meta, parsedEmail.norm, null)) {
          return errorResponse(409, "email_taken", "that email is already used by another account");
        }
      }

      const displayName =
        typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : parsedUser.username;
      const expiresAt =
        typeof body?.expires_at === "number" && body.expires_at > 0 ? Math.floor(body.expires_at) : null;
      const maxProfiles =
        typeof body?.max_profiles === "number" && body.max_profiles > 0 ? Math.floor(body.max_profiles) : 0;
      const maxDevices =
        typeof body?.max_devices === "number" && body.max_devices > 0 ? Math.floor(body.max_devices) : 0;
      const planTier = normalizePlanTier(body?.plan_tier, expiresAt);
      const rulesObj = normalizeRulesInput(body?.rules, defaultRulesForPlan(planTier));
      const phone = typeof body?.phone === "string" ? body.phone.trim().slice(0, 60) : "";
      const company = typeof body?.company === "string" ? body.company.trim().slice(0, 100) : "";
      const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : "";

      const userId = "usr_" + randomHex(8);
      const passHash = await hashPassword(password);
      await env.DB.prepare(
        "INSERT INTO users (id, name, username, username_norm, email, email_norm, password_hash, active, expires_at, started_at, max_profiles, max_devices, plan_tier, rules_json, phone, company, note, created_at, epoch) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)"
      )
        .bind(
          userId,
          displayName,
          parsedUser.username,
          parsedUser.norm,
          parsedEmail.email,
          parsedEmail.norm,
          passHash,
          expiresAt,
          caller.now,
          maxProfiles,
          maxDevices,
          planTier,
          JSON.stringify(rulesObj),
          phone,
          company,
          note,
          caller.now
        )
        .run();

      const createdRow = await env.DB.prepare(selectUserSql + "WHERE u.id = ?").bind(caller.now, userId).first();
      return jsonResponse(
        {
          ...formatManagedUser(createdRow),
          token: "lpb_" + randomHex(24),
        },
        201
      );
    }

    if (parts.length >= 2) {
      const userId = decodeSeg(parts[1]);
      if (!userId) return errorResponse(400, "bad_request", "invalid user id");

      const fetchOne = async () =>
        env.DB.prepare(selectUserSql + "WHERE u.id = ?").bind(caller.now, userId).first();

      if (parts.length === 3 && parts[2] === "details" && method === "GET") {
        const userRow = await fetchOne();
        if (!userRow) return errorResponse(404, "not_found", "user account not found");

        const [sessRes, profRes, leaseRes, proxyRes, folderRes, extRes] = await env.DB.batch([
          env.DB.prepare(
            "SELECT substr(token_hash, 1, 16) AS session_id, device_id, device_name, created_at, last_seen_at " +
              "FROM user_sessions WHERE user_id = ? AND epoch = ? ORDER BY last_seen_at DESC LIMIT 50"
          ).bind(userId, userRow.epoch || 1),
          env.DB.prepare(
            "SELECT id, name, folder, revision, created_at, updated_at, session_rev, session_size, card_json " +
              "FROM profiles WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200"
          ).bind(userId),
          env.DB.prepare(
            "SELECT profile_id, device_id, device_name, acquired_at, expires_at " +
              "FROM leases WHERE user_id = ? AND expires_at > ?"
          ).bind(userId, caller.now),
          env.DB.prepare(
            "SELECT id, name, kind, country, updated_at FROM proxies WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100"
          ).bind(userId),
          env.DB.prepare(
            "SELECT name, color, updated_at FROM folders WHERE user_id = ? ORDER BY name ASC LIMIT 100"
          ).bind(userId),
          env.DB.prepare(
            "SELECT id, name, package_rev, package_size, updated_at FROM items WHERE user_id = ? AND kind = 'extension' ORDER BY updated_at DESC LIMIT 100"
          ).bind(userId),
        ]);

        const leaseMap = new Map();
        for (const l of leaseRes.results || []) {
          leaseMap.set(l.profile_id, {
            device_id: l.device_id,
            device_name: l.device_name || "LPBrowser PC",
            acquired_at: l.acquired_at,
            expires_at: l.expires_at,
          });
        }

        const profiles = (profRes.results || []).map((p) => {
          const card = parseCard(p.card_json);
          return {
            id: p.id,
            name: p.name,
            folder: p.folder || "",
            revision: p.revision || 1,
            created_at: p.created_at ?? null,
            updated_at: p.updated_at,
            session_rev: p.session_rev || 0,
            session_size: Number(p.session_size || 0),
            has_proxy: Boolean(card.proxy_id),
            tags: card.tags || [],
            open_on: leaseMap.get(p.id) || null,
          };
        });

        const sessions = (sessRes.results || []).map((s) => ({
          session_id: s.session_id,
          device_id: s.device_id || "",
          device_name: s.device_name || "LPBrowser PC",
          created_at: s.created_at,
          last_seen_at: s.last_seen_at,
        }));

        return jsonResponse({
          user: formatManagedUser(userRow),
          sessions,
          profiles,
          proxies: (proxyRes.results || []).map((pr) => ({
            id: pr.id,
            name: pr.name,
            kind: pr.kind || "socks5",
            country: pr.country || "",
            updated_at: pr.updated_at,
          })),
          folders: (folderRes.results || []).map((f) => ({
            name: f.name,
            color: f.color || "",
            updated_at: f.updated_at,
          })),
          extensions: (extRes.results || []).map((ex) => ({
            id: ex.id,
            name: ex.name || ex.id,
            package_rev: ex.package_rev || 0,
            package_size: Number(ex.package_size || 0),
            updated_at: ex.updated_at,
          })),
          server_time: caller.now,
        });
      }

      if (parts.length === 4 && parts[2] === "sessions" && method === "DELETE") {
        const sessionPrefix = decodeSeg(parts[3]);
        if (!sessionPrefix || sessionPrefix.length < 8) {
          return errorResponse(400, "bad_request", "invalid session id");
        }
        const target = await env.DB.prepare(
          "SELECT token_hash, device_id FROM user_sessions WHERE user_id = ? AND substr(token_hash, 1, 16) = ? LIMIT 1"
        )
          .bind(userId, sessionPrefix)
          .first();
        if (!target) {
          return errorResponse(404, "not_found", "session not found");
        }
        await env.DB.prepare("DELETE FROM user_sessions WHERE token_hash = ?")
          .bind(target.token_hash)
          .run();
        if (target.device_id) {
          const remaining = await env.DB.prepare(
            "SELECT 1 FROM user_sessions WHERE user_id = ? AND device_id = ? LIMIT 1"
          )
            .bind(userId, target.device_id)
            .first();
          if (!remaining) {
            await env.DB.prepare("DELETE FROM leases WHERE user_id = ? AND device_id = ?")
              .bind(userId, target.device_id)
              .run();
          }
        }
        ctx.waitUntil(
          notifyUserHub(env, userId, {
            event: { kind: "token-replaced" },
            onlyTokenHash: target.token_hash,
            closeMatched: true,
          })
        );
        return new Response(null, { status: 204 });
      }

      if (parts.length === 3 && parts[2] === "credentials" && method === "PUT") {
        const current = await env.DB.prepare(
          "SELECT id, name, username, username_norm, email, email_norm, phone, company, plan_tier, rules_json, password_hash, expires_at, started_at, max_profiles, max_devices, note, epoch, created_at FROM users WHERE id = ?"
        )
          .bind(userId)
          .first();
        if (!current) return errorResponse(404, "not_found", "user account not found");

        let body;
        try {
          body = await request.json();
        } catch {
          return errorResponse(400, "bad_request", "invalid JSON body");
        }

        let nextName = current.name;
        if (typeof body?.name === "string" && body.name.trim()) {
          nextName = body.name.trim().slice(0, 80);
        }

        let nextUsername = current.username;
        let nextNorm = current.username_norm;
        if (typeof body?.username === "string" && body.username.trim()) {
          const parsed = validateUsername(body.username);
          if (!parsed) {
            return errorResponse(400, "bad_request", "username must be 2-64 characters");
          }
          if (parsed.norm !== current.username_norm) {
            if (await checkIdentAvailable(env.DB, meta, parsed.norm, userId)) {
              return errorResponse(409, "username_taken", "that username is already taken");
            }
          }
          nextUsername = parsed.username;
          nextNorm = parsed.norm;
        }

        let nextEmail = current.email || "";
        let nextEmailNorm = current.email_norm || null;
        if (body?.email !== undefined) {
          const parsedEmail = validateEmail(body.email);
          if (!parsedEmail) {
            return errorResponse(400, "bad_request", "invalid email address");
          }
          if (!parsedEmail.empty && parsedEmail.norm !== nextNorm) {
            if (await checkIdentAvailable(env.DB, meta, parsedEmail.norm, userId)) {
              return errorResponse(409, "email_taken", "that email is already used by another account");
            }
          }
          nextEmail = parsedEmail.email;
          nextEmailNorm = parsedEmail.norm;
        }

        let nextExpiresAt = current.expires_at ?? null;
        let nextStartedAt = current.started_at || current.created_at || caller.now;
        if (body?.expires_at !== undefined) {
          const wasExpired = isExpired(current.expires_at, caller.now);
          nextExpiresAt =
            typeof body.expires_at === "number" && body.expires_at > 0
              ? Math.floor(body.expires_at)
              : null;
          if (wasExpired && nextExpiresAt && nextExpiresAt > caller.now) {
            nextStartedAt = caller.now;
          }
        }

        let nextMaxProfiles = Number(current.max_profiles || 0);
        if (body?.max_profiles !== undefined && body.max_profiles !== null) {
          nextMaxProfiles =
            typeof body.max_profiles === "number" && body.max_profiles > 0
              ? Math.floor(body.max_profiles)
              : 0;
        }

        let nextMaxDevices = Number(current.max_devices || 0);
        if (body?.max_devices !== undefined && body.max_devices !== null) {
          nextMaxDevices =
            typeof body.max_devices === "number" && body.max_devices > 0
              ? Math.floor(body.max_devices)
              : 0;
        }

        const currentPlan = normalizePlanTier(current.plan_tier, current.expires_at);
        const nextPlanTier =
          typeof body?.plan_tier === "string" && ALLOWED_PLANS.has(body.plan_tier.trim().toLowerCase())
            ? body.plan_tier.trim().toLowerCase()
            : currentPlan;

        const currentRules = parseRules(current.rules_json, currentPlan);
        const nextRules = body?.rules ? normalizeRulesInput(body.rules, currentRules) : currentRules;

        let nextPhone = current.phone || "";
        if (typeof body?.phone === "string") {
          nextPhone = body.phone.trim().slice(0, 60);
        }

        let nextCompany = current.company || "";
        if (typeof body?.company === "string") {
          nextCompany = body.company.trim().slice(0, 100);
        }

        let nextNote = current.note || "";
        if (typeof body?.note === "string") {
          nextNote = body.note.trim().slice(0, 300);
        }

        let nextPassHash = current.password_hash;
        let nextEpoch = current.epoch;
        let sessionRevoked = Boolean(body?.revoke_sessions);

        if (typeof body?.password === "string" && body.password.length > 0) {
          if (body.password.length < 6) {
            return errorResponse(400, "bad_request", "a password must be at least 6 characters");
          }
          nextPassHash = await hashPassword(body.password);
          sessionRevoked = true;
        }
        if (sessionRevoked) {
          nextEpoch = current.epoch + 1;
        }

        await env.DB.prepare(
          "UPDATE users SET name = ?, username = ?, username_norm = ?, email = ?, email_norm = ?, " +
            "phone = ?, company = ?, plan_tier = ?, rules_json = ?, password_hash = ?, expires_at = ?, " +
            "started_at = ?, max_profiles = ?, max_devices = ?, note = ?, epoch = ? WHERE id = ?"
        )
          .bind(
            nextName,
            nextUsername,
            nextNorm,
            nextEmail,
            nextEmailNorm,
            nextPhone,
            nextCompany,
            nextPlanTier,
            JSON.stringify(nextRules),
            nextPassHash,
            nextExpiresAt,
            nextStartedAt,
            nextMaxProfiles,
            nextMaxDevices,
            nextNote,
            nextEpoch,
            userId
          )
          .run();

        if (sessionRevoked) {
          ctx.waitUntil(
            notifyUserHub(env, userId, {
              event: { kind: "token-replaced" },
              closeMatched: true,
            })
          );
        } else if (isExpired(nextExpiresAt, caller.now)) {
          await env.DB.prepare("DELETE FROM leases WHERE user_id = ?").bind(userId).run();
          ctx.waitUntil(
            notifyUserHub(env, userId, {
              event: { kind: "revoked" },
              closeMatched: true,
            })
          );
        }

        const updated = await fetchOne();
        return jsonResponse(formatManagedUser(updated));
      }

      if (parts.length === 2 && method === "PATCH") {
        const current = await fetchOne();
        if (!current) return errorResponse(404, "not_found", "user account not found");

        let body;
        try {
          body = await request.json();
        } catch {
          return errorResponse(400, "bad_request", "invalid JSON body");
        }
        const active = Boolean(body?.active);
        await env.DB.prepare("UPDATE users SET active = ? WHERE id = ?")
          .bind(active ? 1 : 0, userId)
          .run();

        if (!active) {
          await env.DB.prepare("DELETE FROM leases WHERE user_id = ?").bind(userId).run();
          ctx.waitUntil(
            notifyUserHub(env, userId, {
              event: { kind: "revoked" },
              closeMatched: true,
            })
          );
        }

        const updated = await fetchOne();
        return jsonResponse(formatManagedUser(updated));
      }

      if (parts.length === 2 && method === "DELETE") {
        const current = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first();
        if (!current) return errorResponse(404, "not_found", "user account not found");

        const [profBlobs, itemBlobs] = await env.DB.batch([
          env.DB.prepare("SELECT session_blob_key FROM profiles WHERE user_id = ? AND session_blob_key != ''").bind(userId),
          env.DB.prepare("SELECT package_blob_key FROM items WHERE user_id = ? AND package_blob_key != ''").bind(userId),
        ]);

        await env.DB.batch([
          env.DB.prepare("DELETE FROM leases WHERE user_id = ?").bind(userId),
          env.DB.prepare("DELETE FROM profiles WHERE user_id = ?").bind(userId),
          env.DB.prepare("DELETE FROM proxies WHERE user_id = ?").bind(userId),
          env.DB.prepare("DELETE FROM folders WHERE user_id = ?").bind(userId),
          env.DB.prepare("DELETE FROM items WHERE user_id = ?").bind(userId),
          env.DB.prepare("DELETE FROM user_sessions WHERE user_id = ?").bind(userId),
          env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId),
        ]);

        const keys = [
          ...(profBlobs.results || []).map((r) => r.session_blob_key),
          ...(itemBlobs.results || []).map((r) => r.package_blob_key),
        ].filter(Boolean);

        ctx.waitUntil(
          Promise.all([
            notifyUserHub(env, userId, { event: { kind: "revoked" }, closeMatched: true }),
            ...keys.map((k) => deleteBlob(env, k)),
          ])
        );

        return new Response(null, { status: 204 });
      }
    }
  }

  return errorResponse(404, "not_found", "unknown admin route");
}

export class UserHubDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426 });
      }
      const tokenHash = request.headers.get("x-token-hash") || "";
      const deviceId = request.headers.get("x-device-id") || "";
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, ["tok:" + tokenHash, "dev:" + deviceId]);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/broadcast" && request.method === "POST") {
      const payload = await request.json();
      const text = JSON.stringify(payload.event);
      const excludeDev = payload.excludeDeviceId ? "dev:" + payload.excludeDeviceId : null;
      const excludeTok = payload.excludeTokenHash ? "tok:" + payload.excludeTokenHash : null;
      const onlyTok = payload.onlyTokenHash ? "tok:" + payload.onlyTokenHash : null;

      for (const ws of this.ctx.getWebSockets()) {
        const tags = this.ctx.getTags(ws);
        if (onlyTok && !tags.includes(onlyTok)) {
          continue;
        }
        if (excludeDev && payload.excludeDeviceId && tags.includes(excludeDev)) {
          continue;
        }
        if (excludeTok && tags.includes(excludeTok)) {
          continue;
        }
        try {
          ws.send(text);
          if (payload.closeMatched) {
            ws.close(1000, payload.event?.kind || "closed");
          }
        } catch {}
      }
      return jsonResponse({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(_ws, _message) {}

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {}
  }
}

export class BlobStoreDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id = 1), total_size INTEGER NOT NULL, chunk_count INTEGER NOT NULL); " +
        "CREATE TABLE IF NOT EXISTS chunks (seq INTEGER PRIMARY KEY, data BLOB NOT NULL);"
    );
  }

  async fetch(request) {
    const method = request.method;

    if (method === "PUT") {
      const maxBytes = Number(request.headers.get("x-max-bytes") || String(SESSION_MAX_BYTES));
      this.sql.exec("DELETE FROM chunks; DELETE FROM meta;");

      let totalSize = 0;
      let seq = 0;

      if (request.body) {
        const reader = request.body.getReader();
        let buffer = new Uint8Array(BLOB_CHUNK_BYTES);
        let offset = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          totalSize += value.byteLength;
          if (totalSize > maxBytes) {
            this.sql.exec("DELETE FROM chunks; DELETE FROM meta;");
            return jsonResponse(
              { error: "payload exceeds " + (maxBytes >> 20) + " MB", code: "too_large" },
              413
            );
          }

          let pos = 0;
          while (pos < value.byteLength) {
            const space = BLOB_CHUNK_BYTES - offset;
            const take = Math.min(space, value.byteLength - pos);
            buffer.set(value.subarray(pos, pos + take), offset);
            offset += take;
            pos += take;

            if (offset === BLOB_CHUNK_BYTES) {
              this.sql.exec("INSERT INTO chunks (seq, data) VALUES (?, ?)", seq++, buffer.slice(0, offset).buffer);
              offset = 0;
            }
          }
        }

        if (offset > 0) {
          this.sql.exec("INSERT INTO chunks (seq, data) VALUES (?, ?)", seq++, buffer.slice(0, offset).buffer);
        }
      }

      this.sql.exec(
        "INSERT OR REPLACE INTO meta (id, total_size, chunk_count) VALUES (1, ?, ?)",
        totalSize,
        seq
      );
      return jsonResponse({ size: totalSize, chunks: seq });
    }

    if (method === "GET") {
      const rows = this.sql.exec("SELECT total_size, chunk_count FROM meta WHERE id = 1").toArray();
      if (rows.length === 0) {
        return new Response("Not found", { status: 404 });
      }
      const totalSize = Number(rows[0].total_size);
      const chunkCount = Number(rows[0].chunk_count);
      const sql = this.sql;
      let nextSeq = 0;

      const stream = new ReadableStream({
        pull(controller) {
          if (nextSeq >= chunkCount) {
            controller.close();
            return;
          }
          const chunkRows = sql.exec("SELECT data FROM chunks WHERE seq = ?", nextSeq++).toArray();
          if (chunkRows.length === 0) {
            controller.error(new Error("missing chunk " + (nextSeq - 1)));
            return;
          }
          const raw = chunkRows[0].data;
          const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
          controller.enqueue(bytes);
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(totalSize),
          "x-blob-size": String(totalSize),
        },
      });
    }

    if (method === "DELETE") {
      await this.ctx.storage.deleteAll();
      return new Response(null, { status: 204 });
    }

    return new Response("Method not allowed", { status: 405 });
  }
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;

      if ((path === "/favicon.png" || path === "/favicon.ico") && method === "GET") {
        return serveBrandIcon();
      }

      if (path === "/hero-visual.jpg" && method === "GET") {
        return serveHeroVisual();
      }

      if ((path === "/og-image.jpg" || path === "/og-image.png") && method === "GET") {
        return serveOgImage();
      }

      if (path === "/robots.txt" && method === "GET") {
        return new Response("User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /me\nDisallow: /auth/\n", {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" },
        });
      }

      if (path === "/site.webmanifest" && method === "GET") {
        return new Response(
          JSON.stringify({
            name: "LPBrowser Cloud — Quản lý Hồ sơ & Bản quyền Key",
            short_name: "LPBrowser Cloud",
            description: "Hệ thống quản lý người dùng, cấp mã Key và đồng bộ hồ sơ trình duyệt LPBrowser đám mây tại browser.phamlam.io.vn.",
            start_url: "/",
            display: "standalone",
            background_color: "#0b1120",
            theme_color: "#0284c7",
            lang: "vi",
            icons: [{ src: "/favicon.png?v=2", sizes: "128x128", type: "image/png" }],
          }),
          {
            status: 200,
            headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=86400" },
          }
        );
      }

      if ((path === "/" || path === "/admin" || path === "/login") && method === "GET") {
        return serveAdminPortalHtml();
      }

      if (path === "/health" && method === "GET") {
        const meta = await ensureBootstrap(env);
        return jsonResponse({
          status: "ok",
          mode: "cloudflare",
          team: meta.get("team_id") || "lpbrowser-cloud",
          name: meta.get("team_name") || "LPBrowser Cloud",
        });
      }

      if (path === "/auth/login" && method === "POST") {
        const meta = await ensureBootstrap(env);
        return handleLogin(request, env, meta);
      }

      const meta = await ensureBootstrap(env);
      const auth = await authenticate(request, env, meta);
      if (auth.err) return auth.err;
      const caller = auth.caller;

      if (path === "/live" && method === "GET") {
        if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
          return errorResponse(426, "bad_request", "WebSocket upgrade required");
        }
        const stub = env.USER_HUB.getByName(caller.id);
        const wsHeaders = new Headers(request.headers);
        wsHeaders.set("x-token-hash", caller.tokenHash);
        wsHeaders.set("x-device-id", caller.deviceId);
        return stub.fetch(new Request("https://hub.internal/ws", { method: "GET", headers: wsHeaders }));
      }

      if (path === "/me" && method === "GET") {
        let stats = null;
        if (!caller.admin) {
          const [profAgg, proxyAgg, folderAgg, itemAgg, devAgg, leaseAgg, userMeta] = await env.DB.batch([
            env.DB.prepare("SELECT COUNT(*) AS cnt, COALESCE(SUM(session_size), 0) AS bytes, MAX(updated_at) AS last_sync FROM profiles WHERE user_id = ?").bind(caller.id),
            env.DB.prepare("SELECT COUNT(*) AS cnt FROM proxies WHERE user_id = ?").bind(caller.id),
            env.DB.prepare("SELECT COUNT(*) AS cnt FROM folders WHERE user_id = ?").bind(caller.id),
            env.DB.prepare("SELECT COUNT(*) AS ext_cnt, COALESCE(SUM(package_size), 0) AS bytes FROM items WHERE user_id = ? AND kind = 'extension'").bind(caller.id),
            env.DB.prepare("SELECT COUNT(DISTINCT CASE WHEN device_id != '' THEN device_id ELSE token_hash END) AS dcnt FROM user_sessions WHERE user_id = ? AND epoch = ?").bind(caller.id, caller.epoch),
            env.DB.prepare("SELECT COUNT(*) AS lcnt FROM leases WHERE user_id = ? AND expires_at > ?").bind(caller.id, caller.now),
            env.DB.prepare("SELECT created_at, last_seen_at, note, plan_tier, rules_json, phone, company, max_devices, started_at FROM users WHERE id = ?").bind(caller.id),
          ]);
          const p = (profAgg.results || [])[0] || {};
          const pr = (proxyAgg.results || [])[0] || {};
          const f = (folderAgg.results || [])[0] || {};
          const it = (itemAgg.results || [])[0] || {};
          const d = (devAgg.results || [])[0] || {};
          const l = (leaseAgg.results || [])[0] || {};
          const um = (userMeta.results || [])[0] || {};
          const pTier = normalizePlanTier(um.plan_tier, caller.expiresAt);
          stats = {
            profile_count: Number(p.cnt || 0),
            proxy_count: Number(pr.cnt || 0),
            folder_count: Number(f.cnt || 0),
            extension_count: Number(it.ext_cnt || 0),
            device_count: Number(d.dcnt || 0),
            open_lease_count: Number(l.lcnt || 0),
            storage_bytes: Number(p.bytes || 0) + Number(it.bytes || 0),
            last_sync_at: p.last_sync ?? null,
            created_at: um.created_at ?? null,
            started_at: um.started_at ?? um.created_at ?? null,
            last_seen_at: um.last_seen_at ?? null,
            note: um.note || "",
            plan_tier: pTier,
            rules: parseRules(um.rules_json, pTier),
            phone: um.phone || "",
            company: um.company || "",
            max_devices: Number(um.max_devices || 0),
          };
        }
        return jsonResponse({
          team: {
            id: meta.get("team_id") || "lpbrowser-cloud",
            name: meta.get("team_name") || "LPBrowser Cloud",
          },
          member: caller.admin
            ? null
            : { id: caller.id, name: caller.name, username: caller.username, email: caller.email },
          admin: caller.admin,
          perm_key: NATIVE_HTTPS_KEY,
          account: {
            id: caller.id,
            username: caller.username,
            email: caller.email,
            name: caller.name,
            admin: caller.admin,
            expires_at: caller.expiresAt,
            max_profiles: caller.maxProfiles,
          },
          ...(stats ? { stats } : {}),
        });
      }

      if (path.startsWith("/oauth/google/")) {
        if (!caller.admin && caller.rules && caller.rules.cloud_sync === false) {
          return errorResponse(403, "rule_denied", "Tài khoản này chưa được bật quyền Đồng bộ đám mây");
        }
        const gClientId = (meta.get("google_client_id") || env.GOOGLE_CLIENT_ID || "").trim();
        const gClientSecret = (meta.get("google_client_secret") || env.GOOGLE_CLIENT_SECRET || "").trim();

        if (path === "/oauth/google/config" && method === "GET") {
          return jsonResponse({
            configured: gClientId.length > 0,
            client_id: gClientId,
          });
        }

        if (path === "/oauth/google/exchange" && method === "POST") {
          if (!gClientId) {
            return errorResponse(400, "oauth_not_configured", "Google OAuth Client ID chưa được cấu hình trên máy chủ");
          }
          let body;
          try { body = await request.json(); } catch { return errorResponse(400, "bad_request", "invalid JSON"); }
          const code = typeof body?.code === "string" ? body.code.trim() : "";
          const redirectUri = typeof body?.redirect_uri === "string" ? body.redirect_uri.trim() : "";
          const codeVerifier = typeof body?.code_verifier === "string" ? body.code_verifier.trim() : "";
          if (!code || !redirectUri) {
            return errorResponse(400, "bad_request", "missing code or redirect_uri");
          }
          const form = new URLSearchParams();
          form.set("client_id", gClientId);
          if (gClientSecret) form.set("client_secret", gClientSecret);
          form.set("code", code);
          form.set("redirect_uri", redirectUri);
          form.set("grant_type", "authorization_code");
          if (codeVerifier) form.set("code_verifier", codeVerifier);

          const gRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form.toString(),
          });
          const gJson = await gRes.json().catch(() => ({}));
          if (!gRes.ok) {
            return errorResponse(400, "oauth_exchange_failed", gJson.error_description || gJson.error || "Google token exchange failed");
          }
          return jsonResponse({
            access_token: gJson.access_token || "",
            refresh_token: gJson.refresh_token || "",
            expires_in: Number(gJson.expires_in || 3599),
            token_type: gJson.token_type || "Bearer",
            scope: gJson.scope || "",
          });
        }

        if (path === "/oauth/google/refresh" && method === "POST") {
          if (!gClientId) {
            return errorResponse(400, "oauth_not_configured", "Google OAuth Client ID chưa được cấu hình trên máy chủ");
          }
          let body;
          try { body = await request.json(); } catch { return errorResponse(400, "bad_request", "invalid JSON"); }
          const refreshToken = typeof body?.refresh_token === "string" ? body.refresh_token.trim() : "";
          if (!refreshToken) {
            return errorResponse(400, "bad_request", "missing refresh_token");
          }
          const form = new URLSearchParams();
          form.set("client_id", gClientId);
          if (gClientSecret) form.set("client_secret", gClientSecret);
          form.set("refresh_token", refreshToken);
          form.set("grant_type", "refresh_token");

          const gRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form.toString(),
          });
          const gJson = await gRes.json().catch(() => ({}));
          if (!gRes.ok) {
            return errorResponse(401, "oauth_refresh_failed", gJson.error_description || gJson.error || "Google token refresh failed");
          }
          return jsonResponse({
            access_token: gJson.access_token || "",
            expires_in: Number(gJson.expires_in || 3599),
            token_type: gJson.token_type || "Bearer",
          });
        }

        return errorResponse(404, "not_found", "oauth route not found");
      }

      if (path === "/me" || path.startsWith("/me/")) {
        return handleMe(request, url, env, caller, ctx);
      }

      if (path.startsWith("/admin/")) {
        return handleAdmin(request, url, env, meta, caller, ctx);
      }

      return errorResponse(404, "not_found", "route not found");
    } catch (err) {
      console.error("Unhandled Worker error:", err);
      return errorResponse(500, "internal_error", "internal server error");
    }
  },
};

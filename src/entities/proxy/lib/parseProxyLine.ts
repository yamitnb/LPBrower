export type ParsedProxyProtocol = "http" | "socks5";

export interface ParsedProxyFields {
  kind: ParsedProxyProtocol;
  host: string;
  port: string;
  username: string;
  password: string;
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function splitEndpointHostPort(hp: string): { host: string; port: string } | null {
  const clean = hp.trim().replace(/\/+$/, "");
  if (clean.startsWith("[")) {
    const closeIdx = clean.indexOf("]");
    if (closeIdx <= 1) return null;
    const host = clean.slice(1, closeIdx);
    const rest = clean.slice(closeIdx + 1);
    if (!rest.startsWith(":")) return null;
    const portStr = rest.slice(1);
    const portNum = Number(portStr);
    if (!/^\d{1,5}$/.test(portStr) || portNum < 1 || portNum > 65535) return null;
    return { host, port: String(portNum) };
  }

  const lastColon = clean.lastIndexOf(":");
  if (lastColon <= 0) return null;
  const host = clean.slice(0, lastColon);
  const portStr = clean.slice(lastColon + 1);
  if (!host || host.includes(":") || /\s/.test(host)) return null;
  const portNum = Number(portStr);
  if (!/^\d{1,5}$/.test(portStr) || portNum < 1 || portNum > 65535) return null;
  return { host, port: String(portNum) };
}

function looksLikeNetworkHost(h: string): boolean {
  const clean = h.trim().replace(/^\[|\]$/g, "");
  return clean.includes(".") || clean.includes(":") || clean.toLowerCase() === "localhost";
}

function splitUserPass(raw: string): { username: string; password: string } {
  const idx = raw.indexOf(":");
  if (idx === -1) {
    return { username: safeDecode(raw), password: "" };
  }
  return {
    username: safeDecode(raw.slice(0, idx)),
    password: safeDecode(raw.slice(idx + 1)),
  };
}

/**
 * Parses common SOCKS5 / HTTP proxy string formats:
 * - `socks5://user:pass@host:port`, `socks5h://...`, `socks://...`, `http://...`, `https://...`
 * - `user:p@ss:w0rd@host:port` (handles `@` and `:` in password)
 * - `host:port@user:pass` (residential panel format)
 * - `host:port:user:pass` (handles `:` in password)
 * - `user:pass:host:port`
 * - `[ipv6]:port` / `socks5://user:pass@[ipv6]:port` / `[ipv6]:port:user:pass`
 */
export function parseProxyLineInput(
  raw: string,
  fallbackKind: ParsedProxyProtocol = "socks5",
): ParsedProxyFields | null {
  const withoutComment = raw.split("#")[0]?.trim() ?? "";
  if (!withoutComment) return null;

  let kind: ParsedProxyProtocol = fallbackKind;
  let rest = withoutComment;

  const schemeMatch = /^([a-zA-Z0-9+.-]+):\/\/(.*)$/.exec(rest);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    rest = schemeMatch[2];
    if (scheme === "socks5" || scheme === "socks5h" || scheme === "socks") {
      kind = "socks5";
    } else if (scheme === "http" || scheme === "https") {
      kind = "http";
    }
  }
  rest = rest.trim().replace(/\/+$/, "");

  if (rest.includes("@")) {
    const lastAt = rest.lastIndexOf("@");
    const firstAt = rest.indexOf("@");
    const lastLeft = rest.slice(0, lastAt);
    const lastRight = rest.slice(lastAt + 1);
    const firstLeft = rest.slice(0, firstAt);
    const firstRight = rest.slice(firstAt + 1);

    const rightHp = splitEndpointHostPort(lastRight);
    const leftHp = splitEndpointHostPort(firstLeft);

    if (rightHp && leftHp) {
      if (!looksLikeNetworkHost(rightHp.host) && looksLikeNetworkHost(leftHp.host)) {
        const creds = splitUserPass(firstRight);
        return { kind, ...leftHp, ...creds };
      }
      const creds = splitUserPass(lastLeft);
      return { kind, ...rightHp, ...creds };
    }
    if (rightHp) {
      const creds = splitUserPass(lastLeft);
      return { kind, ...rightHp, ...creds };
    }
    if (leftHp) {
      const creds = splitUserPass(firstRight);
      return { kind, ...leftHp, ...creds };
    }
    return null;
  }

  if (rest.startsWith("[")) {
    const closeIdx = rest.indexOf("]");
    if (closeIdx <= 1) return null;
    const host = rest.slice(1, closeIdx);
    const after = rest.slice(closeIdx + 1);
    if (!after.startsWith(":")) return null;
    const parts = after.slice(1).split(":");
    const portStr = parts[0] || "";
    const portNum = Number(portStr);
    if (!/^\d{1,5}$/.test(portStr) || portNum < 1 || portNum > 65535) return null;
    if (parts.length === 1) {
      return { kind, host, port: String(portNum), username: "", password: "" };
    }
    if (parts.length >= 3) {
      return {
        kind,
        host,
        port: String(portNum),
        username: parts[1] || "",
        password: parts.slice(2).join(":"),
      };
    }
    return null;
  }

  const parts = rest.split(":");
  if (parts.length === 2) {
    const hp = splitEndpointHostPort(rest);
    return hp ? { kind, ...hp, username: "", password: "" } : null;
  }
  if (parts.length >= 4) {
    const p1Num = Number(parts[1]);
    const p1Ok = /^\d{1,5}$/.test(parts[1]) && p1Num >= 1 && p1Num <= 65535;
    const lastStr = parts[parts.length - 1];
    const pLastNum = Number(lastStr);
    const pLastOk = /^\d{1,5}$/.test(lastStr) && pLastNum >= 1 && pLastNum <= 65535;
    const firstIsHost = looksLikeNetworkHost(parts[0]);
    const penultIsHost = parts.length === 4 && looksLikeNetworkHost(parts[2]);

    if (p1Ok && (firstIsHost || !penultIsHost || !pLastOk)) {
      if (!parts[0]) return null;
      return {
        kind,
        host: parts[0],
        port: String(p1Num),
        username: parts[2] || "",
        password: parts.slice(3).join(":"),
      };
    }
    if (parts.length === 4 && penultIsHost && pLastOk) {
      return {
        kind,
        host: parts[2],
        port: String(pLastNum),
        username: parts[0] || "",
        password: parts[1] || "",
      };
    }
  }

  return null;
}

export function formatProxyUrlLine(
  kind: ParsedProxyProtocol | "none",
  host: string,
  port: string,
  username = "",
  password = "",
): string {
  const p = Number(port);
  const cleanHost = host.trim().replace(/^\[|\]$/g, "");
  if (kind === "none" || !cleanHost || !p) return "";
  const formattedHost = cleanHost.includes(":") ? `[${cleanHost}]` : cleanHost;
  const auth =
    username || password
      ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`
      : "";
  return `${kind}://${auth}${formattedHost}:${p}`;
}

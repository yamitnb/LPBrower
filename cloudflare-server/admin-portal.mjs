/**
 * LPBrowser Cloud — Self-contained Web Admin & License Key Management Portal
 * Served directly at GET / on https://brower.phamlam.io.vn
 */

const ICON_64_B64 =
  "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";

let cachedIconBytes = null;
function getIconBytes() {
  if (!cachedIconBytes) {
    const bin = atob(ICON_64_B64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    cachedIconBytes = out;
  }
  return cachedIconBytes;
}

export function serveBrandIcon() {
  return new Response(getIconBytes(), {
    status: 200,
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=86400",
    },
  });
}

export function serveAdminPortalHtml() {
  return new Response(PORTAL_HTML, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
    },
  });
}

const PORTAL_HTML = `<!DOCTYPE html>
<html lang="vi" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LPBrowser Cloud — Cổng Đăng nhập, Quản lý Hồ sơ &amp; Bản quyền Key</title>
  <meta name="description" content="Hệ thống LPBrowser Cloud tại brower.phamlam.io.vn — Quản lý tài khoản người dùng, cấp và gia hạn mã Key phần mềm, đồng bộ hồ sơ trình duyệt đa thiết bị với Proxy SOCKS5 &amp; UDP an toàn." />
  <meta name="keywords" content="LPBrowser, LPBrowser Cloud, trình duyệt chống nhận diện, antidetect browser, đồng bộ hồ sơ đám mây, quản lý key phần mềm, proxy SOCKS5 UDP, brower.phamlam.io.vn" />
  <meta name="author" content="LPBrowser Team" />
  <meta name="application-name" content="LPBrowser Cloud" />
  <meta name="robots" content="index, follow" />
  <meta name="theme-color" content="#0284c7" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#0b1120" media="(prefers-color-scheme: dark)" />
  <link rel="canonical" href="https://brower.phamlam.io.vn/" />
  <link rel="icon" type="image/png" href="https://brower.phamlam.io.vn/favicon.png" />
  <link rel="apple-touch-icon" href="https://brower.phamlam.io.vn/favicon.png" />
  <link rel="manifest" href="/site.webmanifest" />

  <!-- Open Graph / Facebook / Zalo / Telegram -->
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="vi_VN" />
  <meta property="og:site_name" content="LPBrowser Cloud" />
  <meta property="og:url" content="https://brower.phamlam.io.vn/" />
  <meta property="og:title" content="LPBrowser Cloud — Quản lý Hồ sơ Trình duyệt &amp; Bản quyền Đám mây" />
  <meta property="og:description" content="Cấp tài khoản, gia hạn mã Key và đồng bộ hồ sơ trình duyệt đa thiết bị an toàn, hỗ trợ Proxy SOCKS5/UDP và tách biệt dữ liệu theo từng người dùng tại brower.phamlam.io.vn." />
  <meta property="og:image" content="https://brower.phamlam.io.vn/og-image.jpg" />
  <meta property="og:image:secure_url" content="https://brower.phamlam.io.vn/og-image.jpg" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="LPBrowser Cloud — Nền tảng Quản lý Hồ sơ Trình duyệt &amp; Bản quyền Đám mây tại brower.phamlam.io.vn" />

  <!-- Twitter / X Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:url" content="https://brower.phamlam.io.vn/" />
  <meta name="twitter:title" content="LPBrowser Cloud — Quản lý Hồ sơ Trình duyệt &amp; Bản quyền Đám mây" />
  <meta name="twitter:description" content="Cổng đăng nhập quản trị, cấp Key bản quyền và đồng bộ hồ sơ trình duyệt LPBrowser đám mây tại brower.phamlam.io.vn." />
  <meta name="twitter:image" content="https://brower.phamlam.io.vn/og-image.jpg" />
  <meta name="twitter:image:alt" content="LPBrowser Cloud — Nền tảng Quản lý Hồ sơ Trình duyệt &amp; Bản quyền Đám mây" />

  <!-- Structured Data (JSON-LD) -->
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "name": "LPBrowser Cloud",
    "url": "https://brower.phamlam.io.vn/",
    "image": "https://brower.phamlam.io.vn/og-image.jpg",
    "description": "Hệ thống quản lý người dùng, cấp và gia hạn mã Key phần mềm, đồng bộ hồ sơ trình duyệt đa thiết bị an toàn trên hạ tầng Cloudflare.",
    "applicationCategory": "BusinessApplication",
    "operatingSystem": "Windows, macOS",
    "inLanguage": "vi"
  }
  </script>

  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    /* Hallmark - pre-emit critique: P5 H5 E5 S5 R5 V5 */
    :root {
      --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

      --color-bg: #f4f6f9;
      --color-surface: #ffffff;
      --color-surface-subtle: #f8fafc;
      --color-surface-hover: #f1f5f9;
      --color-border: #e2e8f0;
      --color-border-strong: #cbd5e1;
      --color-stage-bg: #070d1c;
      --color-stage-surface: rgba(15, 23, 42, 0.72);
      --color-stage-border: rgba(148, 163, 184, 0.2);
      --color-stage-ink: #f8fafc;
      --color-stage-muted: #cbd5e1;
      --color-stage-soft: #94a3b8;

      --color-ink: #0f172a;
      --color-ink-2: #475569;
      --color-ink-3: #64748b;

      --color-accent: #0284c7;
      --color-accent-hover: #0369a1;
      --color-accent-soft: #e0f2fe;
      --color-accent-ink: #ffffff;

      --color-brand-a: #0284c7;
      --color-brand-b: #6d28d9;
      --color-brand-c: #059669;

      --color-success: #059669;
      --color-success-soft: #ecfdf5;
      --color-warning: #d97706;
      --color-warning-soft: #fffbeb;
      --color-danger: #dc2626;
      --color-danger-soft: #fef2f2;
      --color-neutral-soft: #f1f5f9;

      /* Plan, Rule & Duration Semantic Colors */
      --color-teal: #0f766e;
      --color-teal-soft: #f0fdfa;
      --color-teal-border: rgba(15, 118, 110, 0.25);
      --color-sky: #0284c7;
      --color-sky-soft: #e0f2fe;
      --color-sky-border: rgba(2, 132, 199, 0.26);
      --color-indigo: #4f46e5;
      --color-indigo-soft: #eef2ff;
      --color-indigo-border: rgba(79, 70, 229, 0.26);
      --color-violet: #7c3aed;
      --color-violet-soft: #f3e8ff;
      --color-violet-border: rgba(124, 58, 237, 0.26);
      --color-amber: #b45309;
      --color-amber-soft: #fef3c7;
      --color-amber-border: rgba(217, 119, 6, 0.28);
      --color-orange: #c2410c;
      --color-orange-soft: #ffedd5;
      --color-orange-border: rgba(234, 88, 12, 0.3);
      --color-rose: #be123c;
      --color-rose-soft: #ffe4e6;
      --color-rose-border: rgba(225, 29, 72, 0.26);
      --color-emerald: #047857;
      --color-emerald-soft: #d1fae5;
      --color-emerald-border: rgba(5, 150, 105, 0.28);

      --color-backdrop: rgba(15, 23, 42, 0.52);
      --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.03);
      --shadow-modal: 0 20px 48px rgba(15, 23, 42, 0.22);

      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --radius-pill: 999px;
    }

    [data-theme="dark"] {
      --color-bg: #0b1120;
      --color-surface: #111827;
      --color-surface-subtle: #1e293b;
      --color-surface-hover: #1f2937;
      --color-border: #1e293b;
      --color-border-strong: #334155;

      --color-ink: #f8fafc;
      --color-ink-2: #cbd5e1;
      --color-ink-3: #94a3b8;

      --color-accent: #38bdf8;
      --color-accent-hover: #0ea5e9;
      --color-accent-soft: rgba(56, 189, 248, 0.14);
      --color-accent-ink: #082f49;

      --color-brand-a: #38bdf8;
      --color-brand-b: #a855f7;
      --color-brand-c: #34d399;

      --color-success: #34d399;
      --color-success-soft: rgba(52, 211, 153, 0.14);
      --color-warning: #fbbf24;
      --color-warning-soft: rgba(251, 191, 36, 0.14);
      --color-danger: #f87171;
      --color-danger-soft: rgba(248, 113, 113, 0.14);
      --color-neutral-soft: #1e293b;

      --color-teal: #2dd4bf;
      --color-teal-soft: rgba(45, 212, 191, 0.14);
      --color-teal-border: rgba(45, 212, 191, 0.3);
      --color-sky: #38bdf8;
      --color-sky-soft: rgba(56, 189, 248, 0.14);
      --color-sky-border: rgba(56, 189, 248, 0.3);
      --color-indigo: #818cf8;
      --color-indigo-soft: rgba(129, 140, 248, 0.15);
      --color-indigo-border: rgba(129, 140, 248, 0.32);
      --color-violet: #c084fc;
      --color-violet-soft: rgba(192, 132, 252, 0.15);
      --color-violet-border: rgba(192, 132, 252, 0.32);
      --color-amber: #fbbf24;
      --color-amber-soft: rgba(251, 191, 36, 0.14);
      --color-amber-border: rgba(251, 191, 36, 0.32);
      --color-orange: #fb923c;
      --color-orange-soft: rgba(251, 146, 60, 0.16);
      --color-orange-border: rgba(251, 146, 60, 0.34);
      --color-rose: #fb7185;
      --color-rose-soft: rgba(251, 113, 133, 0.15);
      --color-rose-border: rgba(251, 113, 133, 0.32);
      --color-emerald: #34d399;
      --color-emerald-soft: rgba(52, 211, 153, 0.15);
      --color-emerald-border: rgba(52, 211, 153, 0.32);

      --color-backdrop: rgba(2, 6, 23, 0.76);
      --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.28);
      --shadow-modal: 0 24px 56px rgba(0, 0, 0, 0.58);
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      overflow-x: clip;
      background: var(--color-bg);
      color: var(--color-ink);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    h1, h2, h3, h4 {
      margin: 0;
      font-style: normal;
      letter-spacing: -0.02em;
      overflow-wrap: anywhere;
      min-width: 0;
    }

    .hidden {
      display: none !important;
    }

    .brand-grad {
      background: linear-gradient(135deg, var(--color-brand-a) 0%, var(--color-brand-b) 62%, var(--color-brand-c) 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }

    .mono {
      font-family: var(--font-mono);
      font-size: 12px;
    }

    .tabular {
      font-variant-numeric: tabular-nums;
    }

    /* Buttons */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      padding: 0 14px;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
      font-family: var(--font-sans);
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease, transform 0.08s ease;
    }
    .btn:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    .btn:active:not(:disabled) {
      transform: translateY(1px);
    }
    .btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .btn-sm {
      height: 30px;
      padding: 0 10px;
      font-size: 12px;
    }
    .btn-xs {
      height: 26px;
      padding: 0 8px;
      font-size: 11.5px;
    }
    .btn-primary {
      background: var(--color-accent);
      color: var(--color-accent-ink);
    }
    .btn-primary:hover:not(:disabled) {
      background: var(--color-accent-hover);
    }
    .btn-soft {
      background: var(--color-accent-soft);
      color: var(--color-accent);
      border-color: transparent;
    }
    .btn-soft:hover:not(:disabled) {
      border-color: var(--color-accent);
    }
    .btn-outline {
      background: var(--color-surface);
      border-color: var(--color-border-strong);
      color: var(--color-ink);
    }
    .btn-outline:hover:not(:disabled) {
      background: var(--color-surface-hover);
    }
    .btn-ghost {
      background: transparent;
      color: var(--color-ink-2);
    }
    .btn-ghost:hover:not(:disabled) {
      background: var(--color-surface-hover);
      color: var(--color-ink);
    }
    .btn-danger {
      background: var(--color-danger-soft);
      border-color: transparent;
      color: var(--color-danger);
    }
    .btn-danger:hover:not(:disabled) {
      border-color: var(--color-danger);
    }

    /* Inputs */
    .field {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }
    .field label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--color-ink-2);
    }
    .input, .select {
      width: 100%;
      height: 36px;
      padding: 0 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-ink);
      font-family: var(--font-sans);
      font-size: 13px;
      transition: border-color 0.15s ease;
    }
    .input:focus, .select:focus {
      outline: none;
      border-color: var(--color-accent);
      box-shadow: 0 0 0 3px var(--color-accent-soft);
    }
    .field-hint {
      font-size: 12px;
      color: var(--color-ink-3);
    }

    /* Alert box */
    .alert {
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      font-size: 13px;
      border: 1px solid var(--color-border);
    }
    .alert-error {
      background: var(--color-danger-soft);
      color: var(--color-danger);
      border-color: transparent;
    }

    /* Vivid Split-Stage Auth Gate */
    .auth-shell {
      min-height: 100vh;
      display: grid;
      grid-template-columns: minmax(0, 1.18fr) minmax(0, 0.88fr);
      background: var(--color-bg);
    }
    @media (max-width: 960px) {
      .auth-shell {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .auth-stage {
      position: relative;
      overflow: hidden;
      background:
        radial-gradient(680px 420px at 14% 12%, rgba(2, 132, 199, 0.24), transparent 65%),
        radial-gradient(560px 440px at 88% 82%, rgba(109, 40, 217, 0.22), transparent 65%),
        radial-gradient(420px 320px at 65% 20%, rgba(5, 150, 105, 0.14), transparent 65%),
        var(--color-stage-bg);
      color: var(--color-stage-ink);
      padding: 36px 44px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 24px;
    }
    .auth-stage::before {
      content: "";
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px),
        linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px);
      background-size: 36px 36px;
      mask-image: radial-gradient(ellipse at center, black 35%, transparent 85%);
      pointer-events: none;
    }
    .auth-stage > * {
      position: relative;
      z-index: 1;
    }
    @media (max-width: 960px) {
      .auth-stage {
        padding: 24px 20px;
        gap: 18px;
      }
    }

    .stage-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .stage-brand {
      display: inline-flex;
      align-items: center;
      gap: 11px;
    }
    .stage-brand img {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      box-shadow: 0 8px 24px rgba(2, 132, 199, 0.35);
    }
    .stage-brand-text {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }
    .stage-brand-name {
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--color-stage-ink);
    }
    .stage-brand-sub {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--color-stage-soft);
    }

    .live-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: var(--radius-pill);
      background: var(--color-stage-surface);
      border: 1px solid var(--color-stage-border);
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--color-stage-muted);
      backdrop-filter: blur(8px);
    }
    .pulse-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--color-brand-c);
      box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.7);
      animation: livePulse 2.2s infinite;
      flex-shrink: 0;
    }
    @keyframes livePulse {
      0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.65); }
      70% { box-shadow: 0 0 0 8px rgba(52, 211, 153, 0); }
      100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
    }
    @keyframes heroFloat {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-6px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .pulse-dot, .stage-figure img { animation: none !important; }
    }

    .stage-copy {
      max-width: 580px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .stage-copy h1 {
      font-size: clamp(24px, 3vw, 36px);
      font-weight: 800;
      line-height: 1.18;
      color: var(--color-stage-ink);
    }
    .stage-copy p {
      margin: 0;
      font-size: 14.5px;
      line-height: 1.62;
      color: var(--color-stage-muted);
    }

    .stage-figure {
      margin: 0;
      position: relative;
      border-radius: var(--radius-lg);
      overflow: hidden;
      border: 1px solid var(--color-stage-border);
      background: var(--color-stage-surface);
      box-shadow: 0 24px 60px rgba(2, 6, 23, 0.55);
      max-width: 640px;
    }
    .stage-figure img {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      animation: heroFloat 7s ease-in-out infinite;
    }
    .stage-figure figcaption {
      position: absolute;
      left: 12px;
      right: 12px;
      bottom: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px 12px;
      border-radius: 10px;
      background: rgba(7, 13, 28, 0.78);
      border: 1px solid rgba(148, 163, 184, 0.22);
      backdrop-filter: blur(10px);
      font-size: 12px;
      color: var(--color-stage-muted);
    }
    .stage-figure figcaption strong {
      color: var(--color-stage-ink);
      font-weight: 600;
    }

    .feature-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      max-width: 640px;
    }
    @media (max-width: 640px) {
      .feature-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .feat-card {
      padding: 12px 13px;
      border-radius: var(--radius-md);
      background: var(--color-stage-surface);
      border: 1px solid var(--color-stage-border);
      backdrop-filter: blur(8px);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .feat-icon {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: rgba(56, 189, 248, 0.14);
      color: var(--color-brand-a);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .feat-card h3 {
      font-size: 13px;
      font-weight: 700;
      color: var(--color-stage-ink);
    }
    .feat-card p {
      margin: 0;
      font-size: 11.8px;
      line-height: 1.48;
      color: var(--color-stage-soft);
    }

    .auth-panel {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 28px 24px;
      position: relative;
    }
    .auth-panel-top {
      position: absolute;
      top: 18px;
      right: 20px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    @media (max-width: 960px) {
      .auth-panel {
        padding: 24px 16px 40px;
      }
      .auth-panel-top {
        position: static;
        width: 100%;
        max-width: 440px;
        justify-content: flex-end;
        margin-bottom: 12px;
      }
    }

    .auth-card {
      width: 100%;
      max-width: 440px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-card);
      padding: 30px 28px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .auth-card-head {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .auth-kicker {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      align-self: flex-start;
      padding: 3px 10px;
      border-radius: var(--radius-pill);
      background: var(--color-accent-soft);
      color: var(--color-accent);
      font-size: 11.5px;
      font-weight: 700;
    }
    .auth-card-head h2 {
      font-size: 22px;
      font-weight: 800;
      color: var(--color-ink);
    }
    .auth-card-head p {
      margin: 0;
      font-size: 13px;
      color: var(--color-ink-3);
      line-height: 1.5;
    }
    .pass-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .pass-wrap .input {
      padding-right: 42px;
    }
    .pass-toggle {
      position: absolute;
      right: 6px;
      top: 50%;
      transform: translateY(-50%);
      width: 28px;
      height: 28px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--color-ink-3);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .pass-toggle:hover {
      background: var(--color-surface-hover);
      color: var(--color-ink);
    }
    .caps-hint {
      font-size: 11.5px;
      color: var(--color-warning);
      font-weight: 600;
    }
    .server-box {
      padding: 11px 13px;
      border-radius: var(--radius-md);
      background: var(--color-surface-subtle);
      border: 1px solid var(--color-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .server-box-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .server-box-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--color-ink-3);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .server-box-url {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--color-ink);
      overflow-wrap: anywhere;
    }
    .auth-footnote {
      font-size: 12px;
      color: var(--color-ink-3);
      text-align: center;
      line-height: 1.5;
      margin: 0;
    }

    /* App Layout */
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: var(--color-surface);
      border-bottom: 1px solid var(--color-border);
    }
    .topbar-inner {
      max-width: 1320px;
      margin: 0 auto;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .brand-row {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .brand-row img {
      width: 32px;
      height: 32px;
      flex-shrink: 0;
    }
    .brand-title {
      font-size: 17px;
      font-weight: 800;
      letter-spacing: -0.025em;
    }
    .host-pill {
      padding: 2px 9px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-subtle);
      border: 1px solid var(--color-border);
      color: var(--color-ink-3);
      font-family: var(--font-mono);
      font-size: 11.5px;
    }
    .status-dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--color-success);
      margin-right: 5px;
    }
    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .container {
      max-width: 1320px;
      margin: 0 auto;
      padding: 20px 20px 56px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    /* Stats */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 960px) {
      .stats-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 480px) {
      .stats-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .stat-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      padding: 15px 17px;
      box-shadow: var(--shadow-card);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .stat-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--color-ink-3);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .stat-value {
      font-size: 26px;
      font-weight: 800;
      line-height: 1.15;
      margin-top: 2px;
    }
    .stat-sub {
      font-size: 12px;
      color: var(--color-ink-3);
      line-height: 1.4;
    }

    /* System Detail Strip */
    .sys-strip {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      padding: 11px 16px;
      box-shadow: var(--shadow-card);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
    }
    .sys-metrics {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      font-size: 12.5px;
      color: var(--color-ink-2);
    }
    .sys-metric {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .sys-metric strong {
      color: var(--color-ink);
      font-weight: 700;
    }
    .sys-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Toolbar */
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .tabs {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      overflow-x: auto;
      max-width: 100%;
    }
    .tab-btn {
      border: none;
      background: transparent;
      color: var(--color-ink-2);
      font-family: var(--font-sans);
      font-size: 12.5px;
      font-weight: 600;
      padding: 6px 11px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .tab-btn.active {
      background: var(--color-accent-soft);
      color: var(--color-accent);
    }
    .tab-count {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-subtle);
      color: var(--color-ink-3);
      font-weight: 700;
    }
    .tab-btn.active .tab-count {
      background: var(--color-accent);
      color: var(--color-accent-ink);
    }
    .search-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      min-width: 260px;
      max-width: 560px;
      flex-wrap: wrap;
    }
    .search-wrap .input {
      flex: 1;
      min-width: 180px;
    }
    .search-wrap .select {
      width: auto;
      min-width: 165px;
    }

    /* Table / Cards */
    .table-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
      overflow: hidden;
    }
    .table-head {
      display: grid;
      grid-template-columns: minmax(230px, 2.2fr) minmax(160px, 1.25fr) minmax(180px, 1.4fr) minmax(150px, 1.1fr) auto;
      gap: 14px;
      padding: 11px 18px;
      background: var(--color-surface-subtle);
      border-bottom: 1px solid var(--color-border);
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: var(--color-ink-3);
    }
    .user-row {
      display: grid;
      grid-template-columns: minmax(230px, 2.2fr) minmax(160px, 1.25fr) minmax(180px, 1.4fr) minmax(150px, 1.1fr) auto;
      gap: 14px;
      align-items: center;
      padding: 14px 18px;
      border-bottom: 1px solid var(--color-border);
      transition: background-color 0.12s ease;
    }
    .user-row:last-child {
      border-bottom: none;
    }
    .user-row:hover {
      background: var(--color-surface-subtle);
    }
    @media (max-width: 1040px) {
      .table-head {
        display: none;
      }
      .user-row {
        grid-template-columns: minmax(0, 1fr);
        gap: 10px;
      }
    }

    .user-head-line {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .user-name-btn {
      background: none;
      border: none;
      padding: 0;
      font-family: var(--font-sans);
      font-size: 14.5px;
      font-weight: 700;
      color: var(--color-ink);
      cursor: pointer;
      text-align: left;
    }
    .user-name-btn:hover {
      color: var(--color-accent);
      text-decoration: underline;
    }
    .id-chip {
      font-family: var(--font-mono);
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 5px;
      background: var(--color-neutral-soft);
      color: var(--color-ink-3);
      border: none;
      cursor: pointer;
    }
    .id-chip:hover {
      color: var(--color-accent);
    }
    .ident-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
    }
    .copy-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border-radius: 6px;
      border: 1px solid var(--color-border);
      background: var(--color-surface-subtle);
      color: var(--color-ink-2);
      font-size: 12px;
      cursor: pointer;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .copy-chip:hover {
      border-color: var(--color-accent);
      color: var(--color-accent);
    }
    .meta-sub {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 5px;
      font-size: 11.5px;
      color: var(--color-ink-3);
    }
    .note-text {
      margin-top: 4px;
      font-size: 12px;
      color: var(--color-ink-2);
      background: var(--color-surface-subtle);
      border-left: 2px solid var(--color-accent);
      padding: 3px 8px;
      border-radius: 0 6px 6px 0;
    }

    /* Progress bar */
    .progress-track {
      width: 100%;
      max-width: 160px;
      height: 6px;
      border-radius: var(--radius-pill);
      background: var(--color-neutral-soft);
      overflow: hidden;
      margin-top: 3px;
    }
    .progress-fill {
      height: 100%;
      border-radius: var(--radius-pill);
      background: var(--color-accent);
      transition: width 0.25s ease;
    }
    .progress-fill.warn { background: var(--color-warning); }
    .progress-fill.orange { background: var(--color-orange); }
    .progress-fill.danger { background: var(--color-danger); }
    .progress-fill.ok { background: var(--color-success); }
    .progress-fill.indigo { background: var(--color-indigo); }
    .progress-fill.sky { background: var(--color-sky); }

    .mini-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-top: 5px;
    }
    .mini-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--color-neutral-soft);
      color: var(--color-ink-2);
    }

    /* Badges & Semantic Tones */
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2.5px 9px;
      border-radius: var(--radius-pill);
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      border: 1px solid transparent;
      line-height: 1.35;
    }
    .badge svg, .rule-pill svg, .plan-chip svg, .plan-opt svg, .rule-toggle svg {
      flex-shrink: 0;
    }
    .badge-success { background: var(--color-success-soft); color: var(--color-success); border-color: var(--color-emerald-border); }
    .badge-warning { background: var(--color-warning-soft); color: var(--color-warning); border-color: var(--color-amber-border); }
    .badge-orange  { background: var(--color-orange-soft); color: var(--color-orange); border-color: var(--color-orange-border); }
    .badge-danger  { background: var(--color-danger-soft); color: var(--color-danger); border-color: rgba(220, 38, 38, 0.25); }
    .badge-neutral { background: var(--color-neutral-soft); color: var(--color-ink-3); border-color: var(--color-border); }
    .badge-accent  { background: var(--color-accent-soft); color: var(--color-accent); border-color: var(--color-sky-border); }
    .badge-teal    { background: var(--color-teal-soft); color: var(--color-teal); border-color: var(--color-teal-border); }
    .badge-sky     { background: var(--color-sky-soft); color: var(--color-sky); border-color: var(--color-sky-border); }
    .badge-indigo  { background: var(--color-indigo-soft); color: var(--color-indigo); border-color: var(--color-indigo-border); }
    .badge-violet  { background: var(--color-violet-soft); color: var(--color-violet); border-color: var(--color-violet-border); }
    .badge-amber   { background: var(--color-amber-soft); color: var(--color-amber); border-color: var(--color-amber-border); }
    .badge-rose    { background: var(--color-rose-soft); color: var(--color-rose); border-color: var(--color-rose-border); }
    .badge-emerald { background: var(--color-emerald-soft); color: var(--color-emerald); border-color: var(--color-emerald-border); }

    /* Rule Pills */
    .rule-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: 5px;
    }
    .rule-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    .rule-pill.tone-sky     { background: var(--color-sky-soft); color: var(--color-sky); border-color: var(--color-sky-border); }
    .rule-pill.tone-emerald { background: var(--color-emerald-soft); color: var(--color-emerald); border-color: var(--color-emerald-border); }
    .rule-pill.tone-violet  { background: var(--color-violet-soft); color: var(--color-violet); border-color: var(--color-violet-border); }
    .rule-pill.tone-indigo  { background: var(--color-indigo-soft); color: var(--color-indigo); border-color: var(--color-indigo-border); }
    .rule-pill.tone-amber   { background: var(--color-amber-soft); color: var(--color-amber); border-color: var(--color-amber-border); }
    .rule-pill.tone-rose    { background: var(--color-rose-soft); color: var(--color-rose); border-color: var(--color-rose-border); }
    .rule-pill.is-off {
      background: var(--color-neutral-soft);
      color: var(--color-ink-3);
      border-color: var(--color-border);
      opacity: 0.65;
      text-decoration: line-through;
    }

    /* Plan summary chips in overview strip */
    .plan-legend-bar {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .plan-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: var(--radius-pill);
      font-size: 11.5px;
      font-weight: 600;
      border: 1px solid transparent;
      cursor: pointer;
      transition: transform 0.1s ease, box-shadow 0.15s ease;
    }
    .plan-chip:hover {
      transform: translateY(-1px);
    }
    .plan-chip.active-filter {
      box-shadow: 0 0 0 2px var(--color-accent);
    }

    /* Interactive Plan & Rule Selectors inside Modals */
    .plan-picker-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 520px) {
      .plan-picker-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .plan-opt {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--color-border);
      background: var(--color-surface);
      color: var(--color-ink-2);
      font-family: var(--font-sans);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
    }
    .plan-opt:hover {
      background: var(--color-surface-subtle);
    }
    .plan-opt .plan-opt-sub {
      display: block;
      font-size: 10.5px;
      font-weight: 500;
      opacity: 0.8;
    }
    .plan-opt.selected.tone-teal    { background: var(--color-teal-soft); color: var(--color-teal); border-color: var(--color-teal); }
    .plan-opt.selected.tone-sky     { background: var(--color-sky-soft); color: var(--color-sky); border-color: var(--color-sky); }
    .plan-opt.selected.tone-violet  { background: var(--color-violet-soft); color: var(--color-violet); border-color: var(--color-violet); }
    .plan-opt.selected.tone-amber   { background: var(--color-amber-soft); color: var(--color-amber); border-color: var(--color-amber); }
    .plan-opt.selected.tone-rose    { background: var(--color-rose-soft); color: var(--color-rose); border-color: var(--color-rose); }
    .plan-opt.selected.tone-emerald { background: var(--color-emerald-soft); color: var(--color-emerald); border-color: var(--color-emerald); }

    .rule-toggle-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
    }
    @media (max-width: 520px) {
      .rule-toggle-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .rule-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--color-border);
      background: var(--color-surface-subtle);
      color: var(--color-ink-3);
      font-family: var(--font-sans);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
    }
    .rule-toggle-left {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .rule-toggle-state {
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: var(--radius-pill);
      background: var(--color-neutral-soft);
      color: var(--color-ink-3);
    }
    .rule-toggle.is-on.tone-sky     { background: var(--color-sky-soft); color: var(--color-sky); border-color: var(--color-sky-border); }
    .rule-toggle.is-on.tone-emerald { background: var(--color-emerald-soft); color: var(--color-emerald); border-color: var(--color-emerald-border); }
    .rule-toggle.is-on.tone-violet  { background: var(--color-violet-soft); color: var(--color-violet); border-color: var(--color-violet-border); }
    .rule-toggle.is-on.tone-indigo  { background: var(--color-indigo-soft); color: var(--color-indigo); border-color: var(--color-indigo-border); }
    .rule-toggle.is-on.tone-amber   { background: var(--color-amber-soft); color: var(--color-amber); border-color: var(--color-amber-border); }
    .rule-toggle.is-on.tone-rose    { background: var(--color-rose-soft); color: var(--color-rose); border-color: var(--color-rose-border); }
    .rule-toggle.is-on .rule-toggle-state {
      background: currentColor;
      color: var(--color-surface);
    }

    /* Rule detail matrix inside Account Detail Modal */
    .rule-detail-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 640px) {
      .rule-detail-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .rule-detail-card {
      padding: 9px 11px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      font-weight: 600;
    }
    .rule-detail-card.tone-sky     { background: var(--color-sky-soft); color: var(--color-sky); border-color: var(--color-sky-border); }
    .rule-detail-card.tone-emerald { background: var(--color-emerald-soft); color: var(--color-emerald); border-color: var(--color-emerald-border); }
    .rule-detail-card.tone-violet  { background: var(--color-violet-soft); color: var(--color-violet); border-color: var(--color-violet-border); }
    .rule-detail-card.tone-indigo  { background: var(--color-indigo-soft); color: var(--color-indigo); border-color: var(--color-indigo-border); }
    .rule-detail-card.tone-amber   { background: var(--color-amber-soft); color: var(--color-amber); border-color: var(--color-amber-border); }
    .rule-detail-card.tone-rose    { background: var(--color-rose-soft); color: var(--color-rose); border-color: var(--color-rose-border); }
    .rule-detail-card.is-off {
      background: var(--color-surface-subtle);
      color: var(--color-ink-3);
      opacity: 0.72;
    }
    .copy-chip svg {
      flex-shrink: 0;
      opacity: 0.78;
    }
    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 540px) {
      .grid-3 {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    /* Switch */
    .switch {
      position: relative;
      display: inline-block;
      width: 36px;
      height: 20px;
      flex-shrink: 0;
    }
    .switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }
    .slider {
      position: absolute;
      inset: 0;
      cursor: pointer;
      background: var(--color-border-strong);
      border-radius: var(--radius-pill);
      transition: background-color 0.18s ease;
    }
    .slider::before {
      content: "";
      position: absolute;
      width: 14px;
      height: 14px;
      left: 3px;
      top: 3px;
      background: #ffffff;
      border-radius: 50%;
      transition: transform 0.18s ease;
    }
    .switch input:checked + .slider {
      background: var(--color-success);
    }
    .switch input:checked + .slider::before {
      transform: translateX(16px);
    }

    .row-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      flex-wrap: wrap;
    }
    @media (max-width: 1040px) {
      .row-actions {
        justify-content: flex-start;
      }
    }

    .empty-box {
      padding: 48px 20px;
      text-align: center;
      color: var(--color-ink-3);
    }
    .empty-box h3 {
      font-size: 16px;
      color: var(--color-ink);
      margin-bottom: 6px;
    }

    /* Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: var(--color-backdrop);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .modal {
      width: 100%;
      max-width: 600px;
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-modal);
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .modal.modal-wide {
      max-width: 820px;
    }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .modal-head h2 {
      font-size: 17px;
      font-weight: 700;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 680px) {
      .grid-4 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 520px) {
      .grid-2 {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .key-row {
      display: flex;
      align-items: flex-end;
      gap: 8px;
    }
    .key-row .field {
      flex: 1;
    }
    .modal-foot {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--color-border);
      flex-wrap: wrap;
    }

    .handover-box {
      background: var(--color-surface-subtle);
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-md);
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .handover-line {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .handover-line span:first-child {
      color: var(--color-ink-3);
    }
    .handover-line strong {
      font-family: var(--font-mono);
      color: var(--color-ink);
      text-align: right;
      word-break: break-all;
    }

    /* Detail inspector styles */
    .detail-kpi {
      background: var(--color-surface-subtle);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
    }
    .detail-kpi-label {
      font-size: 11.5px;
      color: var(--color-ink-3);
      font-weight: 600;
    }
    .detail-kpi-val {
      margin-top: 3px;
      font-size: 18px;
      font-weight: 800;
      color: var(--color-ink);
    }
    .detail-kpi-sub {
      font-size: 11.5px;
      color: var(--color-ink-3);
      margin-top: 2px;
    }
    .detail-tabs {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--color-border);
      padding-bottom: 8px;
      overflow-x: auto;
    }
    .detail-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    .detail-table th {
      text-align: left;
      padding: 8px 10px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: var(--color-ink-3);
      background: var(--color-surface-subtle);
      border-bottom: 1px solid var(--color-border);
    }
    .detail-table td {
      padding: 9px 10px;
      border-bottom: 1px solid var(--color-border);
      vertical-align: middle;
    }
    .detail-table tr:last-child td {
      border-bottom: none;
    }
    .table-scroll {
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      overflow-x: auto;
      max-height: 340px;
      overflow-y: auto;
    }
    .res-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 600px) {
      .res-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .res-cell {
      padding: 9px 11px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12.5px;
    }
    .res-cell span {
      color: var(--color-ink-3);
    }
    .res-cell strong {
      font-weight: 700;
    }

    /* Toast */
    .toast {
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 80;
      background: var(--color-ink);
      color: var(--color-surface);
      padding: 10px 16px;
      border-radius: var(--radius-sm);
      font-size: 13px;
      font-weight: 600;
      box-shadow: var(--shadow-modal);
    }
  </style>
</head>
<body>
  <!-- Vivid Split-Stage Auth Gate -->
  <div id="authView" class="auth-shell">
    <section class="auth-stage" aria-label="Giới thiệu LPBrowser Cloud">
      <div class="stage-top">
        <div class="stage-brand">
          <img src="/favicon.png" alt="Biểu tượng LPBrowser Cloud" width="40" height="40" />
          <div class="stage-brand-text">
            <span class="stage-brand-name"><span class="brand-grad">LP</span>Browser Cloud</span>
            <span class="stage-brand-sub">Cổng quản trị &amp; đồng bộ đám mây</span>
          </div>
        </div>
        <div class="live-pill">
          <span class="pulse-dot" aria-hidden="true"></span>
          <span id="stageHealthText">brower.phamlam.io.vn — Đang kiểm tra…</span>
        </div>
      </div>

      <div class="stage-copy">
        <h1>Quản lý Hồ sơ Trình duyệt &amp; <span class="brand-grad">Bản quyền Đám mây</span></h1>
        <p>
          Nền tảng quản trị tập trung cho phần mềm <strong>LPBrowser</strong>. Cấp tài khoản theo username hoặc email, quản lý thời hạn mã Key, kiểm soát thiết bị truy cập và đồng bộ hồ sơ đa máy tính an toàn trên hạ tầng Cloudflare.
        </p>
      </div>

      <figure class="stage-figure">
        <img
          src="/hero-visual.jpg"
          width="960"
          height="540"
          alt="Minh họa hạ tầng LPBrowser Cloud — Bảo vệ dấu vân tay trình duyệt, định tuyến Proxy SOCKS5/UDP và đồng bộ hồ sơ đám mây đa thiết bị"
          fetchpriority="high"
        />
        <figcaption>
          <span><strong>Hạ tầng đám mây biệt lập</strong> — Mỗi tài khoản sở hữu không gian lưu trữ riêng</span>
          <span class="mono" style="color: var(--color-brand-c);">TLS 1.3 / Cloudflare Edge</span>
        </figcaption>
      </figure>

      <div class="feature-grid">
        <div class="feat-card">
          <span class="feat-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>
          </span>
          <h3>Đồng bộ Thời gian thực</h3>
          <p>Hồ sơ, Cookie, dấu trang, thư mục và tiện ích mở rộng tự động cập nhật xuyên suốt nhiều máy tính.</p>
        </div>
        <div class="feat-card">
          <span class="feat-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>
          </span>
          <h3>Proxy SOCKS5 &amp; Chống rò rỉ</h3>
          <p>Định tuyến TCP/UDP đầy đủ, bảo vệ WebRTC, DNS và dấu vân tay phần cứng chuyên sâu cho từng hồ sơ.</p>
        </div>
        <div class="feat-card">
          <span class="feat-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
          </span>
          <h3>Cấp Key &amp; Kiểm soát Phiên</h3>
          <p>Quản lý hạn mức hồ sơ, gia hạn bản quyền nhanh, giám sát thiết bị và thu hồi phiên đăng nhập tức thì.</p>
        </div>
      </div>
    </section>

    <main class="auth-panel">
      <div class="auth-panel-top">
        <button id="authThemeBtn" type="button" class="btn btn-outline btn-sm">Chế độ Tối</button>
      </div>

      <div class="auth-card">
        <div class="auth-card-head">
          <span class="auth-kicker">Cổng xác thực LPBrowser</span>
          <h2>Đăng nhập hệ thống</h2>
          <p>Sử dụng tài khoản quản trị để cấp Key hoặc đăng nhập tài khoản khách hàng để tra cứu hạn sử dụng bản quyền.</p>
        </div>

        <div id="authError" class="alert alert-error hidden"></div>

        <form id="loginForm" style="display: flex; flex-direction: column; gap: 14px;">
          <div class="field">
            <label for="loginIdent">Tên đăng nhập hoặc Email</label>
            <input id="loginIdent" class="input" type="text" placeholder="Ví dụ: admin hoặc email@domain.com…" autocomplete="username" required />
          </div>
          <div class="field">
            <label for="loginPass">Mật khẩu / Mã Key truy cập</label>
            <div class="pass-wrap">
              <input id="loginPass" class="input" type="password" placeholder="Nhập mật khẩu hoặc mã Key LPB-XXXX…" autocomplete="current-password" required />
              <button id="togglePassBtn" type="button" class="pass-toggle" aria-label="Hiện hoặc ẩn mật khẩu" title="Hiện / ẩn mật khẩu">
                <svg id="eyeShowIcon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                <svg id="eyeHideIcon" class="hidden" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
              </button>
            </div>
            <span id="capsWarning" class="caps-hint hidden">Lưu ý: Phím Caps Lock đang bật</span>
          </div>
          <button id="loginBtn" type="submit" class="btn btn-primary" style="width: 100%; height: 40px; font-size: 13.5px; margin-top: 2px;">
            Đăng nhập vào LPBrowser Cloud
          </button>
        </form>

        <!-- Shown if a regular (non-admin) user checks their key status on web -->
        <div id="memberInfoCard" class="hidden" style="display: flex; flex-direction: column; gap: 12px;">
          <div class="handover-box" id="memberInfoBody"></div>
          <p style="margin: 0; font-size: 12.5px; color: var(--color-ink-3); text-align: center;">
            Tài khoản bản quyền của bạn đang hoạt động tốt. Mở ứng dụng <strong>LPBrowser</strong> trên máy tính để đăng nhập và đồng bộ hồ sơ đám mây.
          </p>
          <button id="memberLogoutBtn" type="button" class="btn btn-outline" style="width: 100%;">Đăng xuất</button>
        </div>

        <div class="server-box">
          <div class="server-box-meta">
            <span class="server-box-label">Máy chủ mặc định</span>
            <span class="server-box-url">https://brower.phamlam.io.vn</span>
          </div>
          <button id="copyServerBtn" type="button" class="btn btn-outline btn-xs">Sao chép link</button>
        </div>

        <p class="auth-footnote">
          Ứng dụng LPBrowser trên Windows &amp; macOS tự động kết nối tới máy chủ này mà không cần cấu hình thủ công.
        </p>
      </div>
    </main>
  </div>

  <!-- Admin Dashboard -->
  <div id="adminView" class="hidden">
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand-row">
          <img src="/favicon.png" alt="LPBrowser" />
          <span class="brand-title"><span class="brand-grad">LP</span>Browser Admin</span>
          <span id="hostBadge" class="host-pill"></span>
          <span class="badge badge-success"><span class="status-dot"></span>Máy chủ trực tuyến</span>
        </div>
        <div class="topbar-actions">
          <button id="recentActivityBtn" type="button" class="btn btn-outline btn-sm">Hoạt động gần đây</button>
          <button id="exportCsvBtn" type="button" class="btn btn-outline btn-sm">Xuất CSV</button>
          <button id="themeBtn" type="button" class="btn btn-ghost btn-sm">Giao diện</button>
          <button id="adminSelfBtn" type="button" class="btn btn-outline btn-sm">Tài khoản Admin</button>
          <button id="openCreateBtn" type="button" class="btn btn-primary btn-sm">+ Cấp Tài Khoản / Key</button>
          <button id="logoutBtn" type="button" class="btn btn-ghost btn-sm">Đăng xuất</button>
        </div>
      </div>
    </header>

    <main class="container">
      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-label"><span>Tổng tài khoản đã cấp</span><span id="statNew7d" class="badge badge-accent">+0 tuần này</span></div>
          <div id="statTotal" class="stat-value tabular">0</div>
          <div id="statActive24h" class="stat-sub">0 người dùng hoạt động trong 24 giờ qua</div>
        </div>
        <div class="stat-card">
          <div class="stat-label"><span>Key đang hoạt động</span><span id="statSoonBadge" class="badge badge-warning hidden">0 sắp hết hạn</span></div>
          <div id="statActive" class="stat-value tabular" style="color: var(--color-success);">0</div>
          <div id="statInactiveLine" class="stat-sub">0 hết hạn, 0 đang tạm khóa</div>
        </div>
        <div class="stat-card">
          <div class="stat-label"><span>Hồ sơ &amp; Dữ liệu đám mây</span><span id="statStorageBadge" class="badge badge-neutral">0 MB</span></div>
          <div id="statProfiles" class="stat-value tabular">0</div>
          <div id="statLeasesLine" class="stat-sub">0 hồ sơ đang mở trực tiếp trên máy khách</div>
        </div>
        <div class="stat-card">
          <div class="stat-label"><span>Thiết bị đang đăng nhập</span><span id="statSessionsBadge" class="badge badge-neutral">0 phiên</span></div>
          <div id="statDevices" class="stat-value tabular" style="color: var(--color-accent);">0</div>
          <div id="statLastSyncLine" class="stat-sub">Đồng bộ đám mây gần nhất: Chưa có</div>
        </div>
      </section>

      <section class="sys-strip">
        <div class="sys-metrics tabular">
          <span class="sys-metric">Proxy đã lưu: <strong id="sysProxies">0</strong></span>
          <span class="sys-metric">Thư mục: <strong id="sysFolders">0</strong></span>
          <span class="sys-metric">Tiện ích mở rộng: <strong id="sysExtensions">0</strong></span>
          <span class="sys-metric">Dấu trang: <strong id="sysBookmarks">0</strong></span>
          <span class="sys-metric">Kịch bản tự động hóa: <strong id="sysAutomation">0</strong></span>
          <span class="sys-metric">Thẻ: <strong id="sysTags">0</strong></span>
        </div>
        <div class="sys-actions">
          <span id="sysAdminInfo" style="font-size: 12px; color: var(--color-ink-3);"></span>
        </div>
      </section>

      <section class="sys-strip" style="padding: 9px 14px;">
        <div id="planLegendBar" class="plan-legend-bar"></div>
        <span style="font-size: 11.5px; color: var(--color-ink-3);">Nhấn vào gói bản quyền để lọc nhanh</span>
      </section>

      <section class="toolbar">
        <div class="tabs" role="tablist">
          <button type="button" class="tab-btn active" data-filter="all">Tất cả <span id="cntAll" class="tab-count">0</span></button>
          <button type="button" class="tab-btn" data-filter="active">Đang hoạt động <span id="cntActive" class="tab-count">0</span></button>
          <button type="button" class="tab-btn" data-filter="soon">Sắp hết hạn <span id="cntSoon" class="tab-count">0</span></button>
          <button type="button" class="tab-btn" data-filter="inactive">Hết hạn / Đã khóa <span id="cntInactive" class="tab-count">0</span></button>
          <button type="button" class="tab-btn" data-filter="online">Đang mở hồ sơ <span id="cntOnline" class="tab-count">0</span></button>
        </div>
        <div class="search-wrap" style="max-width: 680px;">
          <input id="searchInput" class="input" type="search" placeholder="Tìm tên, username, email, SĐT, công ty, ID, ghi chú…" />
          <select id="planFilterSelect" class="select" aria-label="Lọc theo gói bản quyền" style="min-width: 145px;">
            <option value="all">Tất cả gói</option>
            <option value="trial">Dùng thử</option>
            <option value="starter">Cơ bản</option>
            <option value="pro">Chuyên nghiệp (Pro)</option>
            <option value="business">Doanh nghiệp</option>
            <option value="vip">VIP</option>
            <option value="lifetime">Trọn đời</option>
          </select>
          <select id="sortSelect" class="select" aria-label="Sắp xếp danh sách">
            <option value="created_desc">Mới cấp gần nhất</option>
            <option value="seen_desc">Hoạt động gần nhất</option>
            <option value="expires_asc">Sắp hết hạn trước</option>
            <option value="profiles_desc">Nhiều hồ sơ nhất</option>
            <option value="storage_desc">Dung lượng lớn nhất</option>
          </select>
          <button id="refreshBtn" type="button" class="btn btn-outline">Làm mới</button>
        </div>
      </section>

      <section class="table-card">
        <div class="table-head">
          <span>Khách hàng, Gói &amp; Liên hệ</span>
          <span>Thời hạn &amp; Quyền hạn (Rules)</span>
          <span>Hồ sơ &amp; Tài nguyên đám mây</span>
          <span>Thiết bị &amp; Đồng bộ</span>
          <span style="text-align: right;">Quản lý</span>
        </div>
        <div id="userListBody"></div>
      </section>
    </main>
  </div>

  <!-- Modal Host -->
  <div id="modalBackdrop" class="modal-backdrop hidden">
    <div id="modalDialog" class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h2 id="modalTitle">Cấp tài khoản</h2>
        <button id="modalCloseBtn" type="button" class="btn btn-ghost btn-sm">Đóng</button>
      </div>
      <div id="modalError" class="alert alert-error hidden"></div>
      <div id="modalBody" style="display: flex; flex-direction: column; gap: 12px;"></div>
      <div id="modalFoot" class="modal-foot"></div>
    </div>
  </div>

  <div id="toast" class="toast hidden"></div>

  <script>
    (() => {
      const TOKEN_KEY = "lpb_web_admin_token";
      const THEME_KEY = "lpb_web_theme";
      const KEY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

      let token = localStorage.getItem(TOKEN_KEY) || "";
      let users = [];
      let overview = null;
      let currentFilter = "all";
      let currentPlanFilter = "all";
      let currentSort = "created_desc";
      let searchQuery = "";

      const ICONS = {
        spark: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3m0 12v3M3 12h3m12 0h3m-2.6-6.4-2.1 2.1M7.7 16.3l-2.1 2.1m0-12.8 2.1 2.1m8.6 8.6 2.1 2.1"/></svg>',
        layers: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
        zap: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
        briefcase: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
        crown: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>',
        infinity: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/></svg>',
        cloud: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>',
        shield: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>',
        puzzle: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/></svg>',
        terminal: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
        key: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>',
        lock: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
        xcircle: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
        flame: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>',
        alert: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
        clock: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
        calendar: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
        calcheck: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/></svg>',
        phone: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
        building: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/></svg>',
        monitor: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
      };

      const PLAN_META = {
        trial:    { id: "trial",    label: "Dùng thử",      short: "Trial",    tone: "teal",    badge: "badge-teal",    icon: ICONS.spark,     days: "7",   quota: 10,  devices: 1, rules: { cloud_sync: true, proxy_socks5: true, automation: false, extensions: true, api_access: false, export_cookies: false } },
        starter:  { id: "starter",  label: "Cơ bản",        short: "Starter",  tone: "sky",     badge: "badge-sky",     icon: ICONS.layers,    days: "30",  quota: 30,  devices: 2, rules: { cloud_sync: true, proxy_socks5: true, automation: false, extensions: true, api_access: false, export_cookies: true } },
        pro:      { id: "pro",      label: "Chuyên nghiệp", short: "Pro",      tone: "violet",  badge: "badge-violet",  icon: ICONS.zap,       days: "90",  quota: 100, devices: 5, rules: { cloud_sync: true, proxy_socks5: true, automation: true,  extensions: true, api_access: true,  export_cookies: true } },
        business: { id: "business", label: "Doanh nghiệp",  short: "Business", tone: "amber",   badge: "badge-amber",   icon: ICONS.briefcase, days: "180", quota: 300, devices: 10, rules: { cloud_sync: true, proxy_socks5: true, automation: true,  extensions: true, api_access: true,  export_cookies: true } },
        vip:      { id: "vip",      label: "VIP",           short: "VIP",      tone: "rose",    badge: "badge-rose",    icon: ICONS.crown,     days: "365", quota: 0,   devices: 0, rules: { cloud_sync: true, proxy_socks5: true, automation: true,  extensions: true, api_access: true,  export_cookies: true } },
        lifetime: { id: "lifetime", label: "Trọn đời",      short: "Lifetime", tone: "emerald", badge: "badge-emerald", icon: ICONS.infinity,  days: "0",   quota: 0,   devices: 0, rules: { cloud_sync: true, proxy_socks5: true, automation: true,  extensions: true, api_access: true,  export_cookies: true } },
      };
      const PLAN_ORDER = ["trial", "starter", "pro", "business", "vip", "lifetime"];

      const RULE_DEFS = [
        { key: "cloud_sync",     label: "Đồng bộ đám mây", short: "Đồng bộ",  tone: "sky",     icon: ICONS.cloud,    desc: "Đồng bộ hồ sơ & phiên làm việc đa máy tính" },
        { key: "proxy_socks5",   label: "Proxy SOCKS5/UDP", short: "Proxy",    tone: "emerald", icon: ICONS.shield,   desc: "Định tuyến SOCKS5, UDP Relay & chống rò rỉ WebRTC" },
        { key: "automation",     label: "Tự động hóa",      short: "Tự động",  tone: "violet",  icon: ICONS.zap,      desc: "Chạy kịch bản tự động hóa trình duyệt" },
        { key: "extensions",     label: "Tiện ích mở rộng", short: "Tiện ích", tone: "indigo",  icon: ICONS.puzzle,   desc: "Cài đặt và đồng bộ kho tiện ích mở rộng" },
        { key: "api_access",     label: "Local API / CDP",  short: "API/CDP",  tone: "amber",   icon: ICONS.terminal, desc: "Kết nối tự động hóa qua Local API & CDP" },
        { key: "export_cookies", label: "Xuất / Nhập Cookie", short: "Cookie", tone: "rose",    icon: ICONS.key,      desc: "Cho phép xuất và nhập tệp Cookie hồ sơ" },
      ];

      function getPlanMeta(tier, expiresAt) {
        const key = (tier && PLAN_META[tier]) ? tier : (!expiresAt ? "lifetime" : "starter");
        return PLAN_META[key];
      }

      function renderPlanBadge(tier, expiresAt) {
        const m = getPlanMeta(tier, expiresAt);
        return '<span class="badge ' + m.badge + '" title="Gói bản quyền: ' + esc(m.label) + '">' + m.icon + '<span>' + esc(m.label) + '</span></span>';
      }

      function getDurationBadgeInfo(u, now) {
        if (!u.active) {
          return { key: "disabled", label: "Đã khóa", sub: u.expires_at ? "Hạn cũ: " + fmtDate(u.expires_at) : "Vĩnh viễn", cls: "badge-neutral", barCls: "danger", icon: ICONS.lock, pct: 0 };
        }
        if (!u.expires_at) {
          return { key: "lifetime", label: "Vĩnh viễn", sub: "Không giới hạn thời gian", cls: "badge-emerald", barCls: "ok", icon: ICONS.infinity, pct: 100 };
        }
        const rem = Number(u.expires_at) - now;
        const start = Number(u.started_at || u.created_at || (u.expires_at - 30 * 86400));
        const span = Math.max(86400, Number(u.expires_at) - start);
        const pct = Math.max(0, Math.min(100, Math.round((rem / span) * 100)));
        if (rem <= 0) {
          return { key: "expired", label: "Đã hết hạn", sub: "Hết hạn ngày " + fmtDate(u.expires_at), cls: "badge-danger", barCls: "danger", icon: ICONS.xcircle, pct: 0 };
        }
        if (rem < 86400) {
          const hrs = Math.max(1, Math.ceil(rem / 3600));
          return { key: "today", label: "Còn " + hrs + " giờ", sub: "Hết hạn hôm nay (" + fmtDateTime(u.expires_at) + ")", cls: "badge-orange", barCls: "orange", icon: ICONS.flame, pct: Math.max(4, pct) };
        }
        const days = Math.ceil(rem / 86400);
        if (days <= 7) {
          return { key: "soon", label: "Sắp hết hạn (" + days + " ngày)", sub: "Đến " + fmtDate(u.expires_at), cls: "badge-warning", barCls: "warn", icon: ICONS.alert, pct };
        }
        if (days <= 30) {
          return { key: "month", label: "Còn " + days + " ngày", sub: "Gói ngắn hạn — Đến " + fmtDate(u.expires_at), cls: "badge-sky", barCls: "sky", icon: ICONS.clock, pct };
        }
        if (days <= 90) {
          return { key: "quarter", label: "Còn " + days + " ngày", sub: "Gói tiêu chuẩn — Đến " + fmtDate(u.expires_at), cls: "badge-success", barCls: "ok", icon: ICONS.calendar, pct };
        }
        return { key: "long", label: "Dài hạn (" + days + " ngày)", sub: "Đến " + fmtDate(u.expires_at), cls: "badge-indigo", barCls: "indigo", icon: ICONS.calcheck, pct };
      }

      function renderRulePills(rulesObj, showOff = false) {
        const r = rulesObj || {};
        const items = RULE_DEFS.filter((d) => showOff || r[d.key] !== false);
        if (!items.length) return '<span class="field-hint">Chưa bật quyền nào</span>';
        return '<div class="rule-strip">' + items.map((d) => {
          const on = r[d.key] !== false;
          return '<span class="rule-pill ' + (on ? ('tone-' + d.tone) : 'is-off') + '" title="' + esc(d.label + (on ? ': Đang bật — ' : ': Đã tắt — ') + d.desc) + '">' + d.icon + '<span>' + esc(d.short) + '</span></span>';
        }).join("") + '</div>';
      }

      const $ = (id) => document.getElementById(id);
      $("hostBadge").textContent = location.host;

      // Theme setup
      function applyTheme(theme) {
        document.documentElement.setAttribute("data-theme", theme);
        localStorage.setItem(THEME_KEY, theme);
        const label = theme === "dark" ? "Chế độ Sáng" : "Chế độ Tối";
        $("themeBtn").textContent = label;
        if ($("authThemeBtn")) $("authThemeBtn").textContent = label;
      }
      const savedTheme = localStorage.getItem(THEME_KEY) ||
        (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      applyTheme(savedTheme);
      const toggleTheme = () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
      };
      $("themeBtn").addEventListener("click", toggleTheme);
      if ($("authThemeBtn")) $("authThemeBtn").addEventListener("click", toggleTheme);

      // Password show/hide + Caps Lock + Copy server link + live health ping
      if ($("togglePassBtn")) {
        $("togglePassBtn").addEventListener("click", () => {
          const inp = $("loginPass");
          const showing = inp.type === "text";
          inp.type = showing ? "password" : "text";
          $("eyeShowIcon").classList.toggle("hidden", !showing);
          $("eyeHideIcon").classList.toggle("hidden", showing);
          inp.focus();
        });
      }
      if ($("loginPass")) {
        const checkCaps = (e) => {
          if (typeof e.getModifierState === "function") {
            $("capsWarning").classList.toggle("hidden", !e.getModifierState("CapsLock"));
          }
        };
        $("loginPass").addEventListener("keyup", checkCaps);
        $("loginPass").addEventListener("keydown", checkCaps);
      }
      if ($("copyServerBtn")) {
        $("copyServerBtn").addEventListener("click", () => {
          copyText("https://brower.phamlam.io.vn", "Đã sao chép link máy chủ https://brower.phamlam.io.vn");
        });
      }
      (async () => {
        const el = $("stageHealthText");
        if (!el) return;
        const t0 = performance.now();
        try {
          const r = await fetch("/health", { cache: "no-store" });
          const ms = Math.max(1, Math.round(performance.now() - t0));
          el.textContent = r.ok
            ? "brower.phamlam.io.vn — Trực tuyến (" + ms + " ms)"
            : "brower.phamlam.io.vn — Đang kết nối";
        } catch {
          el.textContent = "brower.phamlam.io.vn — Đang ngoại tuyến";
        }
      })();

      let toastTimer = null;
      function showToast(msg) {
        const el = $("toast");
        el.textContent = msg;
        el.classList.remove("hidden");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
      }

      async function copyText(text, label = "Đã sao chép") {
        try {
          await navigator.clipboard.writeText(text);
          showToast(label);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
          showToast(label);
        }
      }

      function generateSoftwareKey() {
        const bytes = new Uint8Array(12);
        crypto.getRandomValues(bytes);
        let s = "";
        for (let i = 0; i < 12; i++) s += KEY_CHARS[bytes[i] % KEY_CHARS.length];
        return "LPB-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 12);
      }

      function suggestUsername(raw) {
        const base = raw.includes("@") ? raw.split("@")[0] : raw;
        return base
          .normalize("NFD")
          .replace(/[\\u0300-\\u036f]/g, "")
          .replace(/[đĐ]/g, "d")
          .toLowerCase()
          .replace(/[^a-z0-9._-]+/g, ".")
          .replace(/^\\.+|\\.+$/g, "")
          .replace(/\\.{2,}/g, ".")
          .slice(0, 32);
      }

      function esc(str) {
        return String(str ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function fmtDate(sec) {
        if (!sec) return "Vĩnh viễn";
        const d = new Date(sec * 1000);
        return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
      }

      function fmtDateTime(sec) {
        if (!sec) return "Chưa có";
        const d = new Date(sec * 1000);
        return d.toLocaleString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      function fmtRelative(sec) {
        if (!sec) return "Chưa có";
        const diff = Math.floor(Date.now() / 1000) - Number(sec);
        if (diff < 60) return "Vừa xong";
        if (diff < 3600) return Math.floor(diff / 60) + " phút trước";
        if (diff < 86400) return Math.floor(diff / 3600) + " giờ trước";
        if (diff < 30 * 86400) return Math.floor(diff / 86400) + " ngày trước";
        return fmtDate(sec);
      }

      function fmtBytes(bytes) {
        const n = Number(bytes || 0);
        if (!n || n <= 0) return "0 MB";
        if (n < 1024) return n + " B";
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
        if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
        return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
      }

      function translateApiError(data) {
        const code = data?.code || "";
        const msg = data?.error || "";
        if (code === "invalid_credentials") return "Tên đăng nhập, email hoặc mật khẩu không chính xác.";
        if (code === "switched_off") return "Tài khoản này đang bị tạm khóa.";
        if (code === "account_expired") return "Tài khoản / Mã Key này đã hết hạn sử dụng.";
        if (code === "rate_limited") return "Đăng nhập sai quá nhiều lần. Vui lòng đợi 1 phút.";
        if (code === "username_taken") return "Tên đăng nhập này đã được sử dụng.";
        if (code === "email_taken") return "Email này đã được gán cho tài khoản khác.";
        if (code === "not_found") return "Không tìm thấy dữ liệu yêu cầu.";
        if (/invalid email/i.test(msg)) return "Địa chỉ email không hợp lệ.";
        if (/at least 6 characters/i.test(msg)) return "Mật khẩu / mã Key phải có ít nhất 6 ký tự.";
        return msg || "Không thể thực hiện yêu cầu.";
      }

      async function api(method, path, body) {
        const headers = { "x-device-id": "web-admin", "x-device-name": "Web Portal" };
        if (token) headers["authorization"] = "Bearer " + token;
        if (body !== undefined) headers["content-type"] = "application/json";
        const res = await fetch(path, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (res.status === 204) return { ok: true, status: 204, data: null };
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
      }

      function showAuthGate(errText = "") {
        $("adminView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        $("loginForm").classList.remove("hidden");
        $("memberInfoCard").classList.add("hidden");
        const errEl = $("authError");
        if (errText) {
          errEl.textContent = errText;
          errEl.classList.remove("hidden");
        } else {
          errEl.classList.add("hidden");
        }
      }

      function showMemberStatusCard(account, stats) {
        $("adminView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        $("loginForm").classList.add("hidden");
        $("authError").classList.add("hidden");
        const box = $("memberInfoBody");
        const now = Math.floor(Date.now() / 1000);
        const planTier = account.plan_tier || stats?.plan_tier;
        const rulesObj = account.rules || stats?.rules || null;
        const maxDevices = Number(account.max_devices ?? stats?.max_devices ?? 0);
        const dInfo = getDurationBadgeInfo({
          active: account.active !== false,
          expires_at: account.expires_at,
          started_at: account.started_at || stats?.started_at,
          created_at: account.created_at || stats?.created_at,
        }, now);
        const profCount = stats ? Number(stats.profile_count || 0) : 0;
        const quotaText = account.max_profiles > 0
          ? profCount + " / " + account.max_profiles + " hồ sơ"
          : profCount + " hồ sơ (Không giới hạn)";
        const devCount = stats ? Number(stats.device_count || 0) : 0;
        const devText = maxDevices > 0
          ? devCount + " / " + maxDevices + " thiết bị"
          : devCount + " thiết bị (Không giới hạn)";

        let html =
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
            renderPlanBadge(planTier, account.expires_at) +
            '<span class="badge ' + dInfo.cls + '">' + dInfo.icon + '<span>' + esc(dInfo.label) + '</span></span>' +
          '</div>' +
          (account.expires_at
            ? '<div class="progress-track" style="margin-bottom:8px;"><div class="progress-fill ' + dInfo.barCls + '" style="width:' + dInfo.pct + '%"></div></div>'
            : '') +
          '<div class="handover-line"><span>Tên hiển thị</span><strong>' + esc(account.name) + '</strong></div>' +
          '<div class="handover-line"><span>Tên đăng nhập</span><strong>@' + esc(account.username) + '</strong></div>' +
          (account.email ? '<div class="handover-line"><span>Email</span><strong>' + esc(account.email) + '</strong></div>' : '') +
          ((account.phone || stats?.phone) ? '<div class="handover-line"><span>SĐT / Zalo</span><strong>' + esc(account.phone || stats?.phone) + '</strong></div>' : '') +
          ((account.company || stats?.company) ? '<div class="handover-line"><span>Công ty / Nhóm</span><strong>' + esc(account.company || stats?.company) + '</strong></div>' : '') +
          '<div class="handover-line"><span>Thời hạn Key</span><strong>' + esc(dInfo.sub) + '</strong></div>' +
          '<div class="handover-line"><span>Hồ sơ đám mây</span><strong>' + esc(quotaText) + '</strong></div>';

        if (stats) {
          html +=
            '<div class="handover-line"><span>Dung lượng đám mây</span><strong>' + esc(fmtBytes(stats.storage_bytes)) + '</strong></div>' +
            '<div class="handover-line"><span>Tài nguyên khác</span><strong>' +
              Number(stats.proxy_count || 0) + ' Proxy, ' +
              Number(stats.folder_count || 0) + ' Thư mục, ' +
              Number(stats.extension_count || 0) + ' Tiện ích' +
            '</strong></div>' +
            '<div class="handover-line"><span>Thiết bị đang đăng nhập</span><strong>' +
              esc(devText) +
              (stats.open_lease_count > 0 ? ' (' + stats.open_lease_count + ' hồ sơ đang mở)' : '') +
            '</strong></div>' +
            '<div class="handover-line"><span>Đồng bộ gần nhất</span><strong>' + esc(fmtDateTime(stats.last_sync_at)) + '</strong></div>' +
            (stats.created_at ? '<div class="handover-line"><span>Ngày cấp tài khoản</span><strong>' + esc(fmtDate(stats.created_at)) + '</strong></div>' : '');
        }
        html +=
          '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--color-border);">' +
            '<div style="font-size:11.5px;color:var(--color-ink-3);font-weight:600;margin-bottom:4px;">Quyền hạn tính năng (Rules)</div>' +
            renderRulePills(rulesObj, true) +
          '</div>';
        box.innerHTML = html;
        $("memberInfoCard").classList.remove("hidden");
      }

      async function loadAllData() {
        const [uRes, oRes] = await Promise.all([
          api("GET", "/admin/users"),
          api("GET", "/admin/overview"),
        ]);
        if (!uRes.ok) {
          if (uRes.status === 401 || uRes.status === 403) {
            token = "";
            localStorage.removeItem(TOKEN_KEY);
            showAuthGate("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
            return;
          }
          showToast(translateApiError(uRes.data));
          return;
        }
        users = Array.isArray(uRes.data) ? uRes.data : [];
        overview = oRes.ok ? oRes.data : null;
        renderDashboard();
      }

      function userState(u, now) {
        if (!u.active) return "disabled";
        if (u.expires_at && now >= u.expires_at) return "expired";
        if (u.expires_at && u.expires_at - now <= 7 * 86400) return "soon";
        return "active";
      }

      function renderDashboard() {
        const now = Math.floor(Date.now() / 1000);
        let activeCnt = 0;
        let soonCnt = 0;
        let expiredCnt = 0;
        let disabledCnt = 0;
        let onlineCnt = 0;
        let profCnt = 0;
        let devCnt = 0;
        let storageBytes = 0;
        let openLeases = 0;
        let proxyCnt = 0;
        let folderCnt = 0;
        let extCnt = 0;
        let bmCnt = 0;
        let autoCnt = 0;
        let tagCnt = 0;
        let lastSyncMax = 0;
        let active24h = 0;
        let created7d = 0;
        const planCounts = { trial: 0, starter: 0, pro: 0, business: 0, vip: 0, lifetime: 0 };

        for (const u of users) {
          const st = userState(u, now);
          const pMeta = getPlanMeta(u.plan_tier, u.expires_at);
          planCounts[pMeta.id] = (planCounts[pMeta.id] || 0) + 1;
          if (st === "active" || st === "soon") activeCnt++;
          if (st === "soon") soonCnt++;
          if (st === "expired") expiredCnt++;
          if (st === "disabled") disabledCnt++;
          if (Number(u.open_lease_count || 0) > 0) onlineCnt++;
          profCnt += Number(u.profile_count || 0);
          devCnt += Number(u.device_count || 0);
          storageBytes += Number(u.storage_bytes || 0);
          openLeases += Number(u.open_lease_count || 0);
          proxyCnt += Number(u.proxy_count || 0);
          folderCnt += Number(u.folder_count || 0);
          extCnt += Number(u.extension_count || 0);
          bmCnt += Number(u.bookmark_count || 0);
          autoCnt += Number(u.automation_count || 0);
          tagCnt += Number(u.tag_count || 0);
          if (u.last_sync_at && Number(u.last_sync_at) > lastSyncMax) lastSyncMax = Number(u.last_sync_at);
          if (u.last_seen_at && now - Number(u.last_seen_at) <= 86400) active24h++;
          if (u.created_at && now - Number(u.created_at) <= 7 * 86400) created7d++;
        }

        // Render clickable Plan Distribution Legend Bar
        const legendEl = $("planLegendBar");
        if (legendEl) {
          const allActive = currentPlanFilter === "all" ? " active-filter" : "";
          const chips = [
            '<button type="button" class="plan-chip badge-neutral' + allActive + '" data-plan-filter="all"><span>Tất cả gói</span><strong>' + users.length + '</strong></button>'
          ];
          for (const pid of PLAN_ORDER) {
            const m = PLAN_META[pid];
            const cnt = planCounts[pid] || 0;
            const act = currentPlanFilter === pid ? " active-filter" : "";
            chips.push(
              '<button type="button" class="plan-chip ' + m.badge + act + '" data-plan-filter="' + m.id + '" title="Lọc theo gói ' + esc(m.label) + '">' +
                m.icon + '<span>' + esc(m.label) + '</span><strong>' + cnt + '</strong>' +
              '</button>'
            );
          }
          legendEl.innerHTML = chips.join("");
        }
        if ($("planFilterSelect")) $("planFilterSelect").value = currentPlanFilter;

        const inactiveCnt = expiredCnt + disabledCnt;

        $("statTotal").textContent = String(users.length);
        $("statNew7d").textContent = "+" + (overview?.users?.created_7d ?? created7d) + " tuần này";
        $("statActive24h").textContent = (overview?.users?.active_24h ?? active24h) + " tài khoản hoạt động trong 24 giờ qua";

        $("statActive").textContent = String(activeCnt);
        if (soonCnt > 0) {
          $("statSoonBadge").textContent = soonCnt + " sắp hết hạn";
          $("statSoonBadge").classList.remove("hidden");
        } else {
          $("statSoonBadge").classList.add("hidden");
        }
        $("statInactiveLine").textContent = expiredCnt + " hết hạn, " + disabledCnt + " đang tạm khóa";

        $("statProfiles").textContent = String(overview?.resources?.profiles ?? profCnt);
        $("statStorageBadge").textContent = fmtBytes(overview?.resources?.storage_bytes ?? storageBytes);
        $("statLeasesLine").textContent = (overview?.resources?.open_leases ?? openLeases) + " hồ sơ đang mở trực tiếp trên máy khách";

        $("statDevices").textContent = String(overview?.resources?.active_devices ?? devCnt);
        $("statSessionsBadge").textContent = (overview?.resources?.active_sessions ?? devCnt) + " phiên";
        const lastSyncVal = overview?.resources?.last_sync_at || lastSyncMax || null;
        $("statLastSyncLine").textContent = "Đồng bộ gần nhất: " + fmtRelative(lastSyncVal);

        $("sysProxies").textContent = String(overview?.resources?.proxies ?? proxyCnt);
        $("sysFolders").textContent = String(overview?.resources?.folders ?? folderCnt);
        $("sysExtensions").textContent = String(overview?.resources?.extensions ?? extCnt);
        $("sysBookmarks").textContent = String(overview?.resources?.bookmarks ?? bmCnt);
        $("sysAutomation").textContent = String(overview?.resources?.automation ?? autoCnt);
        $("sysTags").textContent = String(overview?.resources?.tags ?? tagCnt);

        if (overview?.server) {
          const adm = overview.server;
          $("sysAdminInfo").textContent =
            "Admin: @" + adm.admin_username +
            (adm.admin_profile_count > 0 ? " (" + adm.admin_profile_count + " hồ sơ riêng, " + fmtBytes(adm.admin_storage_bytes) + ")" : "");
        }

        // Tab counts
        $("cntAll").textContent = String(users.length);
        $("cntActive").textContent = String(activeCnt);
        $("cntSoon").textContent = String(soonCnt);
        $("cntInactive").textContent = String(inactiveCnt);
        $("cntOnline").textContent = String(onlineCnt);

        const q = searchQuery.trim().toLowerCase();
        const filtered = users.filter((u) => {
          const st = userState(u, now);
          const pMeta = getPlanMeta(u.plan_tier, u.expires_at);
          if (currentFilter === "active" && st !== "active" && st !== "soon") return false;
          if (currentFilter === "soon" && st !== "soon") return false;
          if (currentFilter === "inactive" && st !== "expired" && st !== "disabled") return false;
          if (currentFilter === "online" && Number(u.open_lease_count || 0) <= 0) return false;
          if (currentPlanFilter !== "all" && pMeta.id !== currentPlanFilter) return false;
          if (!q) return true;
          return (
            (u.id || "").toLowerCase().includes(q) ||
            (u.name || "").toLowerCase().includes(q) ||
            (u.username || "").toLowerCase().includes(q) ||
            (u.email || "").toLowerCase().includes(q) ||
            (u.phone || "").toLowerCase().includes(q) ||
            (u.company || "").toLowerCase().includes(q) ||
            (u.note || "").toLowerCase().includes(q) ||
            pMeta.label.toLowerCase().includes(q) ||
            pMeta.short.toLowerCase().includes(q)
          );
        });

        filtered.sort((a, b) => {
          if (currentSort === "seen_desc") return Number(b.last_seen_at || 0) - Number(a.last_seen_at || 0);
          if (currentSort === "profiles_desc") return Number(b.profile_count || 0) - Number(a.profile_count || 0);
          if (currentSort === "storage_desc") return Number(b.storage_bytes || 0) - Number(a.storage_bytes || 0);
          if (currentSort === "expires_asc") {
            const ea = a.expires_at ? Number(a.expires_at) : Number.MAX_SAFE_INTEGER;
            const eb = b.expires_at ? Number(b.expires_at) : Number.MAX_SAFE_INTEGER;
            return ea - eb;
          }
          return Number(b.created_at || 0) - Number(a.created_at || 0);
        });

        const container = $("userListBody");
        if (users.length === 0) {
          container.innerHTML =
            '<div class="empty-box"><h3>Chưa có tài khoản người dùng nào</h3>' +
            '<p>Nhấn "+ Cấp Tài Khoản / Key" để tạo tài khoản và mã sử dụng phần mềm đầu tiên.</p></div>';
          return;
        }
        if (filtered.length === 0) {
          container.innerHTML =
            '<div class="empty-box"><h3>Không tìm thấy tài khoản phù hợp</h3><p>Hãy thử từ khóa hoặc bộ lọc khác.</p></div>';
          return;
        }

        container.innerHTML = filtered
          .map((u) => {
            const dInfo = getDurationBadgeInfo(u, now);
            const planBadgeHtml = renderPlanBadge(u.plan_tier, u.expires_at);
            const durationBadgeHtml = '<span class="badge ' + dInfo.cls + '">' + dInfo.icon + '<span>' + esc(dInfo.label) + '</span></span>';
            const expBarHtml = '<div class="progress-track"><div class="progress-fill ' + dInfo.barCls + '" style="width:' + dInfo.pct + '%"></div></div>';
            const rulePillsHtml = renderRulePills(u.rules, false);

            const showEmail = u.email && u.email.toLowerCase() !== (u.username || "").toLowerCase();
            const profCount = Number(u.profile_count || 0);
            const maxProf = Number(u.max_profiles || 0);
            const quotaStr =
              maxProf > 0
                ? profCount + " / " + maxProf + " hồ sơ"
                : profCount + " hồ sơ (Không giới hạn)";

            let quotaBarHtml = "";
            if (maxProf > 0) {
              const pct = Math.min(100, Math.round((profCount / maxProf) * 100));
              const qCls = pct >= 100 ? "danger" : pct >= 80 ? "warn" : "";
              quotaBarHtml = '<div class="progress-track"><div class="progress-fill ' + qCls + '" style="width:' + pct + '%"></div></div>';
            }

            const storageStr = fmtBytes(u.storage_bytes);
            const pills = [];
            if (Number(u.proxy_count || 0) > 0) pills.push("Proxy: " + u.proxy_count);
            if (Number(u.folder_count || 0) > 0) pills.push("Thư mục: " + u.folder_count);
            if (Number(u.extension_count || 0) > 0) pills.push("Tiện ích: " + u.extension_count);
            if (Number(u.automation_count || 0) > 0) pills.push("Tự động hóa: " + u.automation_count);
            const pillsHtml = pills.length
              ? '<div class="mini-pills">' + pills.map((p) => '<span class="mini-pill">' + esc(p) + '</span>').join("") + '</div>'
              : '';

            const devCount = Number(u.device_count || 0);
            const maxDev = Number(u.max_devices || 0);
            const devLimitReached = maxDev > 0 && devCount >= maxDev;
            const devText = maxDev > 0 ? devCount + " / " + maxDev + " thiết bị" : devCount + " thiết bị đăng nhập";
            const devColor = devLimitReached ? "color:var(--color-danger);" : "";

            const leaseHtml = Number(u.open_lease_count || 0) > 0
              ? '<span class="badge badge-success" style="margin-top:2px;"><span class="status-dot"></span>Đang mở ' + Number(u.open_lease_count) + ' hồ sơ</span>'
              : '<span style="font-size:11.5px;color:var(--color-ink-3);">Không có hồ sơ đang mở</span>';

            return (
              '<div class="user-row" data-id="' + esc(u.id) + '">' +
                '<div>' +
                  '<div class="user-head-line">' +
                    '<button type="button" class="user-name-btn" data-detail-id="' + esc(u.id) + '">' + esc(u.name) + '</button>' +
                    planBadgeHtml +
                    '<button type="button" class="id-chip" title="Nhấn để sao chép ID" data-copy="' + esc(u.id) + '">' + esc(u.id) + '</button>' +
                  '</div>' +
                  '<div class="ident-line">' +
                    (u.username
                      ? '<button type="button" class="copy-chip mono" title="Sao chép username" data-copy="' + esc(u.username) + '">@' + esc(u.username) + '</button>'
                      : '') +
                    (showEmail
                      ? '<button type="button" class="copy-chip" title="Sao chép email" data-copy="' + esc(u.email) + '">' + esc(u.email) + '</button>'
                      : '') +
                    (u.phone
                      ? '<button type="button" class="copy-chip" title="Sao chép SĐT / Zalo" data-copy="' + esc(u.phone) + '">' + ICONS.phone + '<span>' + esc(u.phone) + '</span></button>'
                      : '') +
                    (u.company
                      ? '<button type="button" class="copy-chip" title="Sao chép Công ty / Nhóm" data-copy="' + esc(u.company) + '">' + ICONS.building + '<span>' + esc(u.company) + '</span></button>'
                      : '') +
                  '</div>' +
                  '<div class="meta-sub">' +
                    '<span>Ngày cấp: ' + esc(fmtDate(u.created_at)) + '</span>' +
                    '<span title="' + esc(fmtDateTime(u.last_seen_at)) + '">Truy cập: ' + esc(u.last_seen_at ? fmtRelative(u.last_seen_at) : "Chưa đăng nhập") + '</span>' +
                  '</div>' +
                  (u.note ? '<div class="note-text">' + esc(u.note) + '</div>' : '') +
                '</div>' +
                '<div style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;">' +
                  durationBadgeHtml +
                  '<span style="font-size:11.5px;color:var(--color-ink-2);font-weight:500;">' + esc(dInfo.sub) + '</span>' +
                  expBarHtml +
                  rulePillsHtml +
                '</div>' +
                '<div class="tabular" style="display:flex;flex-direction:column;gap:2px;">' +
                  '<span style="font-weight:700;font-size:13px;">' + esc(quotaStr) + '</span>' +
                  quotaBarHtml +
                  '<span style="font-size:12px;color:var(--color-ink-3);margin-top:2px;">Dung lượng: <strong style="color:var(--color-ink-2);">' + esc(storageStr) + '</strong></span>' +
                  pillsHtml +
                '</div>' +
                '<div class="tabular" style="display:flex;flex-direction:column;align-items:flex-start;gap:3px;">' +
                  '<span style="display:inline-flex;align-items:center;gap:5px;font-weight:600;font-size:13px;' + devColor + '">' + ICONS.monitor + '<span>' + esc(devText) + '</span></span>' +
                  leaseHtml +
                  '<span style="font-size:11.5px;color:var(--color-ink-3);" title="' + esc(fmtDateTime(u.last_sync_at)) + '">Đồng bộ: ' + esc(u.last_sync_at ? fmtRelative(u.last_sync_at) : "Chưa đồng bộ") + '</span>' +
                '</div>' +
                '<div class="row-actions">' +
                  '<label class="switch" title="Bật hoặc tạm khóa tài khoản" aria-label="Bật tắt tài khoản">' +
                    '<input type="checkbox" data-toggle-id="' + esc(u.id) + '" ' + (u.active ? "checked" : "") + ' />' +
                    '<span class="slider"></span>' +
                  '</label>' +
                  '<button type="button" class="btn btn-soft btn-sm" data-detail-id="' + esc(u.id) + '">Chi tiết</button>' +
                  '<button type="button" class="btn btn-outline btn-sm" data-plus30-id="' + esc(u.id) + '">+30 ngày</button>' +
                  '<button type="button" class="btn btn-outline btn-sm" data-edit-id="' + esc(u.id) + '">Sửa / Key</button>' +
                  '<button type="button" class="btn btn-danger btn-sm" data-del-id="' + esc(u.id) + '">Xóa</button>' +
                '</div>' +
              '</div>'
            );
          })
          .join("");
      }

      // Modal Helpers
      function openModalShell(wide = false) {
        $("modalDialog").classList.toggle("modal-wide", wide);
        $("modalBackdrop").classList.remove("hidden");
      }
      function closeModal() {
        $("modalBackdrop").classList.add("hidden");
        $("modalDialog").classList.remove("modal-wide");
        $("modalError").classList.add("hidden");
      }
      $("modalCloseBtn").addEventListener("click", closeModal);
      $("modalBackdrop").addEventListener("click", (e) => {
        if (e.target === $("modalBackdrop")) closeModal();
      });

      function setModalError(msg) {
        const el = $("modalError");
        if (msg) {
          el.textContent = msg;
          el.classList.remove("hidden");
        } else {
          el.classList.add("hidden");
        }
      }

      // Detailed User Inspector Modal
      async function openDetailModal(userId, activeTab = "overview") {
        const baseUser = users.find((x) => x.id === userId);
        $("modalTitle").textContent = "Chi tiết tài khoản — " + (baseUser ? baseUser.name : userId);
        setModalError("");
        $("modalBody").innerHTML = '<div style="padding:28px;text-align:center;color:var(--color-ink-3);">Đang tải thông tin chi tiết từ máy chủ…</div>';
        $("modalFoot").innerHTML = '<button id="dtCloseTmp" type="button" class="btn btn-outline">Đóng</button>';
        $("dtCloseTmp").onclick = closeModal;
        openModalShell(true);

        const res = await api("GET", "/admin/users/" + encodeURIComponent(userId) + "/details");
        if (!res.ok) {
          setModalError(translateApiError(res.data));
          $("modalBody").innerHTML = "";
          return;
        }
        renderDetailModalContent(res.data, activeTab);
      }

      function renderDetailModalContent(detail, activeTab) {
        const u = detail.user;
        const sessions = detail.sessions || [];
        const profiles = detail.profiles || [];
        const proxies = detail.proxies || [];
        const folders = detail.folders || [];
        const extensions = detail.extensions || [];
        const now = detail.server_time || Math.floor(Date.now() / 1000);
        const st = userState(u, now);

        // Update cached user row
        users = users.map((x) => (x.id === u.id ? u : x));
        renderDashboard();

        $("modalTitle").textContent = "Chi tiết tài khoản — " + u.name;

        const dInfo = getDurationBadgeInfo(u, now);
        const planMeta = getPlanMeta(u.plan_tier, u.expires_at);
        const expText = u.expires_at
          ? fmtDateTime(u.expires_at) + " (" + dInfo.label + ")"
          : "Vĩnh viễn (Không giới hạn thời gian)";
        const quotaVal = u.max_profiles > 0 ? u.profile_count + " / " + u.max_profiles : String(u.profile_count);
        const quotaSub = u.max_profiles > 0
          ? Math.min(100, Math.round((u.profile_count / u.max_profiles) * 100)) + "% hạn mức đã dùng"
          : "Không giới hạn hồ sơ";
        const maxDev = Number(u.max_devices || 0);
        const devVal = maxDev > 0 ? sessions.length + " / " + maxDev : String(sessions.length);
        const devSub = Number(u.open_lease_count || 0) + " hồ sơ đang mở" + (maxDev > 0 ? " | Tối đa " + maxDev + " máy" : " | Không giới hạn máy");

        const headerStrip =
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
              renderPlanBadge(u.plan_tier, u.expires_at) +
              '<span class="badge ' + dInfo.cls + '">' + dInfo.icon + '<span>' + esc(dInfo.label) + '</span></span>' +
              '<button type="button" class="copy-chip mono" data-dt-copy="' + esc(u.id) + '">ID: ' + esc(u.id) + '</button>' +
              '<button type="button" class="copy-chip mono" data-dt-copy="' + esc(u.username) + '">@' + esc(u.username) + '</button>' +
              (u.email ? '<button type="button" class="copy-chip" data-dt-copy="' + esc(u.email) + '">' + esc(u.email) + '</button>' : '') +
              (u.phone ? '<button type="button" class="copy-chip" data-dt-copy="' + esc(u.phone) + '">' + ICONS.phone + '<span>' + esc(u.phone) + '</span></button>' : '') +
              (u.company ? '<button type="button" class="copy-chip" data-dt-copy="' + esc(u.company) + '">' + ICONS.building + '<span>' + esc(u.company) + '</span></button>' : '') +
            '</div>' +
            '<div style="font-size:12px;color:var(--color-ink-3);">Phiên bản xác thực: <strong class="mono">Epoch #' + Number(u.epoch || 1) + '</strong></div>' +
          '</div>';

        const kpiRow =
          '<div class="grid-4 tabular">' +
            '<div class="detail-kpi"><div class="detail-kpi-label">Hồ sơ đám mây</div><div class="detail-kpi-val">' + esc(quotaVal) + '</div><div class="detail-kpi-sub">' + esc(quotaSub) + '</div></div>' +
            '<div class="detail-kpi"><div class="detail-kpi-label">Dung lượng lưu trữ</div><div class="detail-kpi-val">' + esc(fmtBytes(u.storage_bytes)) + '</div><div class="detail-kpi-sub">Phiên trình duyệt &amp; tiện ích</div></div>' +
            '<div class="detail-kpi"><div class="detail-kpi-label">Thiết bị &amp; Phiên</div><div class="detail-kpi-val">' + esc(devVal) + '</div><div class="detail-kpi-sub">' + esc(devSub) + '</div></div>' +
            '<div class="detail-kpi"><div class="detail-kpi-label">Thời hạn bản quyền</div><div class="detail-kpi-val" style="font-size:15px;">' + esc(u.expires_at ? fmtDate(u.expires_at) : "Vĩnh viễn") + '</div><div class="detail-kpi-sub">' + esc(dInfo.label) + '</div><div class="progress-track"><div class="progress-fill ' + dInfo.barCls + '" style="width:' + dInfo.pct + '%"></div></div></div>' +
          '</div>';

        const tabBar =
          '<div class="detail-tabs">' +
            '<button type="button" class="tab-btn ' + (activeTab === "overview" ? "active" : "") + '" data-dt-tab="overview">Tổng quan &amp; Quyền hạn</button>' +
            '<button type="button" class="tab-btn ' + (activeTab === "sessions" ? "active" : "") + '" data-dt-tab="sessions">Thiết bị đăng nhập <span class="tab-count">' + sessions.length + '</span></button>' +
            '<button type="button" class="tab-btn ' + (activeTab === "profiles" ? "active" : "") + '" data-dt-tab="profiles">Hồ sơ đám mây <span class="tab-count">' + profiles.length + '</span></button>' +
            '<button type="button" class="tab-btn ' + (activeTab === "assets" ? "active" : "") + '" data-dt-tab="assets">Proxy, Thư mục &amp; Tiện ích <span class="tab-count">' + (proxies.length + folders.length + extensions.length) + '</span></button>' +
          '</div>';

        let tabContent = "";
        if (activeTab === "overview") {
          const rulesObj = u.rules || planMeta.rules || {};
          const ruleMatrixHtml =
            '<div class="rule-detail-grid">' +
              RULE_DEFS.map((d) => {
                const on = rulesObj[d.key] !== false;
                return (
                  '<div class="rule-detail-card ' + (on ? ('tone-' + d.tone) : 'is-off') + '" title="' + esc(d.desc) + '">' +
                    '<span style="display:inline-flex;align-items:center;gap:6px;min-width:0;">' + d.icon + '<span>' + esc(d.label) + '</span></span>' +
                    '<span class="badge ' + (on ? ('badge-' + d.tone) : 'badge-neutral') + '" style="padding:1px 7px;font-size:10.5px;">' + (on ? 'Bật' : 'Tắt') + '</span>' +
                  '</div>'
                );
              }).join("") +
            '</div>';

          tabContent =
            '<div class="handover-box">' +
              '<div class="handover-line"><span>Tên khách hàng</span><strong>' + esc(u.name) + '</strong></div>' +
              '<div class="handover-line"><span>Gói bản quyền</span><span>' + renderPlanBadge(u.plan_tier, u.expires_at) + '</span></div>' +
              '<div class="handover-line"><span>Tên đăng nhập</span><strong>' + esc(u.username) + '</strong></div>' +
              '<div class="handover-line"><span>Email đăng nhập</span><strong>' + esc(u.email || "Chưa gán") + '</strong></div>' +
              '<div class="handover-line"><span>Số điện thoại / Zalo</span><strong>' + esc(u.phone || "Chưa cập nhật") + '</strong></div>' +
              '<div class="handover-line"><span>Công ty / Nhóm</span><strong>' + esc(u.company || "Chưa cập nhật") + '</strong></div>' +
              '<div class="handover-line"><span>Giới hạn thiết bị</span><strong>' + esc(maxDev > 0 ? maxDev + " thiết bị đồng thời" : "Không giới hạn") + '</strong></div>' +
              '<div class="handover-line"><span>Ngày cấp tài khoản</span><strong>' + esc(fmtDateTime(u.created_at)) + '</strong></div>' +
              '<div class="handover-line"><span>Bắt đầu chu kỳ hiện tại</span><strong>' + esc(fmtDateTime(u.started_at || u.created_at)) + '</strong></div>' +
              '<div class="handover-line"><span>Thời hạn Key</span><strong>' + esc(expText) + '</strong></div>' +
              '<div class="handover-line"><span>Hoạt động gần nhất</span><strong>' + esc(u.last_seen_at ? fmtDateTime(u.last_seen_at) + " (" + fmtRelative(u.last_seen_at) + ")" : "Chưa đăng nhập") + '</strong></div>' +
              '<div class="handover-line"><span>Đồng bộ hồ sơ cuối</span><strong>' + esc(u.last_sync_at ? fmtDateTime(u.last_sync_at) + " (" + fmtRelative(u.last_sync_at) + ")" : "Chưa đồng bộ") + '</strong></div>' +
              '<div class="handover-line"><span>Ghi chú quản trị</span><strong>' + esc(u.note || "Không có ghi chú") + '</strong></div>' +
            '</div>' +
            '<div style="font-size:12.5px;font-weight:700;color:var(--color-ink-2);margin-top:2px;">Quyền hạn tính năng (Rules) của tài khoản</div>' +
            ruleMatrixHtml +
            '<div style="font-size:12.5px;font-weight:700;color:var(--color-ink-2);margin-top:2px;">Thống kê tài nguyên đã đồng bộ lên đám mây</div>' +
            '<div class="res-grid tabular">' +
              '<div class="res-cell"><span>Hồ sơ</span><strong>' + Number(u.profile_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Proxy</span><strong>' + Number(u.proxy_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Thư mục</span><strong>' + Number(u.folder_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Tiện ích mở rộng</span><strong>' + Number(u.extension_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Dấu trang</span><strong>' + Number(u.bookmark_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Kịch bản tự động</span><strong>' + Number(u.automation_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Thẻ phân loại</span><strong>' + Number(u.tag_count || 0) + '</strong></div>' +
              '<div class="res-cell"><span>Hồ sơ đang mở</span><strong>' + Number(u.open_lease_count || 0) + '</strong></div>' +
            '</div>';
        } else if (activeTab === "sessions") {
          if (sessions.length === 0) {
            tabContent = '<div class="empty-box" style="padding:28px;"><h3>Chưa có thiết bị nào đăng nhập</h3><p>Các máy tính đăng nhập bằng tài khoản này sẽ hiển thị tại đây.</p></div>';
          } else {
            tabContent =
              '<div class="table-scroll"><table class="detail-table"><thead><tr>' +
                '<th>Thiết bị</th><th>Mã thiết bị</th><th>Đăng nhập lúc</th><th>Hoạt động cuối</th><th style="text-align:right;">Thao tác</th>' +
              '</tr></thead><tbody>' +
              sessions.map((s) =>
                '<tr>' +
                  '<td><strong>' + esc(s.device_name || "LPBrowser PC") + '</strong></td>' +
                  '<td class="mono" style="color:var(--color-ink-3);">' + esc(s.device_id ? s.device_id.slice(0, 22) : s.session_id) + '</td>' +
                  '<td>' + esc(fmtDateTime(s.created_at)) + '</td>' +
                  '<td title="' + esc(fmtDateTime(s.last_seen_at)) + '">' + esc(fmtRelative(s.last_seen_at)) + '</td>' +
                  '<td style="text-align:right;"><button type="button" class="btn btn-danger btn-xs" data-kick-session="' + esc(s.session_id) + '">Đăng xuất thiết bị</button></td>' +
                '</tr>'
              ).join("") +
              '</tbody></table></div>';
          }
        } else if (activeTab === "profiles") {
          if (profiles.length === 0) {
            tabContent = '<div class="empty-box" style="padding:28px;"><h3>Chưa có hồ sơ đám mây</h3><p>Người dùng chưa đồng bộ hồ sơ nào lên máy chủ.</p></div>';
          } else {
            tabContent =
              '<div class="table-scroll"><table class="detail-table tabular"><thead><tr>' +
                '<th>Tên hồ sơ</th><th>Thư mục</th><th>Trạng thái</th><th>Phiên bản</th><th>Dung lượng</th><th>Cập nhật cuối</th>' +
              '</tr></thead><tbody>' +
              profiles.map((p) =>
                '<tr>' +
                  '<td><div style="font-weight:600;">' + esc(p.name) + '</div><div class="mono" style="font-size:11px;color:var(--color-ink-3);">' + esc(p.id) + (p.has_proxy ? ' | Có Proxy' : '') + '</div></td>' +
                  '<td>' + esc(p.folder || "Mặc định") + '</td>' +
                  '<td>' + (p.open_on
                    ? '<span class="badge badge-success"><span class="status-dot"></span>Đang mở: ' + esc(p.open_on.device_name) + '</span>'
                    : '<span class="badge badge-neutral">Đang đóng</span>') + '</td>' +
                  '<td class="mono">r' + Number(p.revision || 1) + ' / s' + Number(p.session_rev || 0) + '</td>' +
                  '<td>' + esc(fmtBytes(p.session_size)) + '</td>' +
                  '<td title="' + esc(fmtDateTime(p.updated_at)) + '">' + esc(fmtRelative(p.updated_at)) + '</td>' +
                '</tr>'
              ).join("") +
              '</tbody></table></div>';
          }
        } else {
          const proxyBlock = proxies.length === 0
            ? '<p class="field-hint" style="margin:0;">Chưa có Proxy nào được đồng bộ.</p>'
            : '<div class="table-scroll" style="max-height:160px;"><table class="detail-table"><thead><tr><th>Tên Proxy</th><th>Giao thức</th><th>Quốc gia</th><th>Cập nhật</th></tr></thead><tbody>' +
              proxies.map((pr) =>
                '<tr><td><strong>' + esc(pr.name) + '</strong></td><td class="mono">' + esc((pr.kind || "socks5").toUpperCase()) + '</td><td>' + esc(pr.country || "—") + '</td><td>' + esc(fmtRelative(pr.updated_at)) + '</td></tr>'
              ).join("") + '</tbody></table></div>';

          const folderBlock = folders.length === 0
            ? '<p class="field-hint" style="margin:0;">Chưa có thư mục tùy chỉnh nào.</p>'
            : '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + folders.map((f) => '<span class="mini-pill">' + esc(f.name) + '</span>').join("") + '</div>';

          const extBlock = extensions.length === 0
            ? '<p class="field-hint" style="margin:0;">Chưa có tiện ích mở rộng nào được đồng bộ.</p>'
            : '<div class="table-scroll" style="max-height:150px;"><table class="detail-table"><thead><tr><th>Tên tiện ích</th><th>Mã ID</th><th>Dung lượng gói</th><th>Cập nhật</th></tr></thead><tbody>' +
              extensions.map((ex) =>
                '<tr><td><strong>' + esc(ex.name) + '</strong></td><td class="mono">' + esc(ex.id) + '</td><td>' + esc(fmtBytes(ex.package_size)) + '</td><td>' + esc(fmtRelative(ex.updated_at)) + '</td></tr>'
              ).join("") + '</tbody></table></div>';

          tabContent =
            '<div style="font-size:12.5px;font-weight:700;color:var(--color-ink-2);">Danh sách Proxy (' + proxies.length + ')</div>' + proxyBlock +
            '<div style="font-size:12.5px;font-weight:700;color:var(--color-ink-2);margin-top:4px;">Thư mục (' + folders.length + ')</div>' + folderBlock +
            '<div style="font-size:12.5px;font-weight:700;color:var(--color-ink-2);margin-top:4px;">Tiện ích mở rộng (' + extensions.length + ')</div>' + extBlock;
        }

        $("modalBody").innerHTML = headerStrip + kpiRow + tabBar + tabContent;

        $("modalFoot").innerHTML =
          '<button id="dtRevokeAll" type="button" class="btn btn-danger btn-sm" style="margin-right:auto;">Đăng xuất toàn bộ thiết bị</button>' +
          '<button id="dtRefresh" type="button" class="btn btn-outline btn-sm">Tải lại</button>' +
          '<button id="dtEdit" type="button" class="btn btn-primary btn-sm">Sửa / Gia hạn Key</button>' +
          '<button id="dtClose" type="button" class="btn btn-ghost btn-sm">Đóng</button>';

        $("modalBody").querySelectorAll("[data-dt-copy]").forEach((el) => {
          el.onclick = () => copyText(el.getAttribute("data-dt-copy"));
        });
        $("modalBody").querySelectorAll("[data-dt-tab]").forEach((el) => {
          el.onclick = () => renderDetailModalContent(detail, el.getAttribute("data-dt-tab"));
        });
        $("modalBody").querySelectorAll("[data-kick-session]").forEach((el) => {
          el.onclick = async () => {
            const sid = el.getAttribute("data-kick-session");
            el.disabled = true;
            const delRes = await api("DELETE", "/admin/users/" + encodeURIComponent(u.id) + "/sessions/" + encodeURIComponent(sid));
            if (!delRes.ok) {
              el.disabled = false;
              setModalError(translateApiError(delRes.data));
              return;
            }
            showToast("Đã đăng xuất thiết bị khỏi tài khoản " + u.name);
            await openDetailModal(u.id, "sessions");
          };
        });

        $("dtRevokeAll").onclick = async () => {
          $("dtRevokeAll").disabled = true;
          const r = await api("PUT", "/admin/users/" + encodeURIComponent(u.id) + "/credentials", { revoke_sessions: true });
          $("dtRevokeAll").disabled = false;
          if (!r.ok) {
            setModalError(translateApiError(r.data));
            return;
          }
          showToast("Đã đăng xuất toàn bộ thiết bị của " + u.name);
          await openDetailModal(u.id, "sessions");
        };
        $("dtRefresh").onclick = () => openDetailModal(u.id, activeTab);
        $("dtEdit").onclick = () => openEditModal(u);
        $("dtClose").onclick = closeModal;
      }

      // Recent Activity Modal
      function openRecentActivityModal() {
        const list = overview?.recent_sessions || [];
        $("modalTitle").textContent = "Hoạt động đăng nhập gần đây trên hệ thống";
        setModalError("");
        if (list.length === 0) {
          $("modalBody").innerHTML = '<div class="empty-box" style="padding:28px;"><h3>Chưa có phiên hoạt động nào</h3><p>Khi người dùng đăng nhập LPBrowser, lịch sử thiết bị sẽ hiển thị tại đây.</p></div>';
        } else {
          $("modalBody").innerHTML =
            '<div class="table-scroll"><table class="detail-table"><thead><tr>' +
              '<th>Khách hàng</th><th>Thiết bị</th><th>Đăng nhập lúc</th><th>Hoạt động cuối</th><th style="text-align:right;">Xem</th>' +
            '</tr></thead><tbody>' +
            list.map((s) =>
              '<tr>' +
                '<td><strong>' + esc(s.user_name) + '</strong><div class="mono" style="font-size:11px;color:var(--color-ink-3);">@' + esc(s.username) + '</div></td>' +
                '<td>' + esc(s.device_name || "LPBrowser PC") + '</td>' +
                '<td>' + esc(fmtDateTime(s.created_at)) + '</td>' +
                '<td title="' + esc(fmtDateTime(s.last_seen_at)) + '">' + esc(fmtRelative(s.last_seen_at)) + '</td>' +
                '<td style="text-align:right;"><button type="button" class="btn btn-soft btn-xs" data-act-user="' + esc(s.user_id) + '">Chi tiết</button></td>' +
              '</tr>'
            ).join("") +
            '</tbody></table></div>';
          $("modalBody").querySelectorAll("[data-act-user]").forEach((btn) => {
            btn.onclick = () => openDetailModal(btn.getAttribute("data-act-user"), "sessions");
          });
        }
        $("modalFoot").innerHTML = '<button id="actClose" type="button" class="btn btn-outline">Đóng</button>';
        $("actClose").onclick = closeModal;
        openModalShell(true);
      }

      // Export CSV
      function exportUsersCsv() {
        const now = Math.floor(Date.now() / 1000);
        const headers = [
          "ID", "TenKhachHang", "GoiBanQuyen", "Username", "Email", "SoDienThoai", "CongTy",
          "TrangThai", "NgayCap", "HetHan", "HoSoDaDung", "GioiHanHoSo", "GioiHanThietBi",
          "QuyenHanRules", "DungLuong_MB", "Proxy", "ThuMuc", "TienIch",
          "ThietBiDangNhap", "HoSoDangMo", "HoatDongCuoi", "GhiChu"
        ];
        const csvEsc = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
        const rows = users.map((u) => {
          const st = userState(u, now);
          const pMeta = getPlanMeta(u.plan_tier, u.expires_at);
          const rObj = u.rules || pMeta.rules || {};
          const enabledRules = RULE_DEFS.filter((d) => rObj[d.key] !== false).map((d) => d.short).join(" | ");
          const stLabel = st === "disabled" ? "Da khoa" : st === "expired" ? "Het han" : st === "soon" ? "Sap het han" : "Hoat dong";
          return [
            u.id,
            u.name,
            pMeta.label,
            u.username,
            u.email || "",
            u.phone || "",
            u.company || "",
            stLabel,
            fmtDateTime(u.created_at),
            u.expires_at ? fmtDateTime(u.expires_at) : "Vinh vien",
            u.profile_count || 0,
            u.max_profiles > 0 ? u.max_profiles : "Khong gioi han",
            u.max_devices > 0 ? u.max_devices : "Khong gioi han",
            enabledRules,
            ((Number(u.storage_bytes || 0)) / (1024 * 1024)).toFixed(2),
            u.proxy_count || 0,
            u.folder_count || 0,
            u.extension_count || 0,
            u.device_count || 0,
            u.open_lease_count || 0,
            u.last_seen_at ? fmtDateTime(u.last_seen_at) : "",
            u.note || "",
          ].map(csvEsc).join(",");
        });
        const bom = "\\uFEFF";
        const blob = new Blob([bom + headers.join(",") + "\\n" + rows.join("\\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "lpbrowser-users-" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast("Đã xuất danh sách " + users.length + " tài khoản ra tệp CSV");
      }

      // Event delegation on user list
      $("userListBody").addEventListener("click", async (e) => {
        const copyBtn = e.target.closest("[data-copy]");
        if (copyBtn) {
          copyText(copyBtn.getAttribute("data-copy"));
          return;
        }
        const detailBtn = e.target.closest("[data-detail-id]");
        if (detailBtn) {
          openDetailModal(detailBtn.getAttribute("data-detail-id"), "overview");
          return;
        }
        const plusBtn = e.target.closest("[data-plus30-id]");
        if (plusBtn) {
          const u = users.find((x) => x.id === plusBtn.getAttribute("data-plus30-id"));
          if (!u) return;
          plusBtn.disabled = true;
          const now = Math.floor(Date.now() / 1000);
          const anchor = u.expires_at && u.expires_at > now ? u.expires_at : now;
          const res = await api("PUT", "/admin/users/" + encodeURIComponent(u.id) + "/credentials", {
            expires_at: anchor + 30 * 86400,
          });
          plusBtn.disabled = false;
          if (res.ok) {
            users = users.map((x) => (x.id === u.id ? res.data : x));
            renderDashboard();
            showToast("Đã gia hạn thêm +30 ngày cho " + u.name);
          } else {
            showToast(translateApiError(res.data));
          }
          return;
        }
        const editBtn = e.target.closest("[data-edit-id]");
        if (editBtn) {
          const u = users.find((x) => x.id === editBtn.getAttribute("data-edit-id"));
          if (u) openEditModal(u);
          return;
        }
        const delBtn = e.target.closest("[data-del-id]");
        if (delBtn) {
          const u = users.find((x) => x.id === delBtn.getAttribute("data-del-id"));
          if (u) openDeleteModal(u);
        }
      });

      $("userListBody").addEventListener("change", async (e) => {
        const toggle = e.target.closest("[data-toggle-id]");
        if (!toggle) return;
        const id = toggle.getAttribute("data-toggle-id");
        const active = toggle.checked;
        const res = await api("PATCH", "/admin/users/" + encodeURIComponent(id), { active });
        if (res.ok) {
          users = users.map((x) => (x.id === id ? res.data : x));
          renderDashboard();
          showToast(active ? "Đã mở khóa tài khoản" : "Đã tạm khóa tài khoản");
        } else {
          toggle.checked = !active;
          showToast(translateApiError(res.data));
        }
      });

      // Tabs, Sort & Search
      document.querySelectorAll(".tab-btn[data-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".tab-btn[data-filter]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          currentFilter = btn.getAttribute("data-filter") || "all";
          renderDashboard();
        });
      });
      $("searchInput").addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderDashboard();
      });
      $("sortSelect").addEventListener("change", (e) => {
        currentSort = e.target.value;
        renderDashboard();
      });
      if ($("planFilterSelect")) {
        $("planFilterSelect").addEventListener("change", (e) => {
          currentPlanFilter = e.target.value || "all";
          renderDashboard();
        });
      }
      if ($("planLegendBar")) {
        $("planLegendBar").addEventListener("click", (e) => {
          const chip = e.target.closest("[data-plan-filter]");
          if (!chip) return;
          const next = chip.getAttribute("data-plan-filter") || "all";
          currentPlanFilter = currentPlanFilter === next && next !== "all" ? "all" : next;
          renderDashboard();
        });
      }
      $("refreshBtn").addEventListener("click", () => loadAllData());
      $("recentActivityBtn").addEventListener("click", openRecentActivityModal);
      $("exportCsvBtn").addEventListener("click", exportUsersCsv);

      function buildPlanPickerHtml(selectedId) {
        return '<div class="plan-picker-grid" id="planPickerGrid">' +
          PLAN_ORDER.map((pid) => {
            const m = PLAN_META[pid];
            const sub = m.days === "0" ? "Vĩnh viễn" : m.days + " ngày";
            const sel = pid === selectedId ? " selected" : "";
            return (
              '<button type="button" class="plan-opt tone-' + m.tone + sel + '" data-pick-plan="' + m.id + '">' +
                m.icon +
                '<span>' + esc(m.label) + '<span class="plan-opt-sub">' + esc(sub) + '</span></span>' +
              '</button>'
            );
          }).join("") +
        '</div>';
      }

      function buildRuleTogglesHtml(rulesState) {
        return '<div class="rule-toggle-grid" id="ruleToggleGrid">' +
          RULE_DEFS.map((d) => {
            const on = rulesState[d.key] !== false;
            return (
              '<button type="button" class="rule-toggle tone-' + d.tone + (on ? " is-on" : "") + '" data-rule-key="' + d.key + '" title="' + esc(d.desc) + '">' +
                '<span class="rule-toggle-left">' + d.icon + '<span>' + esc(d.label) + '</span></span>' +
                '<span class="rule-toggle-state">' + (on ? "Bật" : "Tắt") + '</span>' +
              '</button>'
            );
          }).join("") +
        '</div>';
      }

      function syncRuleToggleButtons(rulesState) {
        const grid = $("ruleToggleGrid");
        if (!grid) return;
        grid.querySelectorAll("[data-rule-key]").forEach((btn) => {
          const key = btn.getAttribute("data-rule-key");
          const on = rulesState[key] !== false;
          btn.classList.toggle("is-on", on);
          const stateEl = btn.querySelector(".rule-toggle-state");
          if (stateEl) stateEl.textContent = on ? "Bật" : "Tắt";
        });
      }

      function showHandoverModal(user, password) {
        $("modalTitle").textContent = "Phiếu bàn giao tài khoản / Key";
        setModalError("");
        const pMeta = getPlanMeta(user.plan_tier, user.expires_at);
        const expWord = user.expires_at ? fmtDate(user.expires_at) : "Vĩnh viễn";
        const quotaWord = user.max_profiles > 0 ? String(user.max_profiles) + " hồ sơ" : "Không giới hạn";
        const devWord = user.max_devices > 0 ? String(user.max_devices) + " thiết bị" : "Không giới hạn";
        const rObj = user.rules || pMeta.rules || {};
        const enabledRuleNames = RULE_DEFS.filter((d) => rObj[d.key] !== false).map((d) => d.label);
        const copyBlock = [
          "LPBrowser — " + user.name,
          "Gói bản quyền: " + pMeta.label,
          ...(user.username ? ["Tên đăng nhập: " + user.username] : []),
          ...(user.email ? ["Email đăng nhập: " + user.email] : []),
          ...(user.phone ? ["SĐT / Zalo: " + user.phone] : []),
          ...(user.company ? ["Công ty / Nhóm: " + user.company] : []),
          "Mã Key / Mật khẩu: " + password,
          "Thời hạn sử dụng: " + expWord,
          "Giới hạn hồ sơ: " + quotaWord,
          "Giới hạn thiết bị: " + devWord,
          "Quyền hạn tính năng: " + (enabledRuleNames.length ? enabledRuleNames.join(", ") : "Cơ bản"),
        ].join("\\n");

        $("modalBody").innerHTML =
          '<div class="handover-box">' +
            '<div class="handover-line"><span>Khách hàng</span><strong>' + esc(user.name) + '</strong></div>' +
            '<div class="handover-line"><span>Gói bản quyền</span><span>' + renderPlanBadge(user.plan_tier, user.expires_at) + '</span></div>' +
            (user.username ? '<div class="handover-line"><span>Tên đăng nhập</span><strong>' + esc(user.username) + '</strong></div>' : '') +
            (user.email ? '<div class="handover-line"><span>Email đăng nhập</span><strong>' + esc(user.email) + '</strong></div>' : '') +
            (user.phone ? '<div class="handover-line"><span>SĐT / Zalo</span><strong>' + esc(user.phone) + '</strong></div>' : '') +
            (user.company ? '<div class="handover-line"><span>Công ty / Nhóm</span><strong>' + esc(user.company) + '</strong></div>' : '') +
            '<div class="handover-line"><span>Mã Key / Mật khẩu</span><strong>' + esc(password) + '</strong></div>' +
            '<div class="handover-line"><span>Thời hạn sử dụng</span><strong>' + esc(expWord) + '</strong></div>' +
            '<div class="handover-line"><span>Giới hạn hồ sơ</span><strong>' + esc(quotaWord) + '</strong></div>' +
            '<div class="handover-line"><span>Giới hạn thiết bị</span><strong>' + esc(devWord) + '</strong></div>' +
          '</div>' +
          '<div><div style="font-size:12px;font-weight:600;color:var(--color-ink-2);margin-bottom:4px;">Quyền hạn tính năng (Rules)</div>' +
            renderRulePills(user.rules, true) +
          '</div>' +
          '<p class="field-hint" style="margin:0;">Gửi thông tin này cho khách hàng. Ứng dụng LPBrowser tự động kết nối máy chủ https://brower.phamlam.io.vn, người dùng có thể đăng nhập bằng Tên đăng nhập hoặc Email.</p>';

        $("modalFoot").innerHTML =
          '<button id="copySlipBtn" type="button" class="btn btn-primary">Sao chép phiếu bàn giao</button>' +
          '<button id="doneSlipBtn" type="button" class="btn btn-outline">Hoàn tất</button>';

        $("copySlipBtn").onclick = () => copyText(copyBlock, "Đã sao chép phiếu bàn giao");
        $("doneSlipBtn").onclick = closeModal;
        openModalShell(false);
      }

      function openCreateModal() {
        $("modalTitle").textContent = "Cấp tài khoản & Key sử dụng mới";
        setModalError("");
        const initialKey = generateSoftwareKey();
        let selectedPlan = "starter";
        let rulesState = Object.assign({}, PLAN_META[selectedPlan].rules);

        $("modalBody").innerHTML =
          '<div class="field"><label>Gói bản quyền (License Plan)</label>' +
            buildPlanPickerHtml(selectedPlan) +
          '</div>' +
          '<div class="field"><label>Tên khách hàng / người dùng</label>' +
            '<input id="mName" class="input" type="text" placeholder="Ví dụ: Khách hàng VIP 01" /></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Tên đăng nhập (Username)</label>' +
              '<input id="mUser" class="input" type="text" placeholder="Tự lấy theo tên/email nếu trống…" /></div>' +
            '<div class="field"><label>Email đăng nhập</label>' +
              '<input id="mEmail" class="input" type="email" placeholder="khachhang@gmail.com" /></div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Số điện thoại / Zalo</label>' +
              '<input id="mPhone" class="input" type="text" placeholder="Ví dụ: 0912 345 678" /></div>' +
            '<div class="field"><label>Công ty / Nhóm làm việc</label>' +
              '<input id="mCompany" class="input" type="text" placeholder="Ví dụ: Team Ads HN" /></div>' +
          '</div>' +
          '<div class="key-row">' +
            '<div class="field"><label>Mã Key / Mật khẩu</label>' +
              '<input id="mPass" class="input mono" type="text" value="' + esc(initialKey) + '" /></div>' +
            '<button id="mGenKey" type="button" class="btn btn-outline">Đổi Key</button>' +
          '</div>' +
          '<div class="grid-3">' +
            '<div class="field"><label>Thời hạn sử dụng</label>' +
              '<select id="mDur" class="select">' +
                '<option value="1">1 ngày (24 giờ)</option>' +
                '<option value="7">7 ngày</option>' +
                '<option value="30" selected>30 ngày</option>' +
                '<option value="90">90 ngày</option>' +
                '<option value="180">180 ngày</option>' +
                '<option value="365">365 ngày</option>' +
                '<option value="0">Vĩnh viễn</option>' +
                '<option value="custom">Tùy chỉnh…</option>' +
              '</select></div>' +
            '<div class="field"><label>Giới hạn hồ sơ (0=∞)</label>' +
              '<input id="mQuota" class="input" type="number" min="0" value="' + PLAN_META[selectedPlan].quota + '" /></div>' +
            '<div class="field"><label>Giới hạn máy (0=∞)</label>' +
              '<input id="mDevices" class="input" type="number" min="0" value="' + PLAN_META[selectedPlan].devices + '" /></div>' +
          '</div>' +
          '<div id="mCustomWrap" class="field hidden"><label>Số ngày sử dụng tùy chỉnh</label>' +
            '<input id="mCustomDays" class="input" type="number" min="1" value="30" /></div>' +
          '<div class="field"><label>Quyền hạn &amp; Rules tài khoản</label>' +
            buildRuleTogglesHtml(rulesState) +
          '</div>' +
          '<div class="field"><label>Ghi chú gói cước / liên hệ</label>' +
            '<input id="mNote" class="input" type="text" placeholder="Ví dụ: Thanh toán chuyển khoản ngày hôm nay…" /></div>';

        $("modalFoot").innerHTML =
          '<button id="mCancel" type="button" class="btn btn-ghost">Hủy</button>' +
          '<button id="mSubmit" type="button" class="btn btn-primary">Cấp tài khoản</button>';

        $("planPickerGrid").addEventListener("click", (e) => {
          const btn = e.target.closest("[data-pick-plan]");
          if (!btn) return;
          selectedPlan = btn.getAttribute("data-pick-plan");
          const m = PLAN_META[selectedPlan];
          $("planPickerGrid").querySelectorAll("[data-pick-plan]").forEach((b) => {
            b.classList.toggle("selected", b.getAttribute("data-pick-plan") === selectedPlan);
          });
          $("mDur").value = m.days;
          $("mCustomWrap").classList.add("hidden");
          $("mQuota").value = String(m.quota);
          $("mDevices").value = String(m.devices);
          rulesState = Object.assign({}, m.rules);
          syncRuleToggleButtons(rulesState);
        });

        $("ruleToggleGrid").addEventListener("click", (e) => {
          const btn = e.target.closest("[data-rule-key]");
          if (!btn) return;
          const key = btn.getAttribute("data-rule-key");
          rulesState[key] = !(rulesState[key] !== false);
          syncRuleToggleButtons(rulesState);
        });

        let userEdited = false;
        $("mUser").oninput = () => { userEdited = true; };
        $("mName").oninput = (e) => {
          if (!userEdited) $("mUser").value = suggestUsername(e.target.value);
        };
        $("mEmail").oninput = (e) => {
          if (!userEdited && !$("mName").value.trim()) $("mUser").value = suggestUsername(e.target.value);
        };
        $("mGenKey").onclick = () => { $("mPass").value = generateSoftwareKey(); };
        $("mDur").onchange = (e) => {
          $("mCustomWrap").classList.toggle("hidden", e.target.value !== "custom");
        };
        $("mCancel").onclick = closeModal;
        $("mSubmit").onclick = async () => {
          const name = $("mName").value.trim();
          const username = $("mUser").value.trim();
          const email = $("mEmail").value.trim();
          const phone = $("mPhone").value.trim();
          const company = $("mCompany").value.trim();
          const password = $("mPass").value;
          const dur = $("mDur").value;
          const quota = Math.max(0, parseInt($("mQuota").value || "0", 10) || 0);
          const maxDevices = Math.max(0, parseInt($("mDevices").value || "0", 10) || 0);
          const note = $("mNote").value.trim();

          if (!username && !email) {
            setModalError("Vui lòng nhập Tên đăng nhập hoặc Email.");
            return;
          }
          const now = Math.floor(Date.now() / 1000);
          let expiresAt = null;
          if (dur === "custom") {
            const d = Math.max(1, parseInt($("mCustomDays").value || "30", 10) || 30);
            expiresAt = now + d * 86400;
          } else if (dur !== "0") {
            expiresAt = now + parseInt(dur, 10) * 86400;
          }

          $("mSubmit").disabled = true;
          const res = await api("POST", "/admin/users", {
            name: name || username || email,
            username: username || undefined,
            email: email || undefined,
            phone,
            company,
            plan_tier: selectedPlan,
            rules: rulesState,
            password,
            expires_at: expiresAt,
            max_profiles: quota,
            max_devices: maxDevices,
            note,
          });
          $("mSubmit").disabled = false;
          if (!res.ok) {
            setModalError(translateApiError(res.data));
            return;
          }
          users = [res.data, ...users];
          renderDashboard();
          showHandoverModal(res.data, password);
        };

        openModalShell(false);
        $("mName").focus();
      }

      function openEditModal(u) {
        $("modalTitle").textContent = "Quản lý tài khoản — " + u.name;
        setModalError("");
        let selectedPlan = getPlanMeta(u.plan_tier, u.expires_at).id;
        let rulesState = Object.assign({}, PLAN_META[selectedPlan].rules, u.rules || {});

        $("modalBody").innerHTML =
          '<div class="field"><label>Gói bản quyền (License Plan)</label>' +
            buildPlanPickerHtml(selectedPlan) +
          '</div>' +
          '<div class="field"><label>Tên khách hàng / người dùng</label>' +
            '<input id="eName" class="input" type="text" value="' + esc(u.name) + '" /></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Tên đăng nhập (Username)</label>' +
              '<input id="eUser" class="input" type="text" value="' + esc(u.username || "") + '" /></div>' +
            '<div class="field"><label>Email đăng nhập</label>' +
              '<input id="eEmail" class="input" type="email" value="' + esc(u.email || "") + '" placeholder="khachhang@gmail.com" /></div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Số điện thoại / Zalo</label>' +
              '<input id="ePhone" class="input" type="text" value="' + esc(u.phone || "") + '" placeholder="Ví dụ: 0912 345 678" /></div>' +
            '<div class="field"><label>Công ty / Nhóm làm việc</label>' +
              '<input id="eCompany" class="input" type="text" value="' + esc(u.company || "") + '" placeholder="Ví dụ: Team Ads HN" /></div>' +
          '</div>' +
          '<div class="grid-3">' +
            '<div class="field"><label>Gia hạn thời gian</label>' +
              '<select id="eRenew" class="select">' +
                '<option value="keep">Giữ nguyên (' + esc(u.expires_at ? fmtDate(u.expires_at) : "Vĩnh viễn") + ')</option>' +
                '<option value="+7">Cộng +7 ngày</option>' +
                '<option value="+30">Cộng +30 ngày</option>' +
                '<option value="+90">Cộng +90 ngày</option>' +
                '<option value="+180">Cộng +180 ngày</option>' +
                '<option value="+365">Cộng +365 ngày</option>' +
                '<option value="custom">Cộng tùy chỉnh…</option>' +
                '<option value="lifetime">Chuyển Vĩnh viễn</option>' +
              '</select></div>' +
            '<div class="field"><label>Giới hạn hồ sơ (0=∞)</label>' +
              '<input id="eQuota" class="input" type="number" min="0" value="' + Number(u.max_profiles || 0) + '" /></div>' +
            '<div class="field"><label>Giới hạn máy (0=∞)</label>' +
              '<input id="eDevices" class="input" type="number" min="0" value="' + Number(u.max_devices || 0) + '" /></div>' +
          '</div>' +
          '<div id="eCustomWrap" class="field hidden"><label>Số ngày gia hạn thêm</label>' +
            '<input id="eCustomDays" class="input" type="number" min="1" value="30" /></div>' +
          '<div class="field">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
              '<label style="margin:0;">Quyền hạn &amp; Rules tài khoản</label>' +
              '<button id="eApplyPlanDefaults" type="button" class="btn btn-soft btn-xs">Áp dụng mặc định gói đang chọn</button>' +
            '</div>' +
            buildRuleTogglesHtml(rulesState) +
          '</div>' +
          '<div class="key-row">' +
            '<div class="field"><label>Cấp lại Key / Mật khẩu mới (để trống nếu giữ nguyên)</label>' +
              '<input id="ePass" class="input mono" type="text" placeholder="Giữ nguyên mật khẩu hiện tại…" /></div>' +
            '<button id="eGenKey" type="button" class="btn btn-outline">Tạo Key mới</button>' +
          '</div>' +
          '<div class="field"><label>Ghi chú gói cước / liên hệ</label>' +
            '<input id="eNote" class="input" type="text" value="' + esc(u.note || "") + '" /></div>' +
          '<label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">' +
            '<input id="eRevoke" type="checkbox" /> Đăng xuất toàn bộ thiết bị đang mở của tài khoản này' +
          '</label>';

        $("modalFoot").innerHTML =
          '<button id="eCancel" type="button" class="btn btn-ghost">Hủy</button>' +
          '<button id="eSubmit" type="button" class="btn btn-primary">Lưu thay đổi</button>';

        $("planPickerGrid").addEventListener("click", (e) => {
          const btn = e.target.closest("[data-pick-plan]");
          if (!btn) return;
          selectedPlan = btn.getAttribute("data-pick-plan");
          $("planPickerGrid").querySelectorAll("[data-pick-plan]").forEach((b) => {
            b.classList.toggle("selected", b.getAttribute("data-pick-plan") === selectedPlan);
          });
        });

        $("eApplyPlanDefaults").onclick = () => {
          const m = PLAN_META[selectedPlan];
          $("eQuota").value = String(m.quota);
          $("eDevices").value = String(m.devices);
          rulesState = Object.assign({}, m.rules);
          syncRuleToggleButtons(rulesState);
          showToast("Đã áp dụng thông số mặc định của gói " + m.label);
        };

        $("ruleToggleGrid").addEventListener("click", (e) => {
          const btn = e.target.closest("[data-rule-key]");
          if (!btn) return;
          const key = btn.getAttribute("data-rule-key");
          rulesState[key] = !(rulesState[key] !== false);
          syncRuleToggleButtons(rulesState);
        });

        $("eGenKey").onclick = () => { $("ePass").value = generateSoftwareKey(); };
        $("eRenew").onchange = (e) => {
          $("eCustomWrap").classList.toggle("hidden", e.target.value !== "custom");
        };
        $("eCancel").onclick = closeModal;
        $("eSubmit").onclick = async () => {
          const body = {
            name: $("eName").value.trim() || u.name,
            username: $("eUser").value.trim() || u.username,
            email: $("eEmail").value.trim(),
            phone: $("ePhone").value.trim(),
            company: $("eCompany").value.trim(),
            plan_tier: selectedPlan,
            rules: rulesState,
            max_profiles: Math.max(0, parseInt($("eQuota").value || "0", 10) || 0),
            max_devices: Math.max(0, parseInt($("eDevices").value || "0", 10) || 0),
            note: $("eNote").value.trim(),
            revoke_sessions: $("eRevoke").checked,
          };
          const newPass = $("ePass").value;
          if (newPass) body.password = newPass;

          const renew = $("eRenew").value;
          const now = Math.floor(Date.now() / 1000);
          const anchor = u.expires_at && u.expires_at > now ? u.expires_at : now;
          if (renew === "lifetime") {
            body.expires_at = null;
          } else if (renew === "custom") {
            const d = Math.max(1, parseInt($("eCustomDays").value || "30", 10) || 30);
            body.expires_at = anchor + d * 86400;
          } else if (renew.startsWith("+")) {
            body.expires_at = anchor + parseInt(renew.slice(1), 10) * 86400;
          }

          $("eSubmit").disabled = true;
          const res = await api("PUT", "/admin/users/" + encodeURIComponent(u.id) + "/credentials", body);
          $("eSubmit").disabled = false;
          if (!res.ok) {
            setModalError(translateApiError(res.data));
            return;
          }
          users = users.map((x) => (x.id === u.id ? res.data : x));
          renderDashboard();
          if (newPass) {
            showHandoverModal(res.data, newPass);
          } else {
            closeModal();
            showToast("Đã cập nhật tài khoản " + res.data.name);
          }
        };

        openModalShell(false);
      }

      function openDeleteModal(u) {
        $("modalTitle").textContent = "Xóa vĩnh viễn tài khoản?";
        setModalError("");
        $("modalBody").innerHTML =
          '<p style="margin:0;">Bạn sắp xóa tài khoản <strong>' + esc(u.name) + '</strong> (@' + esc(u.username || u.id) + '). ' +
          'Toàn bộ <strong>' + Number(u.profile_count || 0) + ' hồ sơ</strong> (' + esc(fmtBytes(u.storage_bytes)) + ') và dữ liệu đám mây của tài khoản này sẽ bị xóa vĩnh viễn và không thể khôi phục.</p>';
        $("modalFoot").innerHTML =
          '<button id="dCancel" type="button" class="btn btn-ghost">Hủy</button>' +
          '<button id="dConfirm" type="button" class="btn btn-danger">Xóa vĩnh viễn</button>';
        $("dCancel").onclick = closeModal;
        $("dConfirm").onclick = async () => {
          $("dConfirm").disabled = true;
          const res = await api("DELETE", "/admin/users/" + encodeURIComponent(u.id));
          $("dConfirm").disabled = false;
          if (!res.ok) {
            setModalError(translateApiError(res.data));
            return;
          }
          users = users.filter((x) => x.id !== u.id);
          renderDashboard();
          closeModal();
          showToast("Đã xóa tài khoản " + u.name);
        };
        openModalShell(false);
      }

      async function openAdminSelfModal() {
        const res = await api("GET", "/admin/account");
        if (!res.ok) {
          showToast(translateApiError(res.data));
          return;
        }
        $("modalTitle").textContent = "Tài khoản quản trị Admin";
        setModalError("");
        $("modalBody").innerHTML =
          '<div class="field"><label>Tên đăng nhập Admin</label>' +
            '<input id="aUser" class="input" type="text" value="' + esc(res.data.username || "admin") + '" /></div>' +
          '<div class="field"><label>Email Admin (có thể dùng để đăng nhập)</label>' +
            '<input id="aEmail" class="input" type="email" value="' + esc(res.data.email || "") + '" placeholder="admin@phamlam.io.vn" /></div>' +
          '<div class="field"><label>Mật khẩu Admin mới (để trống nếu giữ nguyên)</label>' +
            '<input id="aPass" class="input" type="password" placeholder="Tối thiểu 6 ký tự…" /></div>';
        $("modalFoot").innerHTML =
          '<button id="aCancel" type="button" class="btn btn-ghost">Hủy</button>' +
          '<button id="aSave" type="button" class="btn btn-primary">Lưu thông tin Admin</button>';
        $("aCancel").onclick = closeModal;
        $("aSave").onclick = async () => {
          const payload = {
            username: $("aUser").value.trim(),
            email: $("aEmail").value.trim(),
          };
          const newPass = $("aPass").value;
          if (newPass) payload.new_password = newPass;
          $("aSave").disabled = true;
          const upd = await api("PATCH", "/admin/account", payload);
          $("aSave").disabled = false;
          if (!upd.ok) {
            setModalError(translateApiError(upd.data));
            return;
          }
          if (upd.data.token) {
            token = upd.data.token;
            localStorage.setItem(TOKEN_KEY, token);
          }
          closeModal();
          showToast("Đã cập nhật thông tin đăng nhập Admin");
          loadAllData();
        };
        openModalShell(false);
      }

      $("openCreateBtn").addEventListener("click", openCreateModal);
      $("adminSelfBtn").addEventListener("click", openAdminSelfModal);

      function doLogout() {
        token = "";
        localStorage.removeItem(TOKEN_KEY);
        showAuthGate();
      }
      $("logoutBtn").addEventListener("click", doLogout);
      $("memberLogoutBtn").addEventListener("click", doLogout);

      $("loginForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const username = $("loginIdent").value.trim();
        const password = $("loginPass").value;
        if (!username || !password) return;
        $("loginBtn").disabled = true;
        $("loginBtn").textContent = "Đang xác thực…";
        const res = await api("POST", "/auth/login", { username, password });
        $("loginBtn").disabled = false;
        $("loginBtn").textContent = "Đăng nhập vào LPBrowser Cloud";
        if (!res.ok) {
          showAuthGate(translateApiError(res.data));
          return;
        }
        token = res.data.token;
        if (!res.data.account?.admin) {
          const meRes = await api("GET", "/me");
          showMemberStatusCard(res.data.account, meRes.ok ? meRes.data?.stats : null);
          return;
        }
        localStorage.setItem(TOKEN_KEY, token);
        $("loginPass").value = "";
        $("authView").classList.add("hidden");
        $("adminView").classList.remove("hidden");
        await loadAllData();
      });

      // Auto-restore session on page open
      (async () => {
        if (!token) {
          showAuthGate();
          return;
        }
        const me = await api("GET", "/me");
        if (!me.ok) {
          token = "";
          localStorage.removeItem(TOKEN_KEY);
          showAuthGate();
          return;
        }
        if (!me.data?.admin) {
          showMemberStatusCard(me.data.account, me.data.stats || null);
          return;
        }
        $("authView").classList.add("hidden");
        $("adminView").classList.remove("hidden");
        await loadAllData();
      })();
    })();
  </script>
</body>
</html>
`;

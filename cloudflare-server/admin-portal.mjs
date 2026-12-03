/**
 * LPBrowser Cloud — Self-contained Web Admin & License Key Management Portal
 * Served directly at GET / on https://brower.phamlam.io.vn
 */

const ICON_64_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAU2klEQVR4nM1bCZAdxXn+umfmHbsrpF0dSAiEAEVIK0VY4kYJRUEIFuGKxC4JVIqjXJgYOaQqgYLCqZWIA44dVwiQwqUyDsEuDi0YCJcTiDlsBcINFrpRtKB7V1rtave9fe/NdKf+v3uOd+6Tyo7T0JrZfjPd/d9Xj8BRtJ6eHrlhwwJROb5//2dVY9RGRvbUHB+vtbXN0LXGp01bUDXe2dmlV68WCr+5pkVX11oHwFEB83/Vurq6HK1103sU4z9Ck3VLoDegv1y3FY89NnLsG7/E7MGDnx5bKAy1CCGZIlKqaL4gALQOBFBOFK3jZ2puyM4VNwkhHO0Q6m1TyjyjpRKe05af2r5w3+KlXt/KmybsKZVG7FNdDrBWAUIfNQJ6enrk6tWrGYJXX9WTf7Dm7ct29L18+eDghiW5sf3T/dJIVms/MU3DtX6NLV5PCBeu0zKWbZm2r33SvI+Pn3XJS3+y4oJ/u/Zasc/AoGUj0RD1fghf1Fo7Xdd8cOOvPnvoL/v731swNtYPpUr8qhDS7OKoAahsR4VAoTXBpyGki2xmCiZPXrJlwfybH3z2mfPXCCGKjZAgag2GL6xZo4//0b/ed//WbY+vGBnZCSk9TV0IgYScid8yAvglIYTWWjNxlCrJ1tYZOPnkrpe7l6/+izvuEJ+T/urt7Q7G3UmPBf7ee/Xcx9eufHL79qcXa+0rx8kQ0PLINhlPL8L78dBlp9dl6xwZYoSQKggKdCtnz75y01XLf3jNfavFp7U4QVbLvFAPP6xnPr525VPbtj2+WAjhOzIttVZNAi+izv8J0xF2XlJCVPRwPHwufM8gLtnHb7RXKVNSSi/Yvv2Zec8987W1f/tdfQrBRjBW7tY2YulVQutVzrlL73vy0/X3LxdCBoB0GgIu7aapBQa5DLC5i2nPY2bc/E3anfaiacPEXYlJNUFhV6V/7V3lM821QKmi09n5jf94tveeq2bNEgWe3FoHGT7V1UWmbrW6uvu9P9v6+RPLtQ4CwdDVWYgAop9HRyEODkIMDRtw2V4ZShOA3KVDpoy7lC6kk2JZLRYPo1TK8TOOTEXPcOd37Pu8TaN0y5HbTBMOIIPt29f+4a3ffPXrZEV7elZFLwuLWppdv/iibv+rO25Yt6Pv+fme16oM29cBXimIXB7BmWdCLZgPub8fzpu/hCiVgGwWQhGSafMx+xtAAD/Io6N9ITraOzFWGMS+/W8j8PMweiYw8s/UJu4IuUHZq+UI/l83xQ2kE0qlEXHC8Zd8cfedT51z441ib2jiXaZ+d6/sBYJHHn378oGB9+dL6ZJGrQ28QRhBgcL996N08w2AZ4addR8ie9PX4ezeA2SyvK+IapaSgSpg8VfuxLxTb4LjpPi9gwfX47/e+WuMjnwB12uBUj60Clg0QDqLkSAsoFZchGbqGbEIf6u3XSUdJ60OHPz4xKd/+vLVAB7asGEDE5+B7O3tVq7bgr4vXroiP9YPKVO0au3ZHAdieBilW25B6dYbgJwPDPrAwRKCpUsw9uADRrExq3vM8kJ6TF1fFcg0YdHvfgNKFVAsDqFQGMSUyYtw9ln3ohT4yOdJLIqMMMfNxKLB84QiYjnLKtkkM9drRNSxsQP6y92vXU6+TW8vebZaSGvP9Y+eGp12aHDj6SSbIp61uhFrZ7IIVlwNlCyeXAfwXGA4gH/eOVALFkIWfAgnxZ1kngBw3SxmnbAMvl9i6hqd4GGscAjtk+bjwj+4B2efdyNO+Z0LkM5MQqEwwssRIqRwy3QEibZRos0igWBV4tChTad95zs4gUZ6eiDc7u5emiVY9zpm5/J7p9Mk9YMJESFAt7aSM17hagvAFRATJ0HCAdwU/2w2LOE4Djyv1bB20kcQktn+jDOvRaYVIAYYHtqFLZtfw/vv/hiHDvYhnW6DCkpQ2ofQtEerJgyLs5ppJA7mN4mxfP/UzzbvPRnAjg0beo0vS+3gwKfTfT+XqU/8BMsRUGTyKh+1a0stLft7hvp0T8hwvAaUEhjLjyKXy6FUyqNtwnScs/R6XH/TU1iw6I9RKOZ4DpqzzFpE5nRcTiDG1r6fl8NDW2aEg254Q1EdaWBL0jozIFrIKQCKpMisbdEMOHnCswvhpgDHM84QuRK0WQRwSD/UUC8OIU6SSAgQgwRBCbnRMaQzE3HViu+itW0q3nvnEeaEgOIvYlJFN3Er54TKpq27HIhi8XBrFQJEVRhaTp3QhTFmTUIWNVLD5GVoaE9z1OsUaANGARK1Sf75HfIXSIFBstZNkTkzlsx6DEa3GNGIqUmRHiEiCHxcfMntGB3px4bPXkQ61YrAL5hHGQmRLERzxk5UTWh0FQLqt9CHD11Z45CQj4gi4OTIWUxsIGVCVBIB7RoOMN5i6AILSAV4JEFMLcXbdGQaKS8LIYoIlM/cYJaV/Ixf8nHhxXdg165PkBsd4PmJA0NYjPgTVm0KwIRI4/oIMrrhZEYdjIWAm+0bz80HZAmQfnl3SgSrCxDwjksq3HTXdCmsX8d7U/CcNDKpY5DL7UZ//0YorZDNtlhuCNeXKPkFTJw0BYtP/1P4fpF9CDaLtFZCF0R7bWDItPRFmMJz6+XxyqifYH2DAAfCBwSlBUq6jAMIiZJ+d1xoApyaI6GlJCk0YkCOp9Lw3BaM5vfirXdux65966BcgWNSk3D+patw2uKrUSjkw5wDr1kqBph76oV4793HEJTy7GMoTespKBtXJOMIwb5iYy5w6wOfpL4hWYQEEgESvSL5tVFcESGAKKKJ4o5jHDjWARKaqE8SAQ1XePD9Ubz4ajf2ODuR+f2LOI82cGg/eh+7loFb9JWrkM/nWBxoH6QPJk6aianT5mLnlx/AIzELkyEErApFgGUrvjYjAkHQiA9i1jfdgeNrOKUavUg6QBrgnfDqQHEnDiLvNkDWa8OWbU9iz9hmtP7e1cCBPdDFYaTap8NZshS/+Nm3USwVI11ATSkFz3XQ3nGioXDkHSb3FgZQScauYHJVAwGaE5jVYPPLUTwfLyBDHVCjs8KjqNAiwXTBnVFpidO/933IOQugN32Cwt13Iv/zFxAM74PTMQPDuX4MD+1lWa80a5nsRGNVCAGRV2isjFG2SYXd2EV2a6KlDHGVyQ2zCIsAyX+pQgSoky23ck8JXM18L6CsAiQEkN3PZqdAD64D5pwF96fPQOzdydaFFKEHB6nMBI4OKwkZqMAqQBtqUwSpLXFI5jhlF+YfQuSJqsz0yMgeIccrWvA0yXA2wQFV7M9iYWw5Kz2iOl0JeEIGcYAAO0PaL2LenC64O3eyLvB2DyOz5gnI2fOQf+dnmLvwchwzoZ01fkhF2oFSwMjogPEqmRixRxgnWYw1CB236qaaUYKijJXiVFWMAEFK0CSIy+YOiAIEPF0ppSLDKzGLgAMHhdIoTug4A18970H8+7rbkJsxDWiZCDz3FubPuRgXXXYPigUCPpRSzYqRosWBQ1/AddOxn5AQTVpTVHAAIa48x4jxESBq6oNQvggBGqJSBGgRpRHQggx0DDh3Ec/isFk7jDNOuREzJ5+Orf/zPIrZIRx33d2Yv/AKXo88wJD6JBaZVAY7dn6AocN7kfIyUCXyBsmkGiSElkpX5hAbWEK3bsUmKf+JGCDszAGMgNgb41UC65kRFcgKUQ+RkdABrAghUSoOY8YxCzBryWkQ8wGdBQq5Atv3pAJjwJTGJ5tesawfJltjqvMzkfILLWAtPSAbcYCoSGfbfysSnbKkIUnemQMiNEZOkQGe3tMxIujPOP9rcewg8HPwaa4Rl1mFQukk8OQat2Vb8fHm/8SO3R8hk26F5qRJRcY4ElezgbqEt+F+Pj8oGjpCiRxuOSIsB7DJq9QBoUNmITRLWc3MTlCSA5IvSSjaDlkMq6M4E6gCtGVa0bd3E17/4F/geRloy2XJFLoZiS2WrZbEYUGdZInbCAHl71nMhlsmjV/U0DU4IIkydkg5ygi3EVYBQr0SNwaYLanxKF3poSWTwdbdH+Oltx+Ar0rwyDGieLjSvlfZ+2qAa3GDi6NswicRCJVgAgQibaMyAvsA1hmq2J0WLhyHupHhQ7mDeGvjK3h/y0twAsAjp6hU+rXW591xn4jSI+WAUTRItr8mB5T5VNqmsAwHJWpAFc6qwHBxCCOHD2Pw8D7sGFiPbXs/xOHD/WiRWVOhKJF9SThcZctUYr2aCuJIEaBtRFV2bxcnC0A6QFfoABOUxbl7I4PWMNm/K3UA/Z4SKbyy/lFsKHwIpySgAx8ZkUZLagLgU5pcxesnN8jJlWR9IKwdVNKsaT9AJ8leDnjid2lFoJIDRMgBDKzJ/LCVtK/X4oBQZ1LSk57Nui2grAnlHXUQRIgLAY67XSgRBpdDUreqxT9ks+26fkoszLDYNekdwnTYWQnWRQCxfcwBrNmYO3RE/XIOiEumRnw4KcgXnsvOJ4gLEsCbvdiKUVg1SvxdTXl9JK4wqthK8ItmEY78ikDZAZHQMtlNE+Cx+TTjlAwJa8KhFTAIMCaL3w3FRyWuxjyYKwUEIQdESKgonSWKqo2Uslvvh1BuIx4Oa3QW85EIcEIkfos4RQSVCDCYIRNPwNUTgYjaNBjeE9Wj+xB4FV1JNxhuMD2mfqKq3Cgj1FbnKFqS/qz0bBlb8CJBLAIVCOCaHecliaLGqWG3WJGPIzkhWlcE6Dd+1yJPhci0ACc6F1EZeFNDDLnAZIhC8ahH/pqusKwNvdU+hiNCDiARsFagigMAXRhBUBiC0L4NiU1YrKQPSe+agLlCBAh4DRnQ70RZAl7xGFeiKQUcWODpnounBgmcM+DsshHRSg5IkLJM37W1zUgqQUpRlEMfuwCGsmFJizmBOYDS8ja9E82jMKHjDGRaZgEUstpgiJ4JQFngCUzRZNKK0+KEAKI2dUIOAW0B5ivfG8AZ+AQSIo6IOCC2CLWLJHFzw5vkObxqRghNDhsrXsxwAJXJk+EwtQDTZq5IxPGxk0IzZA47EIHP6fFaOkD6irO8ZP6MGFiLwH+TP2BL58lugY91QfJ0STn1uSW25jZEj8WgqQeyOrZjKtIBxAmVtS5dHK2WPEoT5jQ8fwJEyquhA6jYQtQmby+ktE5Q3jdICegaIsIHnVOMERFbqVp+Qa3m1jp3mwAliqdDZWi0GnGAYjNIe632MWs4nRLwchoyVd8RIlYXfgAhAssBodIjACsAVz5HikkOiHpkusPZGyAAZcdPRQMuMJTnZ0guORy2CZDGp1EjnLB1oEUpIFImKqQ3fTKNlNwloH2K9HxT80sqPOoRAkrxva5EwPiyLxTtwBy6dsffueUCaxGMV0hWgLjAt6FpKFSNi0xKGB/A08TkcZROFUSXTCYjgGprnmF5VnBJebdAB0T9BPtz5tg6R2XavwkRQFOHmBMWweoAT7cirSci0B5E4jhRXaeDTnFSgYjz98lowzQ+W0ZUpdMjsmiBtSYugYD4/FAMfMz6lWawLjSiCgFeqi1vz+3V2l9VTHCg/w3khrdA6VLFAYVEQSJRVGUOIDpNPRdw2q3yiLdEjTS+8ovQVPMjEUjY+YgDwntCgK42f/VZ35x8oRS662bzVQhob1+4z3VbClrrdD28xUhQ2Pj5PTbTFZfL4vN9iZKVvdLJjnwwiotaHsaszAUolApwqLLLmyZVEuDQ2D7IIIDShUirl9n5iOLViq8c+DqZQK2F62ZVe8ecPeGgpC8t6Gbp2d6OTPbYfcabqycNsYKhU2Wu0wZXtsLh3gJHZuGIDByRhoM0JHWdsp1MXwqv73maEZd2s1Hk3pFuwUcH30Df0K/gasmHH1RQhOZOh5+L4SFo5gzW/hXAl4frNejPMClk0pMPdM6dtZ3GOju74hPfBNSSs+56dtPmR66Qgo4v6AaukY3xyupv5cXJqI4YVZMoGHKRV6M4f/oKLD9pJSampsDXJXw88AZ+vPXvkPdHuF5gqGtMbqWfX/Z3aO7GAd7ulQ5Qizlzrn390w8fuITOQIOTcHxMdq0UQgRXLn/zhb6+56/M5wcEVWHqN5smicwjjcXJCXNWx+brLWLoXsFHWqTwxq4n8FH/a5jeciJG/WHsGv0cnvDg0JEYRae848gznK/8Ptb2zQDPu1M+0ul2MXPmRS8S8PRpTW+vCFh9r13bxS5e94rzn5/csXibUkVBx0sbzpgQh9BB4s0l5dQqK6O5Tadj7BmZRa44iM0H38Xuw1uRFmRJNP8WOznGzJmrZfnI22tK5iuPz4uOjkW7ll18ZS+NdXZ28kuMADo9RRi57jox0Dn/5n9sbT1OBEGhrmNUjgQjySFVzH2MCCOvBpAQKAKUAE7LNFwqjARGxs3zSeCTiLRniO1atSO+muCTDtHZ7FQxd+4ND912m9yZ/BRIJIBhna619s46d9Wz6z/752V03t6ctm7C00tWAyqPyyfKbOauvMYQ4rL88HNlPJ88Qp8cH3dfQRCMOfPm3fSLnzz6vUsXLhSjkT1HWVwkdA+dHRWi0L1i1a2zT7xys+/nCXhCQhMLxf53OYXi3F3Iyiqy63HnsTK7buOOhNzHvn2zBBGB7486J8xa1rfsj753y8KFYqSnp4dPxiefKmvhZyV33aUXPffC19bu6Hv+VHJRzEmNOsfnm6wvN13RKOOGxGCzKwupiO2VChj4S5f95Jp/+r7471qfzIhaE4QfGN37fT3nmbV/89D27b2X5HJ0XCWtyJTZI5f2/fFlsLnxevM0RW3+kIuddKNoZTY7FSeduPzNr1729yvvWy3WN/3RVI3P5jKXL//5n2/cuOabBwY+OqlQOBCd6KTUUlSXbLrFS4YvVlYIj6RxupLCLGt60+l2tHcs+nLeqdf/4NEfXvHAsceKkXrAU2vIlEmWefhRPfOFZ19ZvnPnq5cdOrRp0Vh+YKrv55yyMzy/hWZ9e5VJTxmYOGnu+uOPu+jlC5dd8fTtK0VfJQw138e4zXxMRd8T8V9ai2//A2ZvW7/r5MHhz6fTwePw7G14ApObSkaZyfWpyFfnOD4rp/Jno4KNrI7ntdTCc1pzEyedvO/UU2Zt/9a3sIMcuuRCzSUrmmj8DUEXfY/7/711OZWfxjVq4sgX0IKsJX1skBxtdOT2aD+fp9bsJ/Tm8/moGNd0+19XAOSUVs9YIgAAAABJRU5ErkJggg==";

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
  <title>LPBrowser Cloud — Quản lý Người dùng &amp; Cấp Key</title>
  <link rel="icon" type="image/png" href="/favicon.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    /* Hallmark - pre-emit critique: P5 H5 E5 S5 R5 V4 */
    :root {
      --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

      --color-bg: #f4f6f9;
      --color-surface: #ffffff;
      --color-surface-subtle: #f8fafc;
      --color-surface-hover: #f1f5f9;
      --color-border: #e2e8f0;
      --color-border-strong: #cbd5e1;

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

      --color-backdrop: rgba(15, 23, 42, 0.48);
      --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.03);
      --shadow-modal: 0 20px 48px rgba(15, 23, 42, 0.18);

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

      --color-backdrop: rgba(2, 6, 23, 0.72);
      --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.28);
      --shadow-modal: 0 24px 56px rgba(0, 0, 0, 0.55);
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
      font-size: 12.5px;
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
    .btn-primary {
      background: var(--color-accent);
      color: var(--color-accent-ink);
    }
    .btn-primary:hover:not(:disabled) {
      background: var(--color-accent-hover);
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
      height: 38px;
      padding: 0 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-ink);
      font-family: var(--font-sans);
      font-size: 13.5px;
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

    /* Auth Gate */
    .auth-shell {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .auth-card {
      width: 100%;
      max-width: 420px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-card);
      padding: 32px 28px;
    }
    .auth-brand {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin-bottom: 24px;
    }
    .auth-brand img {
      width: 52px;
      height: 52px;
      margin-bottom: 12px;
    }
    .auth-brand h1 {
      font-size: 21px;
      font-weight: 800;
      margin-bottom: 4px;
    }
    .auth-brand p {
      margin: 0;
      font-size: 13px;
      color: var(--color-ink-3);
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
      max-width: 1240px;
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
    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .container {
      max-width: 1240px;
      margin: 0 auto;
      padding: 24px 20px 56px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    /* Stats */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 860px) {
      .stats-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 440px) {
      .stats-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .stat-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      padding: 16px 18px;
      box-shadow: var(--shadow-card);
    }
    .stat-label {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--color-ink-3);
    }
    .stat-value {
      margin-top: 6px;
      font-size: 26px;
      font-weight: 800;
      line-height: 1.15;
    }
    .stat-sub {
      margin-top: 4px;
      font-size: 12px;
      color: var(--color-ink-3);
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
    }
    .tab-btn.active {
      background: var(--color-accent-soft);
      color: var(--color-accent);
    }
    .search-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      min-width: 240px;
      max-width: 400px;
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
      grid-template-columns: minmax(220px, 2.1fr) minmax(150px, 1.2fr) minmax(140px, 1.1fr) auto;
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
      grid-template-columns: minmax(220px, 2.1fr) minmax(150px, 1.2fr) minmax(140px, 1.1fr) auto;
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
    @media (max-width: 860px) {
      .table-head {
        display: none;
      }
      .user-row {
        grid-template-columns: minmax(0, 1fr);
        gap: 10px;
      }
    }

    .user-name {
      font-size: 14.5px;
      font-weight: 700;
      color: var(--color-ink);
    }
    .ident-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 3px;
    }
    .copy-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid var(--color-border);
      background: var(--color-surface-subtle);
      color: var(--color-ink-2);
      font-size: 12px;
      cursor: pointer;
    }
    .copy-chip:hover {
      border-color: var(--color-accent);
      color: var(--color-accent);
    }
    .note-text {
      margin-top: 4px;
      font-size: 12px;
      color: var(--color-ink-3);
    }

    /* Badges */
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: var(--radius-pill);
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-success {
      background: var(--color-success-soft);
      color: var(--color-success);
    }
    .badge-warning {
      background: var(--color-warning-soft);
      color: var(--color-warning);
    }
    .badge-danger {
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }
    .badge-neutral {
      background: var(--color-neutral-soft);
      color: var(--color-ink-3);
    }

    /* Switch */
    .switch {
      position: relative;
      display: inline-block;
      width: 38px;
      height: 22px;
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
      width: 16px;
      height: 16px;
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
      gap: 8px;
      flex-wrap: wrap;
    }
    @media (max-width: 860px) {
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
      max-width: 520px;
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
      padding-top: 6px;
      border-top: 1px solid var(--color-border);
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
  <!-- Auth Gate -->
  <div id="authView" class="auth-shell">
    <div class="auth-card">
      <div class="auth-brand">
        <img src="/favicon.png" alt="LPBrowser" />
        <h1><span class="brand-grad">LP</span>Browser Cloud</h1>
        <p>Hệ thống Quản lý Người dùng &amp; Cấp Key Phần mềm</p>
      </div>

      <div id="authError" class="alert alert-error hidden" style="margin-bottom: 14px;"></div>

      <form id="loginForm" style="display: flex; flex-direction: column; gap: 14px;">
        <div class="field">
          <label for="loginIdent">Tài khoản hoặc Email</label>
          <input id="loginIdent" class="input" type="text" placeholder="Nhập username hoặc email…" autocomplete="username" required />
        </div>
        <div class="field">
          <label for="loginPass">Mật khẩu / Key truy cập</label>
          <input id="loginPass" class="input" type="password" placeholder="Nhập mật khẩu hoặc mã key…" autocomplete="current-password" required />
        </div>
        <button id="loginBtn" type="submit" class="btn btn-primary" style="width: 100%; margin-top: 4px;">
          Đăng nhập quản trị
        </button>
      </form>

      <!-- Shown if a regular (non-admin) user checks their key status on web -->
      <div id="memberInfoCard" class="hidden" style="display: flex; flex-direction: column; gap: 12px;">
        <div class="handover-box" id="memberInfoBody"></div>
        <p style="margin: 0; font-size: 12.5px; color: var(--color-ink-3); text-align: center;">
          Tài khoản của bạn đang hoạt động tốt. Vui lòng mở ứng dụng <strong>LPBrowser</strong> trên máy tính để đăng nhập và đồng bộ hồ sơ.
        </p>
        <button id="memberLogoutBtn" type="button" class="btn btn-outline" style="width: 100%;">Đăng xuất</button>
      </div>
    </div>
  </div>

  <!-- Admin Dashboard -->
  <div id="adminView" class="hidden">
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand-row">
          <img src="/favicon.png" alt="LPBrowser" />
          <span class="brand-title"><span class="brand-grad">LP</span>Browser Admin</span>
          <span id="hostBadge" class="host-pill"></span>
        </div>
        <div class="topbar-actions">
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
          <div class="stat-label">Tổng tài khoản đã cấp</div>
          <div id="statTotal" class="stat-value tabular">0</div>
          <div class="stat-sub">Không gian đám mây độc lập</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Key đang hoạt động</div>
          <div id="statActive" class="stat-value tabular" style="color: var(--color-success);">0</div>
          <div id="statSoon" class="stat-sub">0 sắp hết hạn trong 7 ngày</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Hết hạn / Đã khóa</div>
          <div id="statInactive" class="stat-value tabular" style="color: var(--color-warning);">0</div>
          <div class="stat-sub">Tự động chặn đăng nhập</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Tổng hồ sơ đám mây</div>
          <div id="statProfiles" class="stat-value tabular">0</div>
          <div id="statDevices" class="stat-sub">0 thiết bị đang đăng nhập</div>
        </div>
      </section>

      <section class="toolbar">
        <div class="tabs" role="tablist">
          <button type="button" class="tab-btn active" data-filter="all">Tất cả</button>
          <button type="button" class="tab-btn" data-filter="active">Đang hoạt động</button>
          <button type="button" class="tab-btn" data-filter="soon">Sắp hết hạn</button>
          <button type="button" class="tab-btn" data-filter="inactive">Hết hạn / Đã khóa</button>
        </div>
        <div class="search-wrap">
          <input id="searchInput" class="input" type="search" placeholder="Tìm tên, username, email, ghi chú…" />
          <button id="refreshBtn" type="button" class="btn btn-outline">Làm mới</button>
        </div>
      </section>

      <section class="table-card">
        <div class="table-head">
          <span>Khách hàng &amp; Đăng nhập</span>
          <span>Trạng thái &amp; Thời hạn Key</span>
          <span>Hạn mức &amp; Thiết bị</span>
          <span style="text-align: right;">Quản lý</span>
        </div>
        <div id="userListBody"></div>
      </section>
    </main>
  </div>

  <!-- Modal Host -->
  <div id="modalBackdrop" class="modal-backdrop hidden">
    <div class="modal" role="dialog" aria-modal="true">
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
      let currentFilter = "all";
      let searchQuery = "";

      const $ = (id) => document.getElementById(id);
      $("hostBadge").textContent = location.host;

      // Theme setup
      function applyTheme(theme) {
        document.documentElement.setAttribute("data-theme", theme);
        localStorage.setItem(THEME_KEY, theme);
        $("themeBtn").textContent = theme === "dark" ? "Chế độ Sáng" : "Chế độ Tối";
      }
      const savedTheme = localStorage.getItem(THEME_KEY) ||
        (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      applyTheme(savedTheme);
      $("themeBtn").addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
      });

      let toastTimer = null;
      function showToast(msg) {
        const el = $("toast");
        el.textContent = msg;
        el.classList.remove("hidden");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.add("hidden"), 2400);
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

      function translateApiError(data) {
        const code = data?.code || "";
        const msg = data?.error || "";
        if (code === "invalid_credentials") return "Tài khoản, email hoặc mật khẩu không chính xác.";
        if (code === "switched_off") return "Tài khoản này đã bị tạm khóa.";
        if (code === "account_expired") return "Tài khoản / Key này đã hết hạn sử dụng.";
        if (code === "rate_limited") return "Đăng nhập sai quá nhiều lần. Vui lòng đợi 1 phút.";
        if (code === "username_taken") return "Username này đã được sử dụng.";
        if (code === "email_taken") return "Email này đã được gán cho tài khoản khác.";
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

      function showMemberStatusCard(account) {
        $("adminView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        $("loginForm").classList.add("hidden");
        $("authError").classList.add("hidden");
        const box = $("memberInfoBody");
        const expText = account.expires_at ? fmtDate(account.expires_at) : "Vĩnh viễn";
        const quotaText = account.max_profiles > 0 ? account.max_profiles + " hồ sơ" : "Không giới hạn";
        box.innerHTML =
          '<div class="handover-line"><span>Tên hiển thị</span><strong>' + esc(account.name) + '</strong></div>' +
          '<div class="handover-line"><span>Username</span><strong>@' + esc(account.username) + '</strong></div>' +
          (account.email ? '<div class="handover-line"><span>Email</span><strong>' + esc(account.email) + '</strong></div>' : '') +
          '<div class="handover-line"><span>Thời hạn Key</span><strong>' + esc(expText) + '</strong></div>' +
          '<div class="handover-line"><span>Giới hạn hồ sơ</span><strong>' + esc(quotaText) + '</strong></div>';
        $("memberInfoCard").classList.remove("hidden");
      }

      async function loadUsers() {
        const res = await api("GET", "/admin/users");
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            token = "";
            localStorage.removeItem(TOKEN_KEY);
            showAuthGate("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
            return;
          }
          showToast(translateApiError(res.data));
          return;
        }
        users = Array.isArray(res.data) ? res.data : [];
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
        let inactiveCnt = 0;
        let profCnt = 0;
        let devCnt = 0;

        for (const u of users) {
          const st = userState(u, now);
          if (st === "active" || st === "soon") activeCnt++;
          if (st === "soon") soonCnt++;
          if (st === "expired" || st === "disabled") inactiveCnt++;
          profCnt += Number(u.profile_count || 0);
          devCnt += Number(u.device_count || 0);
        }

        $("statTotal").textContent = String(users.length);
        $("statActive").textContent = String(activeCnt);
        $("statSoon").textContent = soonCnt + " tài khoản sắp hết hạn (≤ 7 ngày)";
        $("statInactive").textContent = String(inactiveCnt);
        $("statProfiles").textContent = String(profCnt);
        $("statDevices").textContent = devCnt + " thiết bị đang có phiên đăng nhập";

        const q = searchQuery.trim().toLowerCase();
        const filtered = users.filter((u) => {
          const st = userState(u, now);
          if (currentFilter === "active" && st !== "active" && st !== "soon") return false;
          if (currentFilter === "soon" && st !== "soon") return false;
          if (currentFilter === "inactive" && st !== "expired" && st !== "disabled") return false;
          if (!q) return true;
          return (
            (u.name || "").toLowerCase().includes(q) ||
            (u.username || "").toLowerCase().includes(q) ||
            (u.email || "").toLowerCase().includes(q) ||
            (u.note || "").toLowerCase().includes(q)
          );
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
            '<div class="empty-box"><h3>Không tìm thấy kết quả phù hợp</h3><p>Hãy thử từ khóa hoặc bộ lọc khác.</p></div>';
          return;
        }

        container.innerHTML = filtered
          .map((u) => {
            const st = userState(u, now);
            const badgeHtml =
              st === "disabled"
                ? '<span class="badge badge-neutral">Đã khóa</span>'
                : st === "expired"
                  ? '<span class="badge badge-danger">Hết hạn</span>'
                  : st === "soon"
                    ? '<span class="badge badge-warning">Sắp hết hạn</span>'
                    : '<span class="badge badge-success">Hoạt động</span>';

            let expDetail = "Vĩnh viễn";
            if (u.expires_at) {
              const days = Math.max(0, Math.ceil((u.expires_at - now) / 86400));
              expDetail =
                st === "expired"
                  ? "Hết hạn " + fmtDate(u.expires_at)
                  : "Còn " + days + " ngày (" + fmtDate(u.expires_at) + ")";
            }

            const showEmail = u.email && u.email.toLowerCase() !== (u.username || "").toLowerCase();
            const quotaStr =
              u.max_profiles > 0
                ? u.profile_count + " / " + u.max_profiles + " hồ sơ"
                : u.profile_count + " hồ sơ (Không giới hạn)";

            return (
              '<div class="user-row" data-id="' + esc(u.id) + '">' +
                '<div>' +
                  '<div class="user-name">' + esc(u.name) + '</div>' +
                  '<div class="ident-line">' +
                    (u.username
                      ? '<button type="button" class="copy-chip mono" data-copy="' + esc(u.username) + '">@' + esc(u.username) + '</button>'
                      : '') +
                    (showEmail
                      ? '<button type="button" class="copy-chip" data-copy="' + esc(u.email) + '">' + esc(u.email) + '</button>'
                      : '') +
                  '</div>' +
                  (u.note ? '<div class="note-text">' + esc(u.note) + '</div>' : '') +
                '</div>' +
                '<div style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;">' +
                  badgeHtml +
                  '<span style="font-size:12px;color:var(--color-ink-3);">' + esc(expDetail) + '</span>' +
                '</div>' +
                '<div class="tabular" style="display:flex;flex-direction:column;gap:3px;">' +
                  '<span style="font-weight:600;">' + esc(quotaStr) + '</span>' +
                  '<span style="font-size:12px;color:var(--color-ink-3);">' + Number(u.device_count || 0) + ' thiết bị đăng nhập</span>' +
                '</div>' +
                '<div class="row-actions">' +
                  '<label class="switch" aria-label="Bật tắt tài khoản">' +
                    '<input type="checkbox" data-toggle-id="' + esc(u.id) + '" ' + (u.active ? "checked" : "") + ' />' +
                    '<span class="slider"></span>' +
                  '</label>' +
                  '<button type="button" class="btn btn-outline btn-sm" data-plus30-id="' + esc(u.id) + '">+30 ngày</button>' +
                  '<button type="button" class="btn btn-outline btn-sm" data-edit-id="' + esc(u.id) + '">Gia hạn / Key</button>' +
                  '<button type="button" class="btn btn-danger btn-sm" data-del-id="' + esc(u.id) + '">Xóa</button>' +
                '</div>' +
              '</div>'
            );
          })
          .join("");
      }

      // Event delegation on user list
      $("userListBody").addEventListener("click", async (e) => {
        const copyBtn = e.target.closest("[data-copy]");
        if (copyBtn) {
          copyText(copyBtn.getAttribute("data-copy"));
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
            showToast("Đã gia hạn +30 ngày cho " + u.name);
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

      // Tabs & Search
      document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          currentFilter = btn.getAttribute("data-filter") || "all";
          renderDashboard();
        });
      });
      $("searchInput").addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderDashboard();
      });
      $("refreshBtn").addEventListener("click", () => loadUsers());

      // Modal Helpers
      function closeModal() {
        $("modalBackdrop").classList.add("hidden");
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

      function showHandoverModal(user, password) {
        $("modalTitle").textContent = "Phiếu bàn giao tài khoản / Key";
        setModalError("");
        const expWord = user.expires_at ? fmtDate(user.expires_at) : "Vĩnh viễn";
        const quotaWord = user.max_profiles > 0 ? String(user.max_profiles) : "Không giới hạn";
        const copyBlock = [
          "LPBrowser — " + user.name,
          ...(user.username ? ["Username: " + user.username] : []),
          ...(user.email ? ["Email: " + user.email] : []),
          "Mã Key / Mật khẩu: " + password,
          "Thời hạn: " + expWord,
          "Giới hạn hồ sơ: " + quotaWord,
        ].join("\\n");

        $("modalBody").innerHTML =
          '<div class="handover-box">' +
            '<div class="handover-line"><span>Khách hàng</span><strong>' + esc(user.name) + '</strong></div>' +
            (user.username ? '<div class="handover-line"><span>Username</span><strong>' + esc(user.username) + '</strong></div>' : '') +
            (user.email ? '<div class="handover-line"><span>Email đăng nhập</span><strong>' + esc(user.email) + '</strong></div>' : '') +
            '<div class="handover-line"><span>Mã Key / Mật khẩu</span><strong>' + esc(password) + '</strong></div>' +
            '<div class="handover-line"><span>Thời hạn sử dụng</span><strong>' + esc(expWord) + '</strong></div>' +
            '<div class="handover-line"><span>Giới hạn hồ sơ</span><strong>' + esc(quotaWord) + '</strong></div>' +
          '</div>' +
          '<p class="field-hint" style="margin:0;">Gửi thông tin này cho khách hàng. Phần mềm LPBrowser tự động kết nối máy chủ mặc định, người dùng đăng nhập bằng Username hoặc Email đều được.</p>';

        $("modalFoot").innerHTML =
          '<button id="copySlipBtn" type="button" class="btn btn-primary">Sao chép phiếu bàn giao</button>' +
          '<button id="doneSlipBtn" type="button" class="btn btn-outline">Hoàn tất</button>';

        $("copySlipBtn").onclick = () => copyText(copyBlock, "Đã sao chép phiếu bàn giao");
        $("doneSlipBtn").onclick = closeModal;
        $("modalBackdrop").classList.remove("hidden");
      }

      function openCreateModal() {
        $("modalTitle").textContent = "Cấp tài khoản & Key sử dụng mới";
        setModalError("");
        const initialKey = generateSoftwareKey();
        $("modalBody").innerHTML =
          '<div class="field"><label>Tên khách hàng / người dùng</label>' +
            '<input id="mName" class="input" type="text" placeholder="Ví dụ: Khách hàng VIP 01" /></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Username</label>' +
              '<input id="mUser" class="input" type="text" placeholder="Tự lấy theo tên/email nếu trống…" /></div>' +
            '<div class="field"><label>Email đăng nhập</label>' +
              '<input id="mEmail" class="input" type="email" placeholder="khachhang@gmail.com" /></div>' +
          '</div>' +
          '<div class="key-row">' +
            '<div class="field"><label>Mã Key / Mật khẩu</label>' +
              '<input id="mPass" class="input mono" type="text" value="' + esc(initialKey) + '" /></div>' +
            '<button id="mGenKey" type="button" class="btn btn-outline">Đổi Key</button>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Thời hạn sử dụng</label>' +
              '<select id="mDur" class="select">' +
                '<option value="30">30 ngày</option>' +
                '<option value="7">7 ngày</option>' +
                '<option value="90">90 ngày</option>' +
                '<option value="180">180 ngày</option>' +
                '<option value="365">365 ngày</option>' +
                '<option value="0">Vĩnh viễn</option>' +
                '<option value="custom">Tùy chỉnh số ngày</option>' +
              '</select></div>' +
            '<div class="field"><label>Giới hạn hồ sơ (0 = Không giới hạn)</label>' +
              '<input id="mQuota" class="input" type="number" min="0" value="0" /></div>' +
          '</div>' +
          '<div id="mCustomWrap" class="field hidden"><label>Số ngày sử dụng tùy chỉnh</label>' +
            '<input id="mCustomDays" class="input" type="number" min="1" value="30" /></div>' +
          '<div class="field"><label>Ghi chú gói cước / liên hệ</label>' +
            '<input id="mNote" class="input" type="text" placeholder="Ví dụ: Gói Pro 1 tháng - Zalo 09xx…" /></div>';

        $("modalFoot").innerHTML =
          '<button id="mCancel" type="button" class="btn btn-ghost">Hủy</button>' +
          '<button id="mSubmit" type="button" class="btn btn-primary">Cấp tài khoản</button>';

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
          const password = $("mPass").value;
          const dur = $("mDur").value;
          const quota = Math.max(0, parseInt($("mQuota").value || "0", 10) || 0);
          const note = $("mNote").value.trim();

          if (!username && !email) {
            setModalError("Vui lòng nhập Username hoặc Email.");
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
            password,
            expires_at: expiresAt,
            max_profiles: quota,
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

        $("modalBackdrop").classList.remove("hidden");
        $("mName").focus();
      }

      function openEditModal(u) {
        $("modalTitle").textContent = "Quản lý tài khoản — " + u.name;
        setModalError("");
        $("modalBody").innerHTML =
          '<div class="field"><label>Tên khách hàng / người dùng</label>' +
            '<input id="eName" class="input" type="text" value="' + esc(u.name) + '" /></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Username</label>' +
              '<input id="eUser" class="input" type="text" value="' + esc(u.username || "") + '" /></div>' +
            '<div class="field"><label>Email đăng nhập</label>' +
              '<input id="eEmail" class="input" type="email" value="' + esc(u.email || "") + '" placeholder="khachhang@gmail.com" /></div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Gia hạn thời gian sử dụng</label>' +
              '<select id="eRenew" class="select">' +
                '<option value="keep">Giữ nguyên (' + esc(u.expires_at ? fmtDate(u.expires_at) : "Vĩnh viễn") + ')</option>' +
                '<option value="+7">Gia hạn thêm +7 ngày</option>' +
                '<option value="+30">Gia hạn thêm +30 ngày</option>' +
                '<option value="+90">Gia hạn thêm +90 ngày</option>' +
                '<option value="+180">Gia hạn thêm +180 ngày</option>' +
                '<option value="+365">Gia hạn thêm +365 ngày</option>' +
                '<option value="custom">Cộng thêm số ngày tùy chỉnh</option>' +
                '<option value="lifetime">Chuyển sang Vĩnh viễn</option>' +
              '</select></div>' +
            '<div class="field"><label>Giới hạn hồ sơ (0 = Không giới hạn)</label>' +
              '<input id="eQuota" class="input" type="number" min="0" value="' + Number(u.max_profiles || 0) + '" /></div>' +
          '</div>' +
          '<div id="eCustomWrap" class="field hidden"><label>Số ngày gia hạn thêm</label>' +
            '<input id="eCustomDays" class="input" type="number" min="1" value="30" /></div>' +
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
            max_profiles: Math.max(0, parseInt($("eQuota").value || "0", 10) || 0),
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

        $("modalBackdrop").classList.remove("hidden");
      }

      function openDeleteModal(u) {
        $("modalTitle").textContent = "Xóa vĩnh viễn tài khoản?";
        setModalError("");
        $("modalBody").innerHTML =
          '<p style="margin:0;">Bạn sắp xóa tài khoản <strong>' + esc(u.name) + '</strong> (@' + esc(u.username || u.id) + '). ' +
          'Toàn bộ hồ sơ trình duyệt đám mây riêng của tài khoản này sẽ bị xóa vĩnh viễn và không thể khôi phục.</p>';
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
        $("modalBackdrop").classList.remove("hidden");
      }

      async function openAdminSelfModal() {
        const res = await api("GET", "/admin/account");
        if (!res.ok) {
          showToast(translateApiError(res.data));
          return;
        }
        $("modalTitle").textContent = "Tài khoản đăng nhập Admin";
        setModalError("");
        $("modalBody").innerHTML =
          '<div class="field"><label>Username Admin</label>' +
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
        };
        $("modalBackdrop").classList.remove("hidden");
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
        $("loginBtn").textContent = "Đăng nhập quản trị";
        if (!res.ok) {
          showAuthGate(translateApiError(res.data));
          return;
        }
        token = res.data.token;
        if (!res.data.account?.admin) {
          showMemberStatusCard(res.data.account);
          return;
        }
        localStorage.setItem(TOKEN_KEY, token);
        $("loginPass").value = "";
        $("authView").classList.add("hidden");
        $("adminView").classList.remove("hidden");
        await loadUsers();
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
          showMemberStatusCard(me.data.account);
          return;
        }
        $("authView").classList.add("hidden");
        $("adminView").classList.remove("hidden");
        await loadUsers();
      })();
    })();
  </script>
</body>
</html>
`;

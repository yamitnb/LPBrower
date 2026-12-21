/* Hallmark - pre-emit critique: P5 H5 E5 S5 R5 V5 */
import { useMemo, useState } from "react";
import { Button, IconButton, Input, Tooltip, cn } from "@proxyshard/shardx-ui-kit";
import { patchDraft, patchForm, type ProfileFormDraft } from "../model/useProfileForm";
import {
  AlertCircleIcon, CheckCircleIcon, CloseIcon,
  GlobeIcon, RouteIcon, SearchIcon, SpinnerIcon,
} from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import { explainError } from "../../../shared/lib/errors";
import { CountryFlag } from "../../../shared/ui/CountryFlag";
import { proxyFullTest, type ProxyEntry, type ProxyTestSnapshot } from "../../../entities/proxy";
import { formatProxyUrlLine, parseProxyLineInput } from "../../../entities/proxy/lib/parseProxyLine";
import { useProfile } from "../../../entities/profile";

type ProxyKind = "http" | "socks5" | "none";

export function ProxyTab({ draft }: { draft: ProfileFormDraft }) {
  const t = useT();
  const proxies = useProfile((s) => s.proxies);
  const savedProxy = draft.form.proxy_id ? proxies.find((p) => p.id === draft.form.proxy_id) : undefined;
  const initialParsed = !savedProxy && draft.newProxyLine ? parseProxyLineInput(draft.newProxyLine, "http") : null;

  const protocolOptions: { value: ProxyKind; label: string }[] = [
    { value: "http", label: "HTTP" },
    { value: "socks5", label: "SOCKS5" },
    { value: "none", label: t("profileForm.proxyDirectOption") },
  ];

  const [proxyKind, setProxyKind] = useState<ProxyKind>(() => {
    if (savedProxy) return savedProxy.kind === "socks5" ? "socks5" : "http";
    if (initialParsed) return initialParsed.kind;
    return "http";
  });

  const [host, setHost] = useState<string>(() => {
    if (savedProxy) return savedProxy.host;
    return initialParsed?.host ?? "";
  });

  const [port, setPort] = useState<string>(() => {
    if (savedProxy) return String(savedProxy.port);
    return initialParsed?.port ?? "";
  });

  const [username, setUsername] = useState<string>(() => {
    if (savedProxy) return savedProxy.username;
    return initialParsed?.username ?? "";
  });

  const [password, setPassword] = useState<string>(() => {
    if (savedProxy) return savedProxy.password;
    return initialParsed?.password ?? "";
  });

  const [showLibrary, setShowLibrary] = useState(false);
  const [libSearch, setLibSearch] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ProxyTestSnapshot | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const syncToDraft = (newKind: ProxyKind, newHost: string, newPort: string, newUser: string, newPass: string) => {
    if (newKind === "none") {
      patchDraft({ newProxyLine: "" });
      patchForm({ proxy_id: null });
      return;
    }
    const line = formatProxyUrlLine(newKind, newHost, newPort, newUser, newPass);
    patchDraft({ newProxyLine: line });
    patchForm({ proxy_id: null });
  };

  const handleKindChange = (k: ProxyKind) => {
    setProxyKind(k);
    setTestResult(null);
    setTestError(null);
    if (k === "none") {
      patchDraft({ newProxyLine: "" });
      patchForm({ proxy_id: null });
    } else {
      syncToDraft(k, host, port, username, password);
    }
  };

  const parseAndApplyProxyString = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setHost("");
      syncToDraft(proxyKind, "", port, username, password);
      return;
    }

    const fallback = proxyKind === "none" ? "socks5" : proxyKind;
    const parsed = parseProxyLineInput(trimmed, fallback);
    if (parsed) {
      setProxyKind(parsed.kind);
      setHost(parsed.host);
      setPort(parsed.port);
      if (parsed.username || parsed.password || trimmed.includes("@") || trimmed.split(":").length >= 4) {
        setUsername(parsed.username);
        setPassword(parsed.password);
        syncToDraft(parsed.kind, parsed.host, parsed.port, parsed.username, parsed.password);
      } else {
        syncToDraft(parsed.kind, parsed.host, parsed.port, username, password);
      }
      setTestResult(null);
      setTestError(null);
      return;
    }

    setHost(raw);
    syncToDraft(proxyKind, raw, port, username, password);
  };

  const handleRunTest = async () => {
    if (proxyKind === "none" || !host.trim()) return;
    const entry: ProxyEntry = {
      id: draft.form.proxy_id || "",
      name: `${host}:${port || 0}`,
      kind: proxyKind === "socks5" ? "socks5" : "http",
      host: host.trim(),
      port: Number(port) || 0,
      username: username.trim(),
      password,
      country: "",
      notes: "",
    };

    setTesting(true);
    setTestResult(null);
    setTestError(null);

    try {
      const snap = await proxyFullTest(entry);
      if (snap && (snap.ip || snap.tcp_ms != null)) {
        setTestResult(snap);
      } else {
        const rawErr = snap?.geo_error || snap?.udp_error;
        setTestError(rawErr ? (explainError(rawErr) ?? rawErr) : t("profileForm.proxyTestConnectError"));
      }
    } catch (e) {
      setTestError(explainError(e) ?? t("profileForm.proxyTestErrorFallback"));
    } finally {
      setTesting(false);
    }
  };

  const handleSelectFromLibrary = (p: ProxyEntry) => {
    const k: ProxyKind = p.kind === "socks5" ? "socks5" : "http";
    setProxyKind(k);
    setHost(p.host);
    setPort(String(p.port));
    setUsername(p.username || "");
    setPassword(p.password || "");
    setShowLibrary(false);
    setTestResult(null);
    setTestError(null);
    patchDraft({ newProxyLine: "" });
    patchForm({ proxy_id: p.id });
  };

  const filteredLibrary = useMemo(() => {
    if (!libSearch.trim()) return proxies;
    const q = libSearch.toLowerCase();
    return proxies.filter((p) =>
      p.host.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      (p.country && p.country.toLowerCase().includes(q))
    );
  }, [proxies, libSearch]);

  const isNone = proxyKind === "none";

  return (
    <section data-tour="form-proxy" className="flex flex-col gap-3 rounded-panel border border-stroke-soft-200 bg-bg-white-0 p-3.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RouteIcon className="size-[19px] text-primary-base" />
          <h3 className="m-0 text-xs font-semibold text-text-strong-950">
            {t("profileForm.proxySectionTitle")}
          </h3>
        </div>
        <Button
          type="button"
          variant={showLibrary ? "primary" : "neutral"}
          mode={showLibrary ? "lighter" : "stroke"}
          size="2xsmall"
          leftIcon={<GlobeIcon className="size-3" />}
          onClick={() => setShowLibrary((v) => !v)}
        >
          {showLibrary ? t("profileForm.proxyCloseLibrary") : t("profileForm.proxyOpenLibrary", { n: proxies.length })}
        </Button>
      </div>

      {/* Saved Proxy Library Drawer */}
      {showLibrary && (
        <div className="flex flex-col gap-2 rounded-control border border-primary-base/25 bg-bg-weak-50/80 p-2.5">
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1">
              <Input
                type="text"
                inputSize="xsmall"
                leftIcon={<SearchIcon className="size-3.5" />}
                placeholder={t("profileForm.proxySearchPlaceholder")}
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
              />
            </div>
            {libSearch && (
              <IconButton
                type="button"
                size="2xsmall"
                label={t("listStates.clearSearch")}
                icon={<CloseIcon className="size-3" />}
                onClick={() => setLibSearch("")}
              />
            )}
          </div>

          <div className="max-h-40 overflow-y-auto flex flex-col gap-1">
            {filteredLibrary.length === 0 ? (
              <p className="m-0 py-3 text-center text-xs text-text-soft-400">
                {proxies.length === 0 ? t("profileForm.proxyLibraryEmpty") : t("profileForm.proxyLibraryNoMatch")}
              </p>
            ) : (
              filteredLibrary.map((p) => {
                const isSelected = draft.form.proxy_id === p.id;
                return (
                  <Button
                    key={p.id}
                    type="button"
                    variant={isSelected ? "primary" : "neutral"}
                    mode={isSelected ? "lighter" : "stroke"}
                    size="xsmall"
                    onClick={() => handleSelectFromLibrary(p)}
                    className="h-auto justify-between gap-2 px-2.5 py-1.5 text-left font-normal"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {p.country ? <CountryFlag cc={p.country} height={12} /> : <GlobeIcon className="size-3.5 text-icon-soft-400" />}
                      <span className="font-mono text-[11.5px] truncate">{p.host}:{p.port}</span>
                      <span className="rounded bg-bg-weak-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-text-soft-400">
                        {p.kind}
                      </span>
                    </div>
                    {p.name && p.name !== `${p.host}:${p.port}` && (
                      <span className="text-[11px] text-text-soft-400 truncate max-w-[130px]">{p.name}</span>
                    )}
                  </Button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 3-Segment Protocol Switcher */}
      <div
        role="radiogroup"
        aria-label={t("profileForm.proxyTypeAria")}
        className="grid grid-cols-3 gap-1 rounded-control bg-bg-weak-50 p-1 border border-stroke-soft-200"
      >
        {protocolOptions.map((opt) => {
          const active = proxyKind === opt.value;
          return (
            <Button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              variant="neutral"
              mode="ghost"
              size="2xsmall"
              onClick={() => handleKindChange(opt.value)}
              className={cn(
                "w-full justify-center rounded-[5px] py-1.5 text-xs font-medium",
                active
                  ? "bg-bg-white-0 text-text-strong-950 shadow-2xs ring-1 ring-stroke-soft-200 hover:bg-bg-white-0"
                  : "text-text-sub-600 hover:text-text-strong-950",
              )}
            >
              <span>{opt.label}</span>
            </Button>
          );
        })}
      </div>

      {/* Fields Grid (or Direct Hint) */}
      {isNone ? (
        <div className="flex items-center gap-2.5 rounded-control border border-stroke-soft-200 bg-bg-weak-50/70 px-3 py-2.5 text-xs text-text-sub-600">
          <GlobeIcon className="size-4 shrink-0 text-icon-sub-600" />
          <span>{t("profileForm.proxyDirectDesc")}</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-2.5">
            <Input
              type="text"
              inputSize="xsmall"
              label={t("profileForm.proxyHostLabel")}
              value={host}
              placeholder={t("profileForm.proxyHostPlaceholder")}
              className="mono"
              onChange={(e) => parseAndApplyProxyString(e.target.value)}
            />

            <Input
              type="text"
              inputMode="numeric"
              inputSize="xsmall"
              label={t("profileForm.proxyPortLabel")}
              value={port}
              placeholder="8080"
              className="mono tabular-nums"
              onChange={(e) => {
                const cleaned = e.target.value.replace(/\D/g, "").slice(0, 5);
                setPort(cleaned);
                setTestResult(null);
                setTestError(null);
                syncToDraft(proxyKind, host, cleaned, username, password);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              type="text"
              inputSize="xsmall"
              label={t("profileForm.proxyUserLabel")}
              value={username}
              placeholder={t("profileForm.proxyOptionalPlaceholder")}
              onChange={(e) => {
                setUsername(e.target.value);
                setTestResult(null);
                setTestError(null);
                syncToDraft(proxyKind, host, port, e.target.value, password);
              }}
            />

            <Input
              secret
              type="password"
              inputSize="xsmall"
              label={t("profileForm.proxyPassLabel")}
              value={password}
              placeholder={t("profileForm.proxyOptionalPlaceholder")}
              onChange={(e) => {
                setPassword(e.target.value);
                setTestResult(null);
                setTestError(null);
                syncToDraft(proxyKind, host, port, username, e.target.value);
              }}
            />
          </div>

          {/* Action Row: Test Connection */}
          <div className="flex items-center justify-between pt-0.5">
            <Button
              type="button"
              variant="neutral"
              mode="stroke"
              size="xsmall"
              disabled={!host.trim() || testing}
              leftIcon={testing ? <SpinnerIcon className="size-3.5 animate-spin text-primary-base" /> : <CheckCircleIcon className="size-3.5 text-primary-base" />}
              onClick={() => void handleRunTest()}
            >
              {testing ? t("profileForm.proxyTesting") : t("profileForm.proxyTestBtn")}
            </Button>

            {savedProxy && (
              <span className="text-[11px] text-text-soft-400">
                {t("profileForm.proxyLinkedLibrary")}
              </span>
            )}
          </div>
        </>
      )}

      {/* Test Success Strip */}
      {testResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-success-base/10 border border-success-base/25 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircleIcon className="size-3.5 shrink-0 text-success-base" />
            <span className="font-mono font-semibold text-text-strong-950">{testResult.ip || t("profileForm.proxyConnected")}</span>
            {testResult.country_code && <CountryFlag cc={testResult.country_code} height={12} />}
            <span className="text-text-sub-600 truncate">
              {testResult.country || testResult.country_code}{testResult.isp ? ` - ${testResult.isp}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {testResult.tcp_ms != null && (
              <span className="rounded bg-success-base/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-success-text tabular-nums">
                TCP {testResult.tcp_ms}ms
              </span>
            )}
            {proxyKind === "socks5" && (
              testResult.udp_ms != null ? (
                <Tooltip content={t("profileForm.proxyUdpHint")}>
                  <span className="rounded bg-success-base/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-success-text tabular-nums">
                    UDP {testResult.udp_ms}ms
                  </span>
                </Tooltip>
              ) : (
                <Tooltip content={testResult.udp_error || t("profileForm.proxyTcpOnlyHint")}>
                  <span className="rounded bg-bg-weak-50 border border-stroke-soft-200 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-text-sub-600">
                    {t("profileForm.proxyTcpOnlyBadge")}
                  </span>
                </Tooltip>
              )
            )}
          </div>
        </div>
      )}

      {/* Test Error Strip */}
      {testError && (
        <div className="flex items-start gap-2 rounded-control bg-error-base/10 border border-error-base/25 px-3 py-2 text-xs text-error-text">
          <AlertCircleIcon className="size-3.5 shrink-0 mt-0.5 text-error-base" />
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-semibold">{t("profileForm.proxyTestFailedTitle")}</span>
            <span className="text-[11px] opacity-90 break-words">{testError}</span>
          </div>
        </div>
      )}
    </section>
  );
}

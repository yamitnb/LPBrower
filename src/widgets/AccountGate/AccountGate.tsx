/* Hallmark - pre-emit critique: P5 H5 E5 S5 R5 V5 */
import { useEffect, useState, type ReactNode } from "react";
import { Button, Input, cn } from "@proxyshard/shardx-ui-kit";
import lpbrowserAppIcon from "../../shared/assets/lpbrowser-app-icon.png";
import lpbrowserLoginHero from "../../shared/assets/lpbrowser-login-hero.jpg";
import { EyeIcon, EyeOffIcon, GhostModeIcon, GlobeIcon, KeyIcon } from "../../shared/icons";
import { useT } from "../../shared/i18n";
import { shellPadClass, titleBarOnMouseDown } from "../../shared/lib/dragWindow";
import { LoadingRows } from "../../shared/ui/ListStates";
import { ShellWindowControls } from "../WindowControls";
import { sidebarWidthClass, useRail } from "../Sidebar/Sidebar";
import {
  DEFAULT_CLOUD_SERVER,
  accountError,
  useAccount,
  wireAccountEvents,
} from "../../entities/account";

export function AccountGate({ children }: { children: ReactNode }) {
  const t = useT();
  const status = useAccount((s) => s.status);
  const state = useAccount((s) => s.state);
  const login = useAccount((s) => s.login);

  const [ident, setIdent] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    const off = wireAccountEvents();
    void useAccount.getState().load().catch(() => {});
    return off;
  }, []);

  useEffect(() => {
    if (state && !seeded) {
      setIdent(state.last_username || "");
      setSeeded(true);
    }
  }, [state, seeded]);

  if (status === "idle" || status === "loading") {
    return <LoginSkeleton />;
  }

  if (state?.session) {
    return <>{children}</>;
  }

  const ready = Boolean(ident.trim()) && Boolean(password);
  const lostReason = state?.session_lost_reason;
  const lostBanner = lostReason === "expired"
    ? t("account.lostExpired")
    : lostReason === "revoked"
      ? t("account.lostRevoked")
      : lostReason === "token_replaced"
        ? t("account.lostPasswordChanged")
        : null;

  const serverHost = DEFAULT_CLOUD_SERVER.replace(/^https?:\/\//, "");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await login(DEFAULT_CLOUD_SERVER, ident.trim(), password);
      setPassword("");
    } catch (ex) {
      setErr(accountError(ex));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-account-gate
      className="fixed inset-0 z-(--layer-chrome) flex items-center justify-center bg-bg-canvas p-5 text-text-strong-950"
      onMouseDown={titleBarOnMouseDown}
    >
      <ShellWindowControls />
      <main
        className="grid w-full max-w-[880px] overflow-hidden rounded-panel border border-stroke-soft-200 bg-bg-white-0 shadow-lg md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Left Visual Hero Stage */}
        <section className="relative hidden flex-col justify-between gap-5 overflow-hidden bg-[#081021] p-7 text-white md:flex">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <img
                src={lpbrowserAppIcon}
                alt="LPBrowser"
                draggable={false}
                className="size-9 rounded-lg object-contain shadow-sm"
              />
              <div className="flex flex-col leading-tight">
                <span className="text-[15px] font-bold tracking-tight text-white">LPBrowser Cloud</span>
                <span className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400">
                  {serverHost}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              {t("status.online")}
            </span>
          </div>

          <figure className="relative z-10 m-0 overflow-hidden rounded-xl border border-white/15 bg-slate-900/60 shadow-xl">
            <img
              src={lpbrowserLoginHero}
              alt="LPBrowser Cloud"
              draggable={false}
              className="block aspect-video w-full object-cover"
            />
          </figure>

          <div className="relative z-10 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-200">
              <GlobeIcon className="size-3.5 shrink-0 text-sky-400" />
              <span>{t("account.gateSubtitle")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
              <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2">
                <GhostModeIcon className="size-3.5 shrink-0 text-emerald-400" />
                <span>SOCKS5 / UDP &amp; Anti-Detect</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2">
                <KeyIcon className="size-3.5 shrink-0 text-sky-400" />
                <span>{serverHost}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Login Form */}
        <section className="flex flex-col justify-center px-7 py-8">
          <div className="mb-6 flex flex-col items-start">
            <div className="mb-3 flex items-center gap-2.5 md:hidden">
              <img
                src={lpbrowserAppIcon}
                alt="LPBrowser"
                draggable={false}
                className="size-10 object-contain drop-shadow-xs"
              />
              <span className="font-mono text-xs text-text-soft-400">{serverHost}</span>
            </div>
            <h1 className="m-0 mb-1 text-page-title text-text-strong-950">
              {t("account.gateTitle")}
            </h1>
            <p className="m-0 text-secondary text-text-sub-600">
              {t("account.gateSubtitle")}
            </p>
          </div>

          {(lostBanner || err) && (
            <div
              role="alert"
              data-login-error
              className="mb-4 rounded-control border border-stroke-soft-200 bg-bg-weak-50 px-3 py-2 text-help text-error-text"
            >
              {err ?? lostBanner}
            </div>
          )}

          <form className="flex flex-col gap-3.5" onSubmit={(e) => void submit(e)}>
            <Input
              autoFocus
              inputSize="xsmall"
              label={t("account.loginIdentLabel")}
              placeholder={t("account.loginIdentPlaceholder")}
              value={ident}
              maxLength={120}
              disabled={busy}
              onChange={(e) => { setIdent(e.target.value); setErr(null); }}
            />
            <div className="relative">
              <Input
                type={showPass ? "text" : "password"}
                inputSize="xsmall"
                label={t("account.loginKeyLabel")}
                placeholder={t("account.loginKeyPlaceholder")}
                value={password}
                maxLength={256}
                disabled={busy}
                onChange={(e) => { setPassword(e.target.value); setErr(null); }}
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPass((v) => !v)}
                aria-label={t("account.loginKeyLabel")}
                className="absolute right-2.5 bottom-[7px] flex size-6 items-center justify-center rounded text-icon-soft-400 hover:bg-bg-weak-50 hover:text-text-strong-950 cursor-pointer"
              >
                {showPass ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
              </button>
            </div>
            <div className="mt-1.5 flex flex-col gap-2">
              <Button
                type="submit"
                variant="primary"
                mode="filled"
                size="small"
                className="w-full justify-center"
                isLoading={busy}
                disabled={!ready}
              >
                {busy ? t("account.signingIn") : t("account.signIn")}
              </Button>
            </div>
          </form>

          <div className="mt-5 flex flex-col gap-2 border-t border-stroke-soft-200 pt-4 text-center">
            <span className="font-mono text-[11px] text-text-sub-600">{DEFAULT_CLOUD_SERVER}</span>
            <p className="m-0 text-help text-text-soft-400">
              {t("account.adminManagedHint")}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

function LoginSkeleton() {
  const rail = useRail();
  return (
    <div
      className={cn("relative grid h-full grid-cols-[auto_minmax(0,1fr)] gap-panel bg-bg-canvas", shellPadClass())}
      onMouseDown={titleBarOnMouseDown}
    >
      <div className={cn("rounded-panel bg-bg-white-0", sidebarWidthClass(rail))} />
      <main className="flex min-w-0 flex-col overflow-hidden rounded-panel bg-bg-page">
        <div className="h-[52px]" />
        <div className="flex min-h-0 flex-1 flex-col px-gutter pb-5">
          <div className="list-tile min-h-0 flex-1 overflow-hidden">
            <div className="h-[32px]" />
            <LoadingRows />
          </div>
        </div>
      </main>
      <ShellWindowControls />
    </div>
  );
}

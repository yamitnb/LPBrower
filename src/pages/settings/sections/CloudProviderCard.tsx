import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { Button, Input, ProgressBar, Tooltip } from "@proxyshard/shardx-ui-kit";
import { FolderIcon, KeyIcon } from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import { explainError } from "../../../shared/lib/errors";
import { fmtBytes } from "../../../shared/lib/format";
import { middleEllipsis } from "../../../shared/lib/middleEllipsis";
import { toast } from "../../../shared/model/toast";
import { SelectField } from "../../../shared/ui/SelectField";
import { useSync } from "../../../entities/sync";
import { SettingsGroup } from "../SettingRow";

export type CloudProviderKind =
  | "lpbrowser_cloud"
  | "google_drive"
  | "s3"
  | "webdav"
  | "local_folder";

export interface CloudSyncPublicView {
  provider: CloudProviderKind;
  active_target: string;
  encryption: string;
  has_sync_passphrase: boolean;
  google_connected: boolean;
  google_email: string;
  google_custom_client_id: string;
  has_google_custom_secret: boolean;
  s3_endpoint: string;
  s3_region: string;
  s3_bucket: string;
  s3_prefix: string;
  s3_access_key: string;
  has_s3_secret_key: boolean;
  webdav_url: string;
  webdav_username: string;
  has_webdav_password: boolean;
  local_folder_path: string;
}

export interface CloudProbeInfo {
  ok: boolean;
  provider_label: string;
  account_label?: string;
  used_bytes?: number;
  total_bytes?: number;
}

export function isVirtualCloudServer(serverUrl: string): boolean {
  try {
    return new URL(serverUrl).hostname.toLowerCase().endsWith(".cloud.lpbrowser.local");
  } catch {
    return serverUrl.toLowerCase().includes(".cloud.lpbrowser.local");
  }
}

export function friendlySyncHost(serverUrl: string, translate: (k: string) => string): string {
  try {
    const h = new URL(serverUrl).hostname.toLowerCase();
    if (h === "google-drive.cloud.lpbrowser.local") return `${translate("cloudSync.providerGoogleDrive")} (AES-256)`;
    if (h === "s3.cloud.lpbrowser.local") return `${translate("cloudSync.providerS3Short")} (AES-256)`;
    if (h === "webdav.cloud.lpbrowser.local") return `${translate("cloudSync.providerWebdavShort")} (AES-256)`;
    if (h === "folder.cloud.lpbrowser.local") return `${translate("cloudSync.providerFolderShort")} (AES-256)`;
    return new URL(serverUrl).host;
  } catch {
    return serverUrl;
  }
}

export function CloudProviderCard() {
  const t = useT();
  const [saved, setSaved] = useState<CloudSyncPublicView | null>(null);
  const [provider, setProvider] = useState<CloudProviderKind>("lpbrowser_cloud");

  // Draft fields
  const [passphrase, setPassphrase] = useState("");
  const [clearPassphrase, setClearPassphrase] = useState(false);

  const [showCustomOAuth, setShowCustomOAuth] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");

  const [s3Endpoint, setS3Endpoint] = useState("");
  const [s3Region, setS3Region] = useState("");
  const [s3Bucket, setS3Bucket] = useState("");
  const [s3Prefix, setS3Prefix] = useState("");
  const [s3AccessKey, setS3AccessKey] = useState("");
  const [s3SecretKey, setS3SecretKey] = useState("");

  const [webdavUrl, setWebdavUrl] = useState("");
  const [webdavUsername, setWebdavUsername] = useState("");
  const [webdavPassword, setWebdavPassword] = useState("");

  const [localFolderPath, setLocalFolderPath] = useState("");

  const [probe, setProbe] = useState<CloudProbeInfo | null>(null);
  const [busyAction, setBusyAction] = useState<"oauth" | "test" | "save" | "disconnect" | null>(null);

  const applyLoaded = (cfg: CloudSyncPublicView) => {
    setSaved(cfg);
    setProvider(cfg.provider);
    setPassphrase("");
    setClearPassphrase(false);
    setGoogleClientId(cfg.google_custom_client_id || "");
    setGoogleClientSecret("");
    if (cfg.google_custom_client_id) setShowCustomOAuth(true);
    setS3Endpoint(cfg.s3_endpoint || "");
    setS3Region(cfg.s3_region || "");
    setS3Bucket(cfg.s3_bucket || "");
    setS3Prefix(cfg.s3_prefix || "");
    setS3AccessKey(cfg.s3_access_key || "");
    setS3SecretKey("");
    setWebdavUrl(cfg.webdav_url || "");
    setWebdavUsername(cfg.webdav_username || "");
    setWebdavPassword("");
    setLocalFolderPath(cfg.local_folder_path || "");
  };

  const reloadConfig = async () => {
    try {
      const cfg = await invoke<CloudSyncPublicView>("cloud_sync_get_config");
      applyLoaded(cfg);
      if (cfg.provider === "google_drive" && cfg.google_connected) {
        invoke<CloudProbeInfo>("cloud_sync_test_connection", { input: null })
          .then(setProbe)
          .catch(() => {});
      }
    } catch {
      // Ignore before workspace ready
    }
  };

  useEffect(() => {
    void reloadConfig();
    let unAcct: (() => void) | undefined;
    let disposed = false;
    listen("account-changed", () => {
      setProbe(null);
      void reloadConfig();
    }).then((fn) => {
      if (disposed) fn();
      else unAcct = fn;
    });
    return () => {
      disposed = true;
      unAcct?.();
    };
  }, []);

  const buildPayload = () => ({
    provider,
    sync_passphrase: passphrase.trim() ? passphrase.trim() : null,
    clear_sync_passphrase: clearPassphrase,
    google_custom_client_id: googleClientId.trim(),
    google_custom_client_secret: googleClientSecret.trim() ? googleClientSecret.trim() : null,
    clear_google_custom_secret: false,
    s3_endpoint: s3Endpoint.trim(),
    s3_region: s3Region.trim(),
    s3_bucket: s3Bucket.trim(),
    s3_prefix: s3Prefix.trim(),
    s3_access_key: s3AccessKey.trim(),
    s3_secret_key: s3SecretKey.trim() ? s3SecretKey.trim() : null,
    webdav_url: webdavUrl.trim(),
    webdav_username: webdavUsername.trim(),
    webdav_password: webdavPassword ? webdavPassword : null,
    local_folder_path: localFolderPath.trim(),
  });

  const handleGoogleConnect = async () => {
    if (busyAction) return;
    setBusyAction("oauth");
    try {
      const updated = await invoke<CloudSyncPublicView>("cloud_sync_google_connect", {
        customClientId: googleClientId.trim() || null,
        customClientSecret: googleClientSecret.trim() || null,
      });
      setSaved(updated);
      setGoogleClientSecret("");
      toast.ok(
        updated.google_email
          ? t("cloudSync.googleConnectedToast", { email: updated.google_email })
          : t("cloudSync.googleConnectedGeneric"),
      );
      invoke<CloudProbeInfo>("cloud_sync_test_connection", {
        input: { ...buildPayload(), provider: "google_drive" },
      })
        .then(setProbe)
        .catch(() => {});
    } catch (e) {
      toast.fail({ title: t("cloudSync.googleConnectFailed"), detail: explainError(e) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGoogleDisconnect = async () => {
    if (busyAction) return;
    setBusyAction("disconnect");
    try {
      const updated = await invoke<CloudSyncPublicView>("cloud_sync_google_disconnect");
      applyLoaded(updated);
      setProbe(null);
      await useSync.getState().load();
      toast.ok(t("cloudSync.googleDisconnectedToast"));
    } catch (e) {
      toast.fail({ title: t("cloudSync.saveFailed"), detail: explainError(e) });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickLocalFolder = async () => {
    const dir = await open({ directory: true, title: t("cloudSync.pickFolderTitle") });
    if (typeof dir === "string" && dir.trim()) {
      setLocalFolderPath(dir.trim());
    }
  };

  const handleTest = async () => {
    if (busyAction) return;
    setBusyAction("test");
    try {
      const info = await invoke<CloudProbeInfo>("cloud_sync_test_connection", {
        input: buildPayload(),
      });
      setProbe(info);
      const detail = info.account_label ? ` (${info.account_label})` : "";
      toast.ok(`${t("cloudSync.testOk")}${detail}`);
    } catch (e) {
      setProbe(null);
      toast.fail({ title: t("cloudSync.testFailed"), detail: explainError(e) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAndApply = async () => {
    if (busyAction) return;
    setBusyAction("save");
    try {
      const updated = await invoke<CloudSyncPublicView>("cloud_sync_save_config", {
        input: buildPayload(),
      });
      applyLoaded(updated);
      await useSync.getState().load();
      toast.ok(t("cloudSync.savedToast"));
    } catch (e) {
      toast.fail({ title: t("cloudSync.saveFailed"), detail: explainError(e) });
    } finally {
      setBusyAction(null);
    }
  };

  const providerOptions: { value: CloudProviderKind; label: string }[] = [
    { value: "lpbrowser_cloud", label: t("cloudSync.providerLpbrowser") },
    { value: "google_drive", label: t("cloudSync.providerGoogleDrive") },
    { value: "s3", label: t("cloudSync.providerS3") },
    { value: "webdav", label: t("cloudSync.providerWebdav") },
    { value: "local_folder", label: t("cloudSync.providerFolder") },
  ];

  const isExternal = provider !== "lpbrowser_cloud";
  const isCurrentActive = saved?.provider === provider;
  const quotaPercent =
    probe?.used_bytes != null && probe?.total_bytes && probe.total_bytes > 0
      ? Math.min(100, Math.round((probe.used_bytes / probe.total_bytes) * 100))
      : null;

  return (
    <SettingsGroup title={t("cloudSync.title")} help={t("cloudSync.subtitle")}>
      <div className="flex flex-col gap-4 py-3">
        {/* Provider Selector Row */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[260px] flex-1">
            <SelectField<CloudProviderKind>
              label={t("cloudSync.providerLabel")}
              size="xsmall"
              value={provider}
              onChange={(next) => {
                setProvider(next);
                setProbe(null);
              }}
              options={providerOptions}
            />
          </div>
          {saved && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-bg-weak-50 px-2.5 py-1 text-help font-medium text-text-sub-600">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {isCurrentActive
                ? t("cloudSync.currentlyActive")
                : t("cloudSync.pendingSwitch")}
            </span>
          )}
        </div>

        {/* 1. LPBrowser Cloud Summary */}
        {provider === "lpbrowser_cloud" && (
          <div className="tile flex flex-col gap-1.5 p-3">
            <span className="text-secondary font-medium text-text-strong-950">
              {t("cloudSync.lpbrowserCardTitle")}
            </span>
            <p className="m-0 text-help text-text-sub-600">
              {t("cloudSync.lpbrowserCardHelp")}
            </p>
          </div>
        )}

        {/* 2. Google Drive OAuth 2.0 Direct */}
        {provider === "google_drive" && (
          <div className="tile flex flex-col gap-3 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-secondary font-medium text-text-strong-950">
                  {saved?.google_connected
                    ? saved.google_email || t("cloudSync.googleConnected")
                    : t("cloudSync.googleNotConnected")}
                </span>
                <span className="text-help text-text-sub-600">
                  {t("cloudSync.googleScopeHint")}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={saved?.google_connected ? "neutral" : "primary"}
                  mode={saved?.google_connected ? "stroke" : "filled"}
                  size="xsmall"
                  isLoading={busyAction === "oauth"}
                  disabled={busyAction !== null && busyAction !== "oauth"}
                  onClick={() => void handleGoogleConnect()}
                >
                  {saved?.google_connected
                    ? t("cloudSync.googleReconnect")
                    : t("cloudSync.googleConnectBtn")}
                </Button>
                {saved?.google_connected && (
                  <Button
                    variant="neutral"
                    mode="stroke"
                    size="xsmall"
                    isLoading={busyAction === "disconnect"}
                    disabled={busyAction !== null && busyAction !== "disconnect"}
                    onClick={() => void handleGoogleDisconnect()}
                  >
                    {t("cloudSync.googleDisconnectBtn")}
                  </Button>
                )}
              </div>
            </div>

            {saved?.google_connected && quotaPercent !== null && probe?.used_bytes != null && probe?.total_bytes != null && (
              <div className="flex flex-col gap-1 pt-1">
                <div className="flex items-center justify-between text-help text-text-sub-600">
                  <span>{t("cloudSync.googleQuotaLabel")}</span>
                  <span className="text-mono">
                    {fmtBytes(probe.used_bytes)} / {fmtBytes(probe.total_bytes)} ({quotaPercent}%)
                  </span>
                </div>
                <ProgressBar
                  aria-label={t("cloudSync.googleQuotaLabel")}
                  value={quotaPercent}
                  max={100}
                />
              </div>
            )}

            <div className="flex flex-col gap-2 border-t border-stroke-soft-200 pt-2.5">
              <div className="flex items-center justify-between">
                <Button
                  mode="link"
                  variant="neutral"
                  size="3xsmall"
                  className="text-help underline"
                  onClick={() => setShowCustomOAuth((v) => !v)}
                >
                  {showCustomOAuth
                    ? t("cloudSync.googleHideCustomOAuth")
                    : t("cloudSync.googleShowCustomOAuth")}
                </Button>
              </div>
              {showCustomOAuth && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Input
                    inputSize="xsmall"
                    label={t("cloudSync.googleClientIdLabel")}
                    placeholder="123456789-abc.apps.googleusercontent.com"
                    className="mono"
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                  />
                  <Input
                    inputSize="xsmall"
                    label={t("cloudSync.googleClientSecretLabel")}
                    secret
                    type="password"
                    placeholder={
                      saved?.has_google_custom_secret
                        ? t("cloudSync.secretSavedPlaceholder")
                        : "GOCSPX-..."
                    }
                    value={googleClientSecret}
                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. S3 / Cloudflare R2 / Backblaze B2 / MinIO */}
        {provider === "s3" && (
          <div className="tile grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2">
            <Input
              inputSize="xsmall"
              label={t("cloudSync.s3EndpointLabel")}
              placeholder="https://<account>.r2.cloudflarestorage.com"
              className="mono"
              value={s3Endpoint}
              onChange={(e) => setS3Endpoint(e.target.value)}
            />
            <Input
              inputSize="xsmall"
              label={t("cloudSync.s3BucketLabel")}
              placeholder="lpbrowser-sync"
              className="mono"
              value={s3Bucket}
              onChange={(e) => setS3Bucket(e.target.value)}
            />
            <Input
              inputSize="xsmall"
              label={t("cloudSync.s3RegionLabel")}
              placeholder="auto"
              className="mono"
              value={s3Region}
              onChange={(e) => setS3Region(e.target.value)}
            />
            <Input
              inputSize="xsmall"
              label={t("cloudSync.s3PrefixLabel")}
              placeholder="vault"
              className="mono"
              value={s3Prefix}
              onChange={(e) => setS3Prefix(e.target.value)}
            />
            <Input
              inputSize="xsmall"
              label={t("cloudSync.s3AccessKeyLabel")}
              placeholder="AKIA..."
              className="mono"
              value={s3AccessKey}
              onChange={(e) => setS3AccessKey(e.target.value)}
            />
            <Input
              inputSize="xsmall"
              label={t("cloudSync.s3SecretKeyLabel")}
              secret
              type="password"
              leftIcon={<KeyIcon className="size-3.5" />}
              placeholder={
                saved?.has_s3_secret_key ? t("cloudSync.secretSavedPlaceholder") : "••••••••"
              }
              value={s3SecretKey}
              onChange={(e) => setS3SecretKey(e.target.value)}
            />
          </div>
        )}

        {/* 4. WebDAV (Nextcloud / Synology / Koofr / OwnCloud) */}
        {provider === "webdav" && (
          <div className="tile flex flex-col gap-3 p-3.5">
            <Input
              inputSize="xsmall"
              label={t("cloudSync.webdavUrlLabel")}
              placeholder="https://cloud.example.com/remote.php/dav/files/username/"
              className="mono"
              value={webdavUrl}
              onChange={(e) => setWebdavUrl(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                inputSize="xsmall"
                label={t("cloudSync.webdavUserLabel")}
                placeholder={t("cloudSync.webdavUserPlaceholder")}
                value={webdavUsername}
                onChange={(e) => setWebdavUsername(e.target.value)}
              />
              <Input
                inputSize="xsmall"
                label={t("cloudSync.webdavPassLabel")}
                secret
                type="password"
                leftIcon={<KeyIcon className="size-3.5" />}
                placeholder={
                  saved?.has_webdav_password ? t("cloudSync.secretSavedPlaceholder") : "••••••••"
                }
                value={webdavPassword}
                onChange={(e) => setWebdavPassword(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* 5. Local Cloud Synced Folder (OneDrive / Dropbox / Google Drive Desktop / NAS) */}
        {provider === "local_folder" && (
          <div className="tile flex flex-col gap-2.5 p-3.5">
            <span className="text-secondary font-medium text-text-strong-950">
              {t("cloudSync.folderCardTitle")}
            </span>
            <p className="m-0 text-help text-text-sub-600">{t("cloudSync.folderCardHelp")}</p>
            <div className="flex items-center gap-2">
              <Tooltip content={localFolderPath || t("cloudSync.folderEmpty")}>
                <span className="min-w-0 flex-1 truncate rounded-control bg-bg-weak-50 px-[11px] py-[9px] text-mono text-text-sub-600">
                  {localFolderPath
                    ? middleEllipsis(localFolderPath, 54)
                    : t("cloudSync.folderEmpty")}
                </span>
              </Tooltip>
              <Button
                variant="primary"
                mode="stroke"
                size="xsmall"
                leftIcon={<FolderIcon className="size-3.5" />}
                onClick={() => void handlePickLocalFolder()}
              >
                {t("cloudSync.pickFolderBtn")}
              </Button>
            </div>
          </div>
        )}

        {/* End-to-End AES-256-GCM Encryption Block for External Providers */}
        {isExternal && (
          <div className="tile flex flex-col gap-2.5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-secondary font-medium text-text-strong-950">
                {t("cloudSync.e2eeTitle")}
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-help font-semibold text-emerald-500">
                AES-256-GCM
              </span>
            </div>
            <p className="m-0 text-help text-text-sub-600">{t("cloudSync.e2eeHelp")}</p>
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="min-w-[240px] flex-1">
                <Input
                  inputSize="xsmall"
                  label={t("cloudSync.passphraseLabel")}
                  secret
                  type="password"
                  leftIcon={<KeyIcon className="size-3.5" />}
                  placeholder={
                    saved?.has_sync_passphrase && !clearPassphrase
                      ? t("cloudSync.passphraseSavedPlaceholder")
                      : t("cloudSync.passphrasePlaceholder")
                  }
                  value={passphrase}
                  onChange={(e) => {
                    setPassphrase(e.target.value);
                    if (e.target.value) setClearPassphrase(false);
                  }}
                />
              </div>
              {saved?.has_sync_passphrase && !clearPassphrase && (
                <Button
                  variant="neutral"
                  mode="stroke"
                  size="xsmall"
                  onClick={() => {
                    setPassphrase("");
                    setClearPassphrase(true);
                  }}
                >
                  {t("cloudSync.clearPassphraseBtn")}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="xsmall"
              isLoading={busyAction === "save"}
              disabled={busyAction !== null && busyAction !== "save"}
              onClick={() => void handleSaveAndApply()}
            >
              {t("cloudSync.applyBtn")}
            </Button>
            {isExternal && (
              <Button
                variant="neutral"
                mode="stroke"
                size="xsmall"
                isLoading={busyAction === "test"}
                disabled={busyAction !== null && busyAction !== "test"}
                onClick={() => void handleTest()}
              >
                {t("cloudSync.testBtn")}
              </Button>
            )}
          </div>
          {probe?.ok && probe.account_label && (
            <span className="text-help text-text-sub-600">
              {probe.provider_label}: {probe.account_label}
            </span>
          )}
        </div>
      </div>
    </SettingsGroup>
  );
}

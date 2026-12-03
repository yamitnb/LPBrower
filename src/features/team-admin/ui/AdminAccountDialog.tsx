import { useEffect, useState } from "react";
import { CopyButton, DialogModal, IconButton, Input } from "@proxyshard/shardx-ui-kit";
import { KeyIcon, RegenerateIcon } from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import { clip } from "../../../shared/lib/clipboard";
import { toast } from "../../../shared/model/toast";
import { teamError, useTeamAdmin } from "../../../entities/team";
import { useAccount } from "../../../entities/account";
import { USERNAME_RE, generateRandomPassword } from "../lib/password";

export function AdminAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const getAdminAccount = useTeamAdmin((s) => s.getAdminAccount);
  const updateAdminAccount = useTeamAdmin((s) => s.updateAdminAccount);

  const [initialUser, setInitialUser] = useState("admin");
  const [username, setUsername] = useState("admin");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    getAdminAccount()
      .then((info) => {
        if (cancelled) return;
        setInitialUser(info.username);
        setUsername(info.username);
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setErr(teamError(e));
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, getAdminAccount]);

  const cleanUser = username.trim().toLowerCase();
  const badUser = !USERNAME_RE.test(cleanUser);
  const shortPwd = Boolean(newPassword) && newPassword.length < 6;
  const changed = cleanUser !== initialUser || newPassword.length > 0;
  const valid = !loading && !badUser && !shortPwd && changed;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await updateAdminAccount({
        username: cleanUser !== initialUser ? cleanUser : undefined,
        newPassword: newPassword.length > 0 ? newPassword : undefined,
      });
      void useAccount.getState().load().catch(() => {});
      toast.ok(t("team.adminAccountSaved"));
      onClose();
    } catch (e) {
      setErr(teamError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      dirty={changed}
      icon={<KeyIcon className="size-3.5" />}
      title={t("team.adminAccountTitle")}
      confirmLabel={t("team.folderSave")}
      onConfirm={() => void submit()}
      isLoading={busy}
      isDisabled={!valid}
      footerNote={err ? <span role="alert" className="text-error-text">{err}</span> : undefined}
    >
      <div className="flex flex-col gap-3 py-4">
        <Input
          autoFocus
          inputSize="xsmall"
          label={t("account.usernameLabel")}
          placeholder={t("account.usernamePlaceholder")}
          value={username}
          maxLength={64}
          disabled={loading}
          error={badUser ? t("account.errBadUsername") : undefined}
          onChange={(e) => { setUsername(e.target.value); setErr(null); }}
        />
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1">
            <Input
              type="text"
              inputSize="xsmall"
              label={t("team.resetPasswordLabel")}
              placeholder={t("team.resetPasswordPlaceholder")}
              value={newPassword}
              maxLength={256}
              disabled={loading}
              error={shortPwd ? t("account.errPasswordShort") : undefined}
              onChange={(e) => { setNewPassword(e.target.value); setErr(null); }}
            />
          </div>
          {newPassword.length > 0 && (
            <CopyButton
              size="small"
              label={t("account.copyPassword")}
              onCopy={async () => { await clip.write(newPassword); }}
            />
          )}
          <IconButton
            size="small"
            label={t("account.generatePassword")}
            icon={<RegenerateIcon className="size-3.5" />}
            disabled={loading}
            onClick={() => { setNewPassword(generateRandomPassword(12)); setErr(null); }}
          />
        </div>
        <p className="m-0 text-help text-text-soft-400">{t("team.adminAccountHelp")}</p>
      </div>
    </DialogModal>
  );
}

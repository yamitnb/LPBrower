import { useState } from "react";
import { DialogModal, Input } from "@proxyshard/shardx-ui-kit";
import { LockedIcon } from "../../shared/icons";
import { useT } from "../../shared/i18n";
import { toast } from "../../shared/model/toast";
import { accountError, useAccount } from "../../entities/account";

export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const changePassword = useAccount((s) => s.changePassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const hasNew = Boolean(newPassword);
  const tooShort = hasNew && newPassword.length < 6;
  const mismatch = Boolean(confirmPassword) && newPassword !== confirmPassword;
  const ready = Boolean(currentPassword) && newPassword.length >= 6 && newPassword === confirmPassword;

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await changePassword(currentPassword, newPassword);
      toast.ok(t("account.passwordChanged"));
      onClose();
    } catch (e) {
      setErr(accountError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      dirty={currentPassword !== "" || newPassword !== "" || confirmPassword !== ""}
      icon={<LockedIcon className="size-3.5" />}
      title={t("account.changePasswordTitle")}
      confirmLabel={t("account.changePasswordConfirm")}
      onConfirm={() => void submit()}
      isLoading={busy}
      isDisabled={!ready}
      footerNote={err ? <span role="alert" className="text-error-text">{err}</span> : undefined}
    >
      <div className="flex flex-col gap-3 py-4">
        <Input
          autoFocus
          type="password"
          inputSize="xsmall"
          label={t("account.currentPasswordLabel")}
          placeholder={t("account.currentPasswordPlaceholder")}
          value={currentPassword}
          maxLength={256}
          onChange={(e) => { setCurrentPassword(e.target.value); setErr(null); }}
        />
        <Input
          type="password"
          inputSize="xsmall"
          label={t("account.newPasswordLabel")}
          placeholder={t("account.newPasswordPlaceholder")}
          value={newPassword}
          maxLength={256}
          error={tooShort ? t("account.errPasswordShort") : undefined}
          onChange={(e) => { setNewPassword(e.target.value); setErr(null); }}
        />
        <Input
          type="password"
          inputSize="xsmall"
          label={t("account.confirmPasswordLabel")}
          placeholder={t("account.confirmPasswordPlaceholder")}
          value={confirmPassword}
          maxLength={256}
          error={mismatch ? t("account.errPasswordMismatch") : undefined}
          onChange={(e) => { setConfirmPassword(e.target.value); setErr(null); }}
        />
      </div>
    </DialogModal>
  );
}

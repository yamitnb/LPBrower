import { useState } from "react";
import { CopyButton, DialogModal, IconButton, Input } from "@proxyshard/shardx-ui-kit";
import { KeyIcon, RegenerateIcon } from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import { clip } from "../../../shared/lib/clipboard";
import { toast } from "../../../shared/model/toast";
import { teamError, useTeamAdmin, type TeamMember } from "../../../entities/team";
import { USERNAME_RE, generateRandomPassword } from "../lib/password";

export function MemberCredentialsDialog({
  member,
  open,
  onClose,
}: {
  member: TeamMember;
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const members = useTeamAdmin((s) => s.overview?.members ?? []);
  const updateMemberCredentials = useTeamAdmin((s) => s.updateMemberCredentials);

  const [name, setName] = useState(member.name);
  const [username, setUsername] = useState(member.username ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const trimmedName = name.trim();
  const cleanUser = username.trim().toLowerCase();
  const nameTaken = members.some((m) => m.id !== member.id && m.name.toLowerCase() === trimmedName.toLowerCase());
  const userTaken = cleanUser.length > 0 && members.some((m) => m.id !== member.id && (m.username ?? "").toLowerCase() === cleanUser);
  const badUser = cleanUser.length > 0 && !USERNAME_RE.test(cleanUser);
  const needPwdForNewUser = Boolean(cleanUser) && !member.has_password && password.length === 0;
  const shortPwd = Boolean(password) && password.length < 6;

  const changed =
    trimmedName !== member.name ||
    cleanUser !== (member.username ?? "") ||
    password.length > 0;

  const valid =
    trimmedName.length > 0 &&
    !nameTaken &&
    !userTaken &&
    !badUser &&
    !needPwdForNewUser &&
    !shortPwd &&
    changed;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const updated = await updateMemberCredentials(member.id, {
        name: trimmedName,
        username: cleanUser,
        ...(password.length > 0 ? { password } : {}),
      });
      toast.ok(t("team.credentialsSaved", { name: updated.name }));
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
      title={t("team.credentialsTitle", { name: member.name })}
      confirmLabel={t("team.folderSave")}
      onConfirm={() => void submit()}
      isLoading={busy}
      isDisabled={!valid}
      footerNote={err ? <span role="alert" className="text-error-text">{err}</span> : undefined}
    >
      <div className="flex flex-col gap-3 py-4">
        <Input
          inputSize="xsmall"
          label={t("team.memberName")}
          placeholder={t("team.memberNamePlaceholder")}
          value={name}
          maxLength={200}
          error={nameTaken ? t("team.memberTaken", { name: trimmedName }) : undefined}
          onChange={(e) => { setName(e.target.value); setErr(null); }}
        />
        <Input
          inputSize="xsmall"
          label={t("account.usernameLabel")}
          placeholder={t("account.usernamePlaceholder")}
          value={username}
          maxLength={64}
          error={
            userTaken
              ? t("account.errUsernameTaken")
              : badUser
                ? t("account.errBadUsername")
                : undefined
          }
          onChange={(e) => { setUsername(e.target.value); setErr(null); }}
        />
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1">
            <Input
              type="text"
              inputSize="xsmall"
              label={member.has_password ? t("team.resetPasswordLabel") : t("account.passwordLabel")}
              placeholder={member.has_password ? t("team.resetPasswordPlaceholder") : t("account.newPasswordPlaceholder")}
              value={password}
              maxLength={256}
              error={
                needPwdForNewUser
                  ? t("account.errPasswordShort")
                  : shortPwd
                    ? t("account.errPasswordShort")
                    : undefined
              }
              onChange={(e) => { setPassword(e.target.value); setErr(null); }}
            />
          </div>
          {password.length > 0 && (
            <CopyButton
              size="small"
              label={t("account.copyPassword")}
              onCopy={async () => { await clip.write(password); }}
            />
          )}
          <IconButton
            size="small"
            label={t("account.generatePassword")}
            icon={<RegenerateIcon className="size-3.5" />}
            onClick={() => { setPassword(generateRandomPassword(12)); setErr(null); }}
          />
        </div>
        <p className="m-0 text-help text-text-soft-400">{t("team.credentialsResetNote")}</p>
      </div>
    </DialogModal>
  );
}

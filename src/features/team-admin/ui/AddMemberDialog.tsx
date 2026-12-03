import { useState } from "react";
import { Button, CopyButton, DialogModal, IconButton, Input } from "@proxyshard/shardx-ui-kit";
import { AddIcon, CopyIcon, LockedIcon, RegenerateIcon } from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import { clip } from "../../../shared/lib/clipboard";
import { toast } from "../../../shared/model/toast";
import { teamError, useTeamAdmin, type TeamMember } from "../../../entities/team";
import { USERNAME_RE, generateRandomPassword, suggestUsername } from "../lib/password";
import { InviteField } from "./InviteField";

/// Adds a user account (display name + login username + password) and optional
/// team invite so they can sign in on any device and sync their browser profiles.
export function AddMemberDialog({
  open,
  onClose,
  onRights,
  server,
}: {
  open: boolean;
  onClose: () => void;
  onRights: (member: TeamMember) => void;
  server?: string;
}) {
  const t = useT();
  const members = useTeamAdmin((s) => s.overview?.members ?? []);
  const createMember = useTeamAdmin((s) => s.createMember);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [password, setPassword] = useState(() => generateRandomPassword(12));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<{
    member: TeamMember;
    invite: string;
    creds: { username: string; password: string } | null;
  } | null>(null);

  const trimmed = name.trim();
  const cleanUser = username.trim().toLowerCase();
  const hasUser = cleanUser.length > 0;
  const taken = !made && members.some((m) => m.name.toLowerCase() === trimmed.toLowerCase());
  const userTaken = !made && hasUser && members.some((m) => (m.username ?? "").toLowerCase() === cleanUser);
  const badUser = !made && hasUser && !USERNAME_RE.test(cleanUser);
  const shortPwd = !made && hasUser && password.length < 6;
  const valid = Boolean(trimmed) && !taken && !userTaken && !badUser && !shortPwd;

  const handleNameChange = (val: string) => {
    setName(val);
    setErr(null);
    if (!usernameEdited) {
      const suggested = suggestUsername(val);
      setUsername(suggested.length >= 2 ? suggested : "");
    }
  };

  const submit = async () => {
    if (made) { onClose(); return; }
    if (!valid || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await createMember(
        trimmed,
        hasUser ? cleanUser : undefined,
        hasUser ? password : undefined,
      );
      setMade({
        ...res,
        creds: hasUser ? { username: cleanUser, password } : null,
      });
    } catch (e) {
      setErr(teamError(e));
    } finally {
      setBusy(false);
    }
  };

  const serverAddr = server ?? (made?.invite.split("#")[0] ?? "");
  const copyCredentials = async () => {
    if (!made?.creds) return;
    const text = [
      `Server: ${serverAddr}`,
      `Username: ${made.creds.username}`,
      `Password: ${made.creds.password}`,
    ].join("\n");
    try {
      await clip.write(text);
      toast.ok(t("kit.copied"));
    } catch (e) {
      toast.fail({ title: t("copyField.failed"), detail: e });
    }
  };

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      dirty={!made && trimmed !== ""}
      icon={<AddIcon className="size-3.5" />}
      title={made ? t("team.inviteTitle", { name: made.member.name }) : t("team.addTitle")}
      confirmLabel={made ? t("team.done") : t("team.addConfirm")}
      onConfirm={() => void submit()}
      hideCancel={!!made}
      isLoading={busy}
      isDisabled={!made && !valid}
      footerNote={err ? <span role="alert" className="text-error-text">{err}</span> : !made && !trimmed ? t("team.addNeedName") : undefined}
    >
      <div className="flex flex-col gap-3 py-4">
        {made ? (
          <>
            {made.creds && (
              <div className="flex flex-col gap-2 rounded-control border border-stroke-soft-200 bg-bg-weak-50 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ui font-medium text-text-strong-950">{t("team.accountCreatedTitle")}</span>
                  <Button
                    variant="neutral"
                    mode="stroke"
                    size="xsmall"
                    leftIcon={<CopyIcon className="size-3.5" />}
                    onClick={() => void copyCredentials()}
                  >
                    {t("team.copyLoginInfo")}
                  </Button>
                </div>
                <div className="grid grid-cols-[88px_minmax(0,1fr)_24px] items-center gap-1.5 text-secondary">
                  <span className="text-text-soft-400">{t("account.serverLabel")}</span>
                  <span data-selectable className="truncate text-mono text-text-strong-950">{serverAddr}</span>
                  <CopyButton size="3xsmall" label={t("team.copyServer")} onCopy={async () => { await clip.write(serverAddr); }} />
                  <span className="text-text-soft-400">{t("account.usernameLabel")}</span>
                  <span data-selectable className="truncate text-mono text-text-strong-950">{made.creds.username}</span>
                  <CopyButton size="3xsmall" label={t("account.copyUsername")} onCopy={async () => { await clip.write(made.creds!.username); }} />
                  <span className="text-text-soft-400">{t("account.passwordLabel")}</span>
                  <span data-selectable className="truncate text-mono text-text-strong-950">{made.creds.password}</span>
                  <CopyButton size="3xsmall" label={t("account.copyPassword")} onCopy={async () => { await clip.write(made.creds!.password); }} />
                </div>
                <p className="m-0 text-help text-text-sub-600">{t("team.accountCreatedHelp")}</p>
              </div>
            )}
            <InviteField invite={made.invite} />
            <p className="m-0 text-help text-text-sub-600">{t("team.inviteHelp")}</p>
            <div data-next-rights className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-bg-weak-50 py-2 ps-3 pe-2">
              <span className="min-w-0 text-help text-text-sub-600">{t("team.inviteNoRights")}</span>
              <Button variant="neutral" mode="stroke" size="xsmall" leftIcon={<LockedIcon className="size-3.5" />} onClick={() => onRights(made.member)}>
                {t("team.setRights")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Input
              autoFocus
              inputSize="xsmall"
              label={t("team.memberName")}
              placeholder={t("team.memberNamePlaceholder")}
              value={name}
              maxLength={200}
              error={taken ? t("team.memberTaken", { name: trimmed }) : undefined}
              onChange={(e) => handleNameChange(e.target.value)}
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
              onChange={(e) => {
                setUsernameEdited(true);
                setUsername(e.target.value);
                setErr(null);
              }}
            />
            <div className="flex items-end gap-1.5">
              <div className="min-w-0 flex-1">
                <Input
                  type="text"
                  inputSize="xsmall"
                  label={t("account.passwordLabel")}
                  placeholder={t("account.newPasswordPlaceholder")}
                  value={password}
                  maxLength={256}
                  error={shortPwd ? t("account.errPasswordShort") : undefined}
                  onChange={(e) => { setPassword(e.target.value); setErr(null); }}
                />
              </div>
              <IconButton
                size="small"
                label={t("account.generatePassword")}
                icon={<RegenerateIcon className="size-3.5" />}
                onClick={() => { setPassword(generateRandomPassword(12)); setErr(null); }}
              />
            </div>
            <p className="m-0 text-help text-text-soft-400">{t("team.addAccountHelp")}</p>
          </>
        )}
      </div>
    </DialogModal>
  );
}

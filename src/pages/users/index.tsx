import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  CopyButton,
  DialogModal,
  EmptyState,
  IconButton,
  Input,
  SegmentControl,
  Select,
  Switch,
  Tooltip,
  cn,
} from "@proxyshard/shardx-ui-kit";
import { PageBody, PageHeader } from "../../widgets/PageHeader";
import {
  AddIcon,
  BuildingIcon,
  CopyIcon,
  CrownIcon,
  DeleteIcon,
  IdCardIcon,
  KeyIcon,
  PhoneIcon,
  RefreshIcon,
  RegenerateIcon,
} from "../../shared/icons";
import { useT } from "../../shared/i18n";
import { clip } from "../../shared/lib/clipboard";
import { fmtDay } from "../../shared/lib/utils";
import { confirmModal } from "../../shared/model/confirm";
import { toast } from "../../shared/model/toast";
import { LoadError, LoadingRows } from "../../shared/ui/ListStates";
import {
  AccountDurationBadge,
  AccountPlanBadge,
  AccountPlanPicker,
  AccountRulePills,
  AccountRuleToggles,
  AccountStyledName,
  PLAN_META,
  PLAN_ORDER,
  PlanTierIcon,
  RULE_DEFS,
  accountAdminCreateUser,
  accountAdminDeleteUser,
  accountAdminGetSelf,
  accountAdminListUsers,
  accountAdminSetUserActive,
  accountAdminUpdateSelf,
  accountAdminUpdateUser,
  accountError,
  computeCreateExpiry,
  computeRenewExpiry,
  daysUntilExpiry,
  generateSoftwareKey,
  getPlanMeta,
  isUserExpired,
  isValidAccountEmail,
  isValidAccountUsername,
  planLabel,
  resolveAccountRules,
  suggestAccountUsername,
  useAccount,
  type AccountRules,
  type CreateDurationPreset,
  type ManagedUser,
  type PlanTier,
  type RenewDurationPreset,
} from "../../entities/account";

type FilterTab = "all" | "active" | "expired";

type HandoverPayload = {
  user: ManagedUser;
  password: string;
};

type ActiveDialog =
  | null
  | { kind: "create" }
  | { kind: "edit"; user: ManagedUser }
  | { kind: "issued"; data: HandoverPayload }
  | { kind: "adminSelf" };

function parseNonNegInt(raw: string, fallback = 0): number {
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(n, 100_000);
}

export function UsersPage() {
  const t = useT();

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [planFilter, setPlanFilter] = useState<"all" | PlanTier>("all");

  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Shared form state for Create / Edit / AdminSelf
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [planTier, setPlanTier] = useState<PlanTier>("starter");
  const [rules, setRules] = useState<AccountRules>(() => ({ ...PLAN_META.starter.defaultRules }));
  const [password, setPassword] = useState("");
  const [createPreset, setCreatePreset] = useState<CreateDurationPreset>("30d");
  const [renewPreset, setRenewPreset] = useState<RenewDurationPreset>("keep");
  const [customDays, setCustomDays] = useState("30");
  const [maxProfilesText, setMaxProfilesText] = useState("50");
  const [maxDevicesText, setMaxDevicesText] = useState("3");
  const [note, setNote] = useState("");
  const [revokeSessions, setRevokeSessions] = useState(false);
  const [initialAdminUser, setInitialAdminUser] = useState("admin");
  const [initialAdminEmail, setInitialAdminEmail] = useState("");

  const reloadUsers = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const list = await accountAdminListUsers();
      setUsers(list);
    } catch (e) {
      setLoadErr(accountError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadUsers();
  }, [reloadUsers]);

  const nowSecs = Math.floor(Date.now() / 1000);

  const stats = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let profiles = 0;
    const plans: Record<PlanTier, number> = {
      trial: 0,
      starter: 0,
      pro: 0,
      business: 0,
      vip: 0,
      lifetime: 0,
    };
    for (const u of users) {
      if (u.active && !isUserExpired(u, nowSecs)) active += 1;
      else inactive += 1;
      profiles += u.profile_count ?? 0;
      const pm = getPlanMeta(u.plan_tier, u.expires_at);
      plans[pm.id] += 1;
    }
    return { total: users.length, active, inactive, profiles, plans };
  }, [users, nowSecs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      const expiredOrOff = !u.active || isUserExpired(u, nowSecs);
      if (filterTab === "active" && expiredOrOff) return false;
      if (filterTab === "expired" && !expiredOrOff) return false;
      const pm = getPlanMeta(u.plan_tier, u.expires_at);
      if (planFilter !== "all" && pm.id !== planFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.username ?? "").toLowerCase().includes(q) ||
        (u.email ?? "").toLowerCase().includes(q) ||
        (u.phone ?? "").toLowerCase().includes(q) ||
        (u.company ?? "").toLowerCase().includes(q) ||
        (u.note ?? "").toLowerCase().includes(q) ||
        planLabel(pm).toLowerCase().includes(q) ||
        pm.short.toLowerCase().includes(q)
      );
    });
  }, [users, query, filterTab, planFilter, nowSecs]);

  const openCreateDialog = () => {
    const defPlan = PLAN_META.starter;
    setDisplayName("");
    setUsername("");
    setUsernameTouched(false);
    setEmail("");
    setPhone("");
    setCompany("");
    setPlanTier(defPlan.id);
    setRules({ ...defPlan.defaultRules });
    setPassword(generateSoftwareKey());
    setCreatePreset(defPlan.defaultPreset);
    setCustomDays("30");
    setMaxProfilesText(String(defPlan.defaultQuota));
    setMaxDevicesText(String(defPlan.defaultDevices));
    setNote("");
    setFormErr(null);
    setDialog({ kind: "create" });
  };

  const openEditDialog = (u: ManagedUser) => {
    const pm = getPlanMeta(u.plan_tier, u.expires_at);
    setDisplayName(u.name);
    setUsername(u.username ?? "");
    setUsernameTouched(true);
    setEmail(u.email ?? "");
    setPhone(u.phone ?? "");
    setCompany(u.company ?? "");
    setPlanTier(pm.id);
    setRules(resolveAccountRules(u.rules, u.plan_tier, u.expires_at));
    setPassword("");
    setRenewPreset("keep");
    setCustomDays("30");
    setMaxProfilesText(String(u.max_profiles ?? 0));
    setMaxDevicesText(String(u.max_devices ?? 0));
    setNote(u.note ?? "");
    setRevokeSessions(false);
    setFormErr(null);
    setDialog({ kind: "edit", user: u });
  };

  const openAdminDialog = async () => {
    setBusy(true);
    setFormErr(null);
    try {
      const info = await accountAdminGetSelf();
      setInitialAdminUser(info.username);
      setInitialAdminEmail(info.email ?? "");
      setUsername(info.username);
      setEmail(info.email ?? "");
      setPassword("");
      setDialog({ kind: "adminSelf" });
    } catch (e) {
      toast.fail({ title: accountError(e) });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (u: ManagedUser, nextActive: boolean) => {
    try {
      const updated = await accountAdminSetUserActive(u.id, nextActive);
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)));
    } catch (e) {
      toast.fail({ title: accountError(e) });
    }
  };

  const handleDeleteUser = async (u: ManagedUser) => {
    const ok = await confirmModal({
      title: t("account.userDeleteTitle", { name: u.name }),
      message: t("account.userDeleteMessage"),
      confirmLabel: t("account.userDeleteConfirm"),
      danger: true,
    });
    if (!ok) return;
    try {
      await accountAdminDeleteUser(u.id);
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      toast.ok(t("account.userDeleted", { name: u.name }));
    } catch (e) {
      toast.fail({ title: accountError(e) });
    }
  };

  // Validation
  const cleanName = displayName.trim();
  const cleanUser = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = phone.trim();
  const cleanCompany = company.trim();
  const cleanNote = note.trim();
  const maxProfilesNum = parseNonNegInt(maxProfilesText, 0);
  const maxDevicesNum = parseNonNegInt(maxDevicesText, 0);
  const customDaysNum = parseNonNegInt(customDays, 30);

  const editTarget = dialog?.kind === "edit" ? dialog.user : null;

  const userFormatBad = Boolean(cleanUser) && !isValidAccountUsername(cleanUser);
  const emailFormatBad = Boolean(cleanEmail) && !isValidAccountEmail(cleanEmail);

  const userTaken =
    Boolean(cleanUser) &&
    (dialog?.kind === "create" || dialog?.kind === "edit") &&
    (cleanUser === "admin" ||
      users.some(
        (x) =>
          x.id !== editTarget?.id &&
          ((x.username ?? "").toLowerCase() === cleanUser ||
            (x.email ?? "").toLowerCase() === cleanUser),
      ));

  const emailTaken =
    Boolean(cleanEmail) &&
    (dialog?.kind === "create" || dialog?.kind === "edit") &&
    users.some(
      (x) =>
        x.id !== editTarget?.id &&
        ((x.email ?? "").toLowerCase() === cleanEmail ||
          (x.username ?? "").toLowerCase() === cleanEmail),
    );

  const shortPwd = Boolean(password) && password.length <= 5;

  const createReady =
    dialog?.kind === "create" &&
    (Boolean(cleanUser) || Boolean(cleanEmail)) &&
    !userFormatBad &&
    !emailFormatBad &&
    !userTaken &&
    !emailTaken &&
    password.length >= 6;

  const editOrigRules = editTarget
    ? resolveAccountRules(editTarget.rules, editTarget.plan_tier, editTarget.expires_at)
    : null;
  const rulesChanged = Boolean(
    editOrigRules && RULE_DEFS.some((d) => rules[d.key] !== editOrigRules[d.key]),
  );
  const editOrigPlan = editTarget ? getPlanMeta(editTarget.plan_tier, editTarget.expires_at).id : null;

  const editChanged =
    Boolean(editTarget) &&
    (cleanName !== editTarget!.name ||
      cleanUser !== (editTarget!.username ?? "").toLowerCase() ||
      cleanEmail !== (editTarget!.email ?? "").toLowerCase() ||
      cleanPhone !== (editTarget!.phone ?? "") ||
      cleanCompany !== (editTarget!.company ?? "") ||
      planTier !== editOrigPlan ||
      rulesChanged ||
      maxProfilesNum !== (editTarget!.max_profiles ?? 0) ||
      maxDevicesNum !== (editTarget!.max_devices ?? 0) ||
      cleanNote !== (editTarget!.note ?? "") ||
      renewPreset !== "keep" ||
      Boolean(password) ||
      revokeSessions);

  const editReady =
    Boolean(editTarget) &&
    Boolean(cleanName) &&
    (Boolean(cleanUser) || Boolean(cleanEmail)) &&
    !userFormatBad &&
    !emailFormatBad &&
    !userTaken &&
    !emailTaken &&
    !shortPwd &&
    editChanged;

  const adminBadUser = dialog?.kind === "adminSelf" && (!cleanUser || !isValidAccountUsername(cleanUser));
  const adminChanged =
    dialog?.kind === "adminSelf" &&
    (cleanUser !== initialAdminUser.toLowerCase() ||
      cleanEmail !== initialAdminEmail.toLowerCase() ||
      Boolean(password));
  const adminReady =
    dialog?.kind === "adminSelf" &&
    !adminBadUser &&
    !emailFormatBad &&
    !shortPwd &&
    adminChanged;

  const submitDialog = async () => {
    if (!dialog) return;
    if (dialog.kind === "issued") {
      setDialog(null);
      return;
    }
    if (dialog.kind === "create") {
      if (!createReady || busy) return;
      setBusy(true);
      setFormErr(null);
      try {
        const expiresAt = computeCreateExpiry(createPreset, customDaysNum);
        const effectiveUser = cleanUser || cleanEmail;
        const created = await accountAdminCreateUser({
          name: cleanName || effectiveUser,
          username: cleanUser || undefined,
          email: cleanEmail || undefined,
          phone: cleanPhone || undefined,
          company: cleanCompany || undefined,
          planTier,
          rules,
          password,
          expiresAt,
          maxProfiles: maxProfilesNum,
          maxDevices: maxDevicesNum,
          note: cleanNote,
        });
        setUsers((prev) => [created, ...prev]);
        setDialog({ kind: "issued", data: { user: created, password } });
      } catch (e) {
        setFormErr(accountError(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (dialog.kind === "edit") {
      if (!editReady || busy) return;
      setBusy(true);
      setFormErr(null);
      try {
        const expPatch = computeRenewExpiry(renewPreset, customDaysNum, dialog.user.expires_at);
        const updated = await accountAdminUpdateUser(dialog.user.id, {
          name: cleanName,
          username: cleanUser || dialog.user.username || undefined,
          email: cleanEmail,
          phone: cleanPhone,
          company: cleanCompany,
          planTier,
          rules,
          password: password || undefined,
          expiresAt: expPatch.expiresAt,
          clearExpiry: expPatch.clearExpiry,
          maxProfiles: maxProfilesNum,
          maxDevices: maxDevicesNum,
          note: cleanNote,
          revokeSessions,
        });
        setUsers((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        if (password) {
          setDialog({ kind: "issued", data: { user: updated, password } });
        } else {
          toast.ok(t("account.userSaved", { name: updated.name }));
          setDialog(null);
        }
      } catch (e) {
        setFormErr(accountError(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (dialog.kind === "adminSelf") {
      if (!adminReady || busy) return;
      setBusy(true);
      setFormErr(null);
      try {
        await accountAdminUpdateSelf({
          username: cleanUser !== initialAdminUser.toLowerCase() ? cleanUser : undefined,
          email: cleanEmail !== initialAdminEmail.toLowerCase() ? cleanEmail : undefined,
          newPassword: password || undefined,
        });
        void useAccount.getState().load().catch(() => {});
        toast.ok(t("team.adminAccountSaved"));
        setDialog(null);
      } catch (e) {
        setFormErr(accountError(e));
      } finally {
        setBusy(false);
      }
    }
  };

  const formatHandoverText = (data: HandoverPayload): string => {
    const u = data.user;
    const pm = getPlanMeta(u.plan_tier, u.expires_at);
    const resolved = resolveAccountRules(u.rules, u.plan_tier, u.expires_at);
    const enabledRules = RULE_DEFS.filter((d) => resolved[d.key]).map((d) => t(d.labelKey));
    const expWord =
      u.expires_at != null ? fmtDay(`@${u.expires_at}`) : t("users.expiryLifetime");
    const quotaWord = Boolean(u.max_profiles)
      ? String(u.max_profiles)
      : t("users.unlimitedQuota");
    const devWord = Boolean(u.max_devices)
      ? t("users.deviceCount", { n: u.max_devices ?? 0 })
      : t("users.unlimitedQuota");
    const lines = [
      `LPBrowser — ${u.name}`,
      `${t("users.planSectionLabel")}: ${planLabel(pm)}`,
      ...(u.username ? [`${t("account.usernameLabel")}: ${u.username}`] : []),
      ...(u.email ? [`${t("users.emailLabel")}: ${u.email}`] : []),
      ...(u.phone ? [`${t("users.phoneLabel")}: ${u.phone}`] : []),
      ...(u.company ? [`${t("users.companyLabel")}: ${u.company}`] : []),
      `${t("users.keyLabel")}: ${data.password}`,
      `${t("users.durationLabel")}: ${expWord}`,
      `${t("users.maxProfilesLabel")}: ${quotaWord}`,
      `${t("users.maxDevicesShort")}: ${devWord}`,
      `${t("users.rulesSectionLabel")}: ${enabledRules.join(", ")}`,
    ];
    return lines.join("\n");
  };

  const copyHandover = async (data: HandoverPayload) => {
    try {
      await clip.write(formatHandoverText(data));
      toast.ok(t("kit.copied"));
    } catch (e) {
      toast.fail({ title: t("copyField.failed"), detail: e });
    }
  };

  const createDurationOptions = useMemo(
    () => [
      { value: "lifetime", label: t("users.expiryLifetime") },
      { value: "7d", label: t("users.durationDays", { days: 7 }) },
      { value: "30d", label: t("users.durationDays", { days: 30 }) },
      { value: "90d", label: t("users.durationDays", { days: 90 }) },
      { value: "180d", label: t("users.durationDays", { days: 180 }) },
      { value: "365d", label: t("users.durationDays", { days: 365 }) },
      { value: "custom", label: t("users.durationCustom") },
    ],
    [t],
  );

  const renewDurationOptions = useMemo(
    () => [
      { value: "keep", label: t("users.renewKeep") },
      { value: "+7d", label: t("users.renewAddDays", { days: 7 }) },
      { value: "+30d", label: t("users.renewAddDays", { days: 30 }) },
      { value: "+90d", label: t("users.renewAddDays", { days: 90 }) },
      { value: "+180d", label: t("users.renewAddDays", { days: 180 }) },
      { value: "+365d", label: t("users.renewAddDays", { days: 365 }) },
      { value: "custom", label: t("users.durationCustom") },
      { value: "lifetime", label: t("users.expiryLifetime") },
    ],
    [t],
  );

  const headerCount =
    filtered.length === users.length
      ? users.length
      : { shown: filtered.length, total: users.length };

  const dialogTitle =
    dialog?.kind === "create"
      ? t("account.userCreateTitle")
      : dialog?.kind === "issued"
        ? t("users.handoverTitle")
        : dialog?.kind === "edit"
          ? t("account.userEditTitle", { name: dialog.user.name })
          : dialog?.kind === "adminSelf"
            ? t("team.adminAccountTitle")
            : "";

  const dialogConfirmLabel =
    dialog?.kind === "create"
      ? t("account.userCreateConfirm")
      : dialog?.kind === "issued"
        ? t("users.doneBtn")
        : t("account.saveChanges");

  const dialogConfirmDisabled =
    dialog?.kind === "create"
      ? !createReady
      : dialog?.kind === "edit"
        ? !editReady
        : dialog?.kind === "adminSelf"
          ? !adminReady
          : false;

  return (
    <>
      <PageHeader
        title={t("users.pageTitle")}
        count={loading ? undefined : headerCount}
        filter={{
          value: query,
          onChange: setQuery,
          placeholder: t("users.searchPlaceholder"),
        }}
        actions={
          <div className="flex items-center gap-1.5">
            <IconButton
              size="small"
              label={t("users.refreshBtn")}
              icon={<RefreshIcon className="size-[17px]" />}
              disabled={loading}
              onClick={() => void reloadUsers()}
            />
            <Button
              variant="neutral"
              mode="stroke"
              size="small"
              className="acct-btn-admin"
              leftIcon={<CrownIcon className="size-[16px]" />}
              onClick={() => void openAdminDialog()}
            >
              <span className="acct-name-admin-text font-bold">
                {t("users.adminCredentialsBtn")}
              </span>
            </Button>
            <Button
              variant="primary"
              mode="filled"
              size="small"
              leftIcon={<AddIcon className="size-[17px]" />}
              onClick={openCreateDialog}
            >
              {t("users.issueBtn")}
            </Button>
          </div>
        }
      />

      <PageBody>
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-surface border border-stroke-soft-200 bg-bg-white-0 px-4 py-3">
              <div className="text-help text-text-soft-400">{t("users.statTotal")}</div>
              <div className="mt-1 text-page-title tabular-nums text-text-strong-950">
                {stats.total}
              </div>
            </div>
            <div className="rounded-surface border border-stroke-soft-200 bg-bg-white-0 px-4 py-3">
              <div className="text-help text-text-soft-400">{t("users.statActive")}</div>
              <div className="mt-1 text-page-title tabular-nums text-success-base">
                {stats.active}
              </div>
            </div>
            <div className="rounded-surface border border-stroke-soft-200 bg-bg-white-0 px-4 py-3">
              <div className="text-help text-text-soft-400">{t("users.statInactive")}</div>
              <div className="mt-1 text-page-title tabular-nums text-warning-text">
                {stats.inactive}
              </div>
            </div>
            <div className="rounded-surface border border-stroke-soft-200 bg-bg-white-0 px-4 py-3">
              <div className="text-help text-text-soft-400">{t("users.statProfiles")}</div>
              <div className="mt-1 text-page-title tabular-nums text-text-strong-950">
                {stats.profiles}
              </div>
            </div>
          </div>

          {/* Plan tier quick-filter strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="neutral"
              mode="stroke"
              size="xsmall"
              className={cn(
                "acct-pill acct-tone-neutral h-[26px]",
                planFilter === "all" && "acct-chip-active",
              )}
              onClick={() => setPlanFilter("all")}
            >
              <span>{t("users.allPlansFilter")}</span>
              <span className="font-bold tabular-nums">{stats.total}</span>
            </Button>
            {PLAN_ORDER.map((pid) => {
              const m = PLAN_META[pid];
              const active = planFilter === pid;
              return (
                <Button
                  key={pid}
                  variant="neutral"
                  mode="stroke"
                  size="xsmall"
                  className={cn(
                    "acct-pill h-[26px]",
                    `acct-tone-${m.tone}`,
                    active && "acct-chip-active",
                  )}
                  leftIcon={<PlanTierIcon tier={pid} className="size-[12px]" />}
                  onClick={() => setPlanFilter(active ? "all" : pid)}
                >
                  <span>{planLabel(m)}</span>
                  <span className="font-bold tabular-nums">{stats.plans[pid]}</span>
                </Button>
              );
            })}
          </div>

          {/* Filter tabs & subtitle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentControl
              size="xsmall"
              fit
              aria-label={t("users.filterLabel")}
              value={filterTab}
              onChange={(v) => setFilterTab(v as FilterTab)}
              items={[
                { value: "all", label: t("users.filterAll"), count: stats.total },
                { value: "active", label: t("users.filterActive"), count: stats.active },
                { value: "expired", label: t("users.filterExpired"), count: stats.inactive },
              ]}
            />
            <p className="m-0 text-help text-text-sub-600">{t("account.usersSubtitle")}</p>
          </div>

          {/* User & license list */}
          <div className="list-tile flex min-h-0 flex-1 flex-col overflow-hidden">
            {loading ? (
              <LoadingRows rows={6} rowHeight={56} />
            ) : loadErr ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <LoadError
                  what={t("users.loadFailed")}
                  error={loadErr}
                  onRetry={() => void reloadUsers()}
                />
              </div>
            ) : users.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  icon={<IdCardIcon className="size-[24px]" />}
                  title={t("account.usersEmpty")}
                  hint={t("users.emptyHint")}
                  action={{
                    label: t("users.issueBtn"),
                    icon: <AddIcon className="size-3.5" />,
                    onClick: openCreateDialog,
                  }}
                />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  title={t("users.noResults", { q: query.trim() || filterTab })}
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-[minmax(220px,2fr)_minmax(180px,1.4fr)_minmax(140px,1fr)_auto] items-center gap-3 border-b border-stroke-soft-200 px-4 py-2 text-micro text-text-soft-400">
                  <span>{t("users.colAccount")}</span>
                  <span>{t("users.colLicense")}</span>
                  <span>{t("users.colUsage")}</span>
                  <span className="text-right">{t("users.colActions")}</span>
                </div>
                <div className="min-h-0 flex-1 divide-y divide-stroke-soft-200 overflow-y-auto">
                  {filtered.map((u) => {
                    const expired = isUserExpired(u, nowSecs);
                    const daysLeft = daysUntilExpiry(u.expires_at, nowSecs);
                    const showDistinctEmail =
                      Boolean(u.email) &&
                      (u.email ?? "").toLowerCase() !== (u.username ?? "").toLowerCase();
                    const devCount = u.device_count ?? 0;
                    const maxDev = u.max_devices ?? 0;
                    const devLimitHit = maxDev > 0 && devCount >= maxDev;

                    return (
                      <div
                        key={u.id}
                        data-managed-user={u.username ?? u.id}
                        className="grid grid-cols-[minmax(220px,2fr)_minmax(180px,1.4fr)_minmax(140px,1fr)_auto] items-center gap-3 px-4 py-3 transition-hover hover:bg-bg-hover"
                      >
                        {/* Identity, Plan Badge, Contact & Note */}
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <AccountStyledName
                              name={u.name}
                              active={u.active}
                              planTier={u.plan_tier}
                              expiresAt={u.expires_at}
                              rules={u.rules}
                              nowSecs={nowSecs}
                              showPowerTag
                              className="text-ui"
                            />
                            <AccountPlanBadge
                              planTier={u.plan_tier}
                              expiresAt={u.expires_at}
                            />
                          </div>
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {u.username && (
                              <span className="inline-flex min-w-0 items-center gap-0.5">
                                <span className="truncate text-mono text-text-sub-600">
                                  @{u.username}
                                </span>
                                <CopyButton
                                  size="3xsmall"
                                  label={t("account.copyUsername")}
                                  onCopy={async () => {
                                    await clip.write(u.username!);
                                  }}
                                />
                              </span>
                            )}
                            {showDistinctEmail && (
                              <span className="inline-flex min-w-0 items-center gap-0.5">
                                <span className="truncate text-secondary text-text-soft-400">
                                  {u.email}
                                </span>
                                <CopyButton
                                  size="3xsmall"
                                  label={t("users.copyEmail")}
                                  onCopy={async () => {
                                    await clip.write(u.email!);
                                  }}
                                />
                              </span>
                            )}
                            {u.phone && (
                              <span className="inline-flex min-w-0 items-center gap-1 text-help text-text-sub-600">
                                <PhoneIcon className="size-[12px] shrink-0 text-icon-soft-400" />
                                <span className="truncate">{u.phone}</span>
                              </span>
                            )}
                            {u.company && (
                              <span className="inline-flex min-w-0 items-center gap-1 text-help text-text-sub-600">
                                <BuildingIcon className="size-[12px] shrink-0 text-icon-soft-400" />
                                <span className="truncate">{u.company}</span>
                              </span>
                            )}
                          </div>
                          {u.note && (
                            <Tooltip content={u.note} whenTruncated>
                              <span className="truncate text-help text-text-soft-400">
                                {u.note}
                              </span>
                            </Tooltip>
                          )}
                        </div>

                        {/* License duration tier & rule pills */}
                        <div className="flex min-w-0 flex-col items-start gap-1">
                          <AccountDurationBadge
                            active={u.active}
                            expiresAt={u.expires_at}
                            nowSecs={nowSecs}
                          />
                          {u.expires_at == null ? (
                            <span className="text-help text-text-soft-400">
                              {t("users.expiryLifetime")}
                            </span>
                          ) : expired ? (
                            <span className="text-help text-error-text">
                              {t("users.expiredOn", { date: fmtDay(`@${u.expires_at}`) })}
                            </span>
                          ) : daysLeft !== null && daysLeft <= 7 ? (
                            <span className="text-help text-warning-text">
                              {t("users.expiresSoon", {
                                days: daysLeft,
                                date: fmtDay(`@${u.expires_at}`),
                              })}
                            </span>
                          ) : (
                            <span className="text-help text-text-sub-600">
                              {t("users.expiresOn", {
                                days: daysLeft ?? 0,
                                date: fmtDay(`@${u.expires_at}`),
                              })}
                            </span>
                          )}
                          <AccountRulePills
                            rules={u.rules}
                            planTier={u.plan_tier}
                            expiresAt={u.expires_at}
                          />
                        </div>

                        {/* Quota & active devices */}
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-secondary tabular-nums text-text-strong-950">
                            {Boolean(u.max_profiles)
                              ? t("users.quotaLimited", {
                                  used: u.profile_count ?? 0,
                                  max: u.max_profiles ?? 0,
                                })
                              : t("users.quotaUnlimited", { used: u.profile_count ?? 0 })}
                          </span>
                          <span
                            className={cn(
                              "text-help tabular-nums",
                              devLimitHit ? "font-semibold text-error-text" : "text-text-soft-400",
                            )}
                          >
                            {maxDev > 0
                              ? t("users.deviceQuotaLimited", { used: devCount, max: maxDev })
                              : t("users.deviceCount", { n: devCount })}
                          </span>
                        </div>

                        {/* Quick actions */}
                        <div className="flex shrink-0 items-center justify-end gap-2">
                          <Switch
                            aria-label={t("account.userActiveSwitch", { name: u.name })}
                            checked={u.active}
                            onChange={(checked) => void handleToggleActive(u, checked)}
                          />
                          <Button
                            variant="neutral"
                            mode="stroke"
                            size="xsmall"
                            leftIcon={<KeyIcon className="size-3.5" />}
                            onClick={() => openEditDialog(u)}
                          >
                            {t("users.manageBtn")}
                          </Button>
                          <IconButton
                            size="3xsmall"
                            label={t("account.deleteUserBtn", { name: u.name })}
                            icon={<DeleteIcon className="size-3.5" />}
                            onClick={() => void handleDeleteUser(u)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </PageBody>

      {/* Provision / Edit / Handover / Admin Credentials Dialog */}
      <DialogModal
        open={dialog !== null}
        onClose={() => {
          if (!busy) {
            setFormErr(null);
            setDialog(null);
          }
        }}
        icon={<KeyIcon className="size-3.5" />}
        title={dialogTitle}
        confirmLabel={dialogConfirmLabel}
        hideCancel={dialog?.kind === "issued"}
        onConfirm={() => void submitDialog()}
        isLoading={busy}
        isDisabled={dialogConfirmDisabled}
        footerNote={
          formErr ? (
            <span role="alert" className="text-error-text">
              {formErr}
            </span>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3 py-3">
          {dialog?.kind === "create" && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-help font-semibold text-text-sub-600">
                  {t("users.planSectionLabel")}
                </span>
                <AccountPlanPicker
                  value={planTier}
                  onChange={(nextTier) => {
                    const m = PLAN_META[nextTier];
                    setPlanTier(nextTier);
                    setCreatePreset(m.defaultPreset);
                    setMaxProfilesText(String(m.defaultQuota));
                    setMaxDevicesText(String(m.defaultDevices));
                    setRules({ ...m.defaultRules });
                  }}
                />
              </div>

              <Input
                autoFocus
                inputSize="xsmall"
                label={t("account.userDisplayNameLabel")}
                placeholder={t("account.userDisplayNamePlaceholder")}
                value={displayName}
                maxLength={80}
                onChange={(e) => {
                  const val = e.target.value;
                  setDisplayName(val);
                  setFormErr(null);
                  if (!usernameTouched) {
                    setUsername(suggestAccountUsername(val));
                  }
                }}
              />

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Input
                  inputSize="xsmall"
                  label={t("account.usernameLabel")}
                  placeholder={t("users.usernameOptionalPlaceholder")}
                  value={username}
                  maxLength={64}
                  error={
                    userTaken
                      ? t("account.errUsernameTaken")
                      : userFormatBad
                        ? t("account.errBadUsername")
                        : undefined
                  }
                  onChange={(e) => {
                    setUsernameTouched(true);
                    setUsername(e.target.value);
                    setFormErr(null);
                  }}
                />
                <Input
                  inputSize="xsmall"
                  label={t("users.emailLabel")}
                  placeholder={t("users.emailPlaceholder")}
                  value={email}
                  maxLength={120}
                  error={
                    emailTaken
                      ? t("account.errEmailTaken")
                      : emailFormatBad
                        ? t("account.errBadEmail")
                        : undefined
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setEmail(val);
                    setFormErr(null);
                    if (!usernameTouched && !displayName.trim()) {
                      setUsername(suggestAccountUsername(val));
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Input
                  inputSize="xsmall"
                  label={t("users.phoneLabel")}
                  placeholder={t("users.phonePlaceholder")}
                  value={phone}
                  maxLength={60}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <Input
                  inputSize="xsmall"
                  label={t("users.companyLabel")}
                  placeholder={t("users.companyPlaceholder")}
                  value={company}
                  maxLength={100}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </div>

              <div className="flex items-end gap-1.5">
                <div className="min-w-0 flex-1">
                  <Input
                    type="text"
                    inputSize="xsmall"
                    label={t("users.keyLabel")}
                    placeholder={t("account.newPasswordPlaceholder")}
                    value={password}
                    maxLength={256}
                    error={shortPwd ? t("account.errPasswordShort") : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFormErr(null);
                    }}
                  />
                </div>
                <CopyButton
                  size="small"
                  label={t("account.copyPassword")}
                  onCopy={async () => {
                    await clip.write(password);
                  }}
                />
                <IconButton
                  size="small"
                  label={t("users.generateKeyBtn")}
                  icon={<RegenerateIcon className="size-[14px]" />}
                  onClick={() => {
                    setPassword(generateSoftwareKey());
                    setFormErr(null);
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <Select
                  size="xsmall"
                  label={t("users.durationLabel")}
                  value={createPreset}
                  options={createDurationOptions}
                  onChange={(v) => setCreatePreset(v as CreateDurationPreset)}
                />
                <Input
                  type="number"
                  inputSize="xsmall"
                  label={t("users.maxProfilesLabel")}
                  placeholder="0"
                  value={maxProfilesText}
                  onChange={(e) => setMaxProfilesText(e.target.value)}
                />
                <Input
                  type="number"
                  inputSize="xsmall"
                  label={t("users.maxDevicesLabel")}
                  placeholder="0"
                  value={maxDevicesText}
                  onChange={(e) => setMaxDevicesText(e.target.value)}
                />
              </div>

              {createPreset === "custom" && (
                <Input
                  type="number"
                  inputSize="xsmall"
                  label={t("users.customDaysLabel")}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                />
              )}

              <div className="flex flex-col gap-1.5">
                <span className="text-help font-semibold text-text-sub-600">
                  {t("users.rulesSectionLabel")}
                </span>
                <AccountRuleToggles value={rules} onChange={setRules} />
              </div>

              <Input
                inputSize="xsmall"
                label={t("users.noteLabel")}
                placeholder={t("users.notePlaceholder")}
                value={note}
                maxLength={300}
                onChange={(e) => setNote(e.target.value)}
              />

              <p className="m-0 text-help text-text-soft-400">
                {t("users.createHelp")}
              </p>
            </>
          )}

          {dialog?.kind === "edit" && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-help font-semibold text-text-sub-600">
                  {t("users.planSectionLabel")}
                </span>
                <AccountPlanPicker value={planTier} onChange={setPlanTier} />
              </div>

              <Input
                inputSize="xsmall"
                label={t("account.userDisplayNameLabel")}
                placeholder={t("account.userDisplayNamePlaceholder")}
                value={displayName}
                maxLength={80}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setFormErr(null);
                }}
              />

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Input
                  inputSize="xsmall"
                  label={t("account.usernameLabel")}
                  placeholder={t("account.usernamePlaceholder")}
                  value={username}
                  maxLength={64}
                  error={
                    userTaken
                      ? t("account.errUsernameTaken")
                      : userFormatBad
                        ? t("account.errBadUsername")
                        : undefined
                  }
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setFormErr(null);
                  }}
                />
                <Input
                  inputSize="xsmall"
                  label={t("users.emailLabel")}
                  placeholder={t("users.emailPlaceholder")}
                  value={email}
                  maxLength={120}
                  error={
                    emailTaken
                      ? t("account.errEmailTaken")
                      : emailFormatBad
                        ? t("account.errBadEmail")
                        : undefined
                  }
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFormErr(null);
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Input
                  inputSize="xsmall"
                  label={t("users.phoneLabel")}
                  placeholder={t("users.phonePlaceholder")}
                  value={phone}
                  maxLength={60}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <Input
                  inputSize="xsmall"
                  label={t("users.companyLabel")}
                  placeholder={t("users.companyPlaceholder")}
                  value={company}
                  maxLength={100}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <Select
                  size="xsmall"
                  label={t("users.renewLabel")}
                  value={renewPreset}
                  options={renewDurationOptions}
                  onChange={(v) => setRenewPreset(v as RenewDurationPreset)}
                />
                <Input
                  type="number"
                  inputSize="xsmall"
                  label={t("users.maxProfilesLabel")}
                  placeholder="0"
                  value={maxProfilesText}
                  onChange={(e) => setMaxProfilesText(e.target.value)}
                />
                <Input
                  type="number"
                  inputSize="xsmall"
                  label={t("users.maxDevicesLabel")}
                  placeholder="0"
                  value={maxDevicesText}
                  onChange={(e) => setMaxDevicesText(e.target.value)}
                />
              </div>

              {renewPreset === "custom" && (
                <Input
                  type="number"
                  inputSize="xsmall"
                  label={t("users.customDaysLabel")}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                />
              )}

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-help font-semibold text-text-sub-600">
                    Quyền hạn &amp; Rules tài khoản
                  </span>
                  <Button
                    variant="neutral"
                    mode="ghost"
                    size="xsmall"
                    onClick={() => {
                      const m = PLAN_META[planTier];
                      setMaxProfilesText(String(m.defaultQuota));
                      setMaxDevicesText(String(m.defaultDevices));
                      setRules({ ...m.defaultRules });
                    }}
                  >
                    {t("users.applyPlanDefaults")}
                  </Button>
                </div>
                <AccountRuleToggles value={rules} onChange={setRules} />
              </div>

              <div className="flex items-end gap-1.5">
                <div className="min-w-0 flex-1">
                  <Input
                    type="text"
                    inputSize="xsmall"
                    label={t("users.reissueKeyLabel")}
                    placeholder={t("team.resetPasswordPlaceholder")}
                    value={password}
                    maxLength={256}
                    error={shortPwd ? t("account.errPasswordShort") : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFormErr(null);
                    }}
                  />
                </div>
                {Boolean(password) && (
                  <CopyButton
                    size="small"
                    label={t("account.copyPassword")}
                    onCopy={async () => {
                      await clip.write(password);
                    }}
                  />
                )}
                <IconButton
                  size="small"
                  label={t("users.generateKeyBtn")}
                  icon={<RegenerateIcon className="size-[14px]" />}
                  onClick={() => {
                    setPassword(generateSoftwareKey());
                    setFormErr(null);
                  }}
                />
              </div>

              <Input
                inputSize="xsmall"
                label={t("users.noteLabel")}
                placeholder={t("users.notePlaceholder")}
                value={note}
                maxLength={300}
                onChange={(e) => setNote(e.target.value)}
              />

              <Checkbox
                checked={revokeSessions}
                onCheckedChange={(checked) => setRevokeSessions(checked)}
                label={
                  <span className="text-secondary text-text-sub-600">
                    {t("users.revokeSessionsLabel")}
                  </span>
                }
              />
            </>
          )}

          {dialog?.kind === "issued" && (
            <div className="flex flex-col gap-3 rounded-control border border-stroke-soft-200 bg-bg-weak-50 px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <AccountStyledName
                    name={dialog.data.user.name}
                    active={dialog.data.user.active}
                    planTier={dialog.data.user.plan_tier}
                    expiresAt={dialog.data.user.expires_at}
                    rules={dialog.data.user.rules}
                    nowSecs={nowSecs}
                    showPowerTag
                    className="text-ui"
                  />
                  <AccountPlanBadge
                    planTier={dialog.data.user.plan_tier}
                    expiresAt={dialog.data.user.expires_at}
                  />
                </div>
                <Button
                  variant="primary"
                  mode="filled"
                  size="xsmall"
                  leftIcon={<CopyIcon className="size-[14px]" />}
                  onClick={() => void copyHandover(dialog.data)}
                >
                  {t("users.copyHandoverBtn")}
                </Button>
              </div>

              <div className="grid grid-cols-[112px_minmax(0,1fr)_24px] items-center gap-1.5 text-secondary">
                {dialog.data.user.username && (
                  <>
                    <span className="text-text-soft-400">{t("account.usernameLabel")}</span>
                    <span data-selectable className="truncate text-mono text-text-strong-950">
                      {dialog.data.user.username}
                    </span>
                    <CopyButton
                      size="3xsmall"
                      label={t("account.copyUsername")}
                      onCopy={async () => {
                        await clip.write(dialog.data.user.username!);
                      }}
                    />
                  </>
                )}

                {dialog.data.user.email && (
                  <>
                    <span className="text-text-soft-400">{t("users.emailLabel")}</span>
                    <span data-selectable className="truncate text-mono text-text-strong-950">
                      {dialog.data.user.email}
                    </span>
                    <CopyButton
                      size="3xsmall"
                      label={t("users.copyEmail")}
                      onCopy={async () => {
                        await clip.write(dialog.data.user.email!);
                      }}
                    />
                  </>
                )}

                <span className="text-text-soft-400">{t("users.keyLabel")}</span>
                <span data-selectable className="truncate text-mono text-text-strong-950">
                  {dialog.data.password}
                </span>
                <CopyButton
                  size="3xsmall"
                  label={t("account.copyPassword")}
                  onCopy={async () => {
                    await clip.write(dialog.data.password);
                  }}
                />

                <span className="text-text-soft-400">{t("users.durationLabel")}</span>
                <span className="truncate text-text-strong-950">
                  {dialog.data.user.expires_at != null
                    ? fmtDay(`@${dialog.data.user.expires_at}`)
                    : t("users.expiryLifetime")}
                </span>
                <span />

                <span className="text-text-soft-400">{t("users.maxProfilesLabel")}</span>
                <span className="truncate text-text-strong-950">
                  {Boolean(dialog.data.user.max_profiles)
                    ? String(dialog.data.user.max_profiles)
                    : t("users.unlimitedQuota")}
                </span>
                <span />
              </div>

              <AccountRulePills
                rules={dialog.data.user.rules}
                planTier={dialog.data.user.plan_tier}
                expiresAt={dialog.data.user.expires_at}
                showOff
              />

              <p className="m-0 text-help text-text-sub-600">
                {t("users.handoverHelp")}
              </p>
            </div>
          )}

          {dialog?.kind === "adminSelf" && (
            <>
              <Input
                autoFocus
                inputSize="xsmall"
                label={t("account.usernameLabel")}
                placeholder={t("account.usernamePlaceholder")}
                value={username}
                maxLength={64}
                error={adminBadUser ? t("account.errBadUsername") : undefined}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setFormErr(null);
                }}
              />
              <Input
                inputSize="xsmall"
                label={t("users.emailLabel")}
                placeholder={t("users.emailPlaceholder")}
                value={email}
                maxLength={120}
                error={emailFormatBad ? t("account.errBadEmail") : undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFormErr(null);
                }}
              />
              <div className="flex items-end gap-1.5">
                <div className="min-w-0 flex-1">
                  <Input
                    type="text"
                    inputSize="xsmall"
                    label={t("team.resetPasswordLabel")}
                    placeholder={t("team.resetPasswordPlaceholder")}
                    value={password}
                    maxLength={256}
                    error={shortPwd ? t("account.errPasswordShort") : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFormErr(null);
                    }}
                  />
                </div>
                {Boolean(password) && (
                  <CopyButton
                    size="small"
                    label={t("account.copyPassword")}
                    onCopy={async () => {
                      await clip.write(password);
                    }}
                  />
                )}
                <IconButton
                  size="small"
                  label={t("account.generatePassword")}
                  icon={<RegenerateIcon className="size-3.5" />}
                  onClick={() => {
                    setPassword(generateSoftwareKey());
                    setFormErr(null);
                  }}
                />
              </div>
              <p className="m-0 text-help text-text-soft-400">{t("team.adminAccountHelp")}</p>
            </>
          )}
        </div>
      </DialogModal>
    </>
  );
}

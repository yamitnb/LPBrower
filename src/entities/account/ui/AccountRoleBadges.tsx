import type { ReactNode } from "react";
import { Button, Tooltip, cn } from "@proxyshard/shardx-ui-kit";
import {
  AlertCircleIcon,
  AlertIcon,
  BriefcaseIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  CrownIcon,
  FireIcon,
  InfinityIcon,
  KeyIcon,
  LinuxOsIcon,
  LockedIcon,
  NavAutomationIcon,
  NavBrowsersIcon,
  NavExtensionsIcon,
  NavPatchLogIcon,
  NavProxiesIcon,
  RocketIcon,
  SyncedIcon,
} from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import type { AccountRuleKey, AccountRules, PlanTier } from "../model/types";
import {
  PLAN_META,
  PLAN_ORDER,
  RULE_DEFS,
  countEnabledRules,
  getAccountRoleClass,
  getDurationTier,
  getPlanMeta,
  planLabel,
  resolveAccountRules,
  type DurationTierKey,
} from "../lib/roles";

export function PlanTierIcon({ tier, className = "size-[13px]" }: { tier: PlanTier; className?: string }) {
  switch (tier) {
    case "trial":
      return <NavPatchLogIcon className={className} />;
    case "starter":
      return <NavBrowsersIcon className={className} />;
    case "pro":
      return <RocketIcon className={className} />;
    case "business":
      return <BriefcaseIcon className={className} />;
    case "vip":
      return <CrownIcon className={className} />;
    case "lifetime":
      return <InfinityIcon className={className} />;
  }
}

export function RuleKeyIcon({ ruleKey, className = "size-[12px]" }: { ruleKey: AccountRuleKey; className?: string }) {
  switch (ruleKey) {
    case "cloud_sync":
      return <SyncedIcon className={className} />;
    case "proxy_socks5":
      return <NavProxiesIcon className={className} />;
    case "automation":
      return <NavAutomationIcon className={className} />;
    case "extensions":
      return <NavExtensionsIcon className={className} />;
    case "api_access":
      return <LinuxOsIcon className={className} />;
    case "export_cookies":
      return <KeyIcon className={className} />;
  }
}

function DurationTierIcon({ tier, className = "size-[12px]" }: { tier: DurationTierKey; className?: string }) {
  switch (tier) {
    case "disabled":
      return <LockedIcon className={className} />;
    case "expired":
      return <AlertCircleIcon className={className} />;
    case "today":
      return <FireIcon className={className} />;
    case "soon":
      return <AlertIcon className={className} />;
    case "month":
      return <ClockIcon className={className} />;
    case "quarter":
      return <CalendarIcon className={className} />;
    case "long":
      return <CheckCircleIcon className={className} />;
    case "lifetime":
      return <InfinityIcon className={className} />;
  }
}

export function AccountAdminPill({ label }: { label?: string }) {
  const t = useT();
  return (
    <span className="acct-admin-pill">
      <CrownIcon className="size-[11px]" />
      <span className="acct-name-admin-text">{label ?? t("accountRoles.adminLabel")}</span>
    </span>
  );
}

export function AccountPlanBadge({
  planTier,
  expiresAt,
  compact = false,
}: {
  planTier?: string | null;
  expiresAt?: number | null;
  compact?: boolean;
}) {
  const t = useT();
  const m = getPlanMeta(planTier, expiresAt);
  const fullLabel = planLabel(m);
  return (
    <Tooltip content={t("accountRoles.planTooltip", { plan: fullLabel })}>
      <span className={cn("acct-pill", compact && "acct-pill-xs", `acct-tone-${m.tone}`)}>
        <PlanTierIcon tier={m.id} className={compact ? "size-[11px]" : "size-[12px]"} />
        <span>{compact ? m.short : fullLabel}</span>
      </span>
    </Tooltip>
  );
}

export function AccountDurationBadge({
  active = true,
  expiresAt,
  nowSecs,
}: {
  active?: boolean;
  expiresAt?: number | null;
  nowSecs?: number;
}) {
  useT();
  const d = getDurationTier({ active, expires_at: expiresAt }, nowSecs);
  return (
    <span className={cn("acct-pill", `acct-tone-${d.tone}`)}>
      <DurationTierIcon tier={d.key} />
      <span>{d.label}</span>
    </span>
  );
}

export function AccountStyledName({
  name,
  admin = false,
  active = true,
  planTier,
  expiresAt,
  rules,
  nowSecs,
  showPowerTag = false,
  className,
}: {
  name: string;
  admin?: boolean;
  active?: boolean;
  planTier?: string | null;
  expiresAt?: number | null;
  rules?: Partial<AccountRules> | null;
  nowSecs?: number;
  showPowerTag?: boolean;
  className?: string;
}) {
  const t = useT();
  const now = nowSecs ?? Math.floor(Date.now() / 1000);
  const roleCls = getAccountRoleClass(
    { admin, active, plan_tier: planTier, expires_at: expiresAt, rules },
    now,
  );
  const isActive = active && !(expiresAt != null && expiresAt > 0 && now >= expiresAt);
  const resolved = resolveAccountRules(rules, planTier, expiresAt);
  const enabledCount = countEnabledRules(resolved, planTier, expiresAt);

  let powerTag: ReactNode = null;
  if (showPowerTag && !admin && isActive) {
    if (enabledCount === RULE_DEFS.length) {
      powerTag = (
        <Tooltip content={t("accountRoles.allRulesOn", { n: RULE_DEFS.length })}>
          <span className="acct-power-tag is-full">6/6</span>
        </Tooltip>
      );
    } else if (resolved.automation && resolved.api_access) {
      powerTag = (
        <Tooltip content={t("accountRoles.autoApiRules", { n: enabledCount, total: RULE_DEFS.length })}>
          <span className="acct-power-tag">{enabledCount}/6</span>
        </Tooltip>
      );
    }
  }

  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <Tooltip content={name} whenTruncated>
        <span className={roleCls}>
          {admin && <CrownIcon className="size-[13px] shrink-0" />}
          <span className="acct-name-text">{name}</span>
        </span>
      </Tooltip>
      {powerTag}
    </span>
  );
}

export function AccountRulePills({
  rules,
  planTier,
  expiresAt,
  showOff = false,
}: {
  rules?: Partial<AccountRules> | null;
  planTier?: string | null;
  expiresAt?: number | null;
  showOff?: boolean;
}) {
  const t = useT();
  const resolved = resolveAccountRules(rules, planTier, expiresAt);
  const items = RULE_DEFS.filter((d) => showOff || resolved[d.key]);
  if (items.length === 0) {
    return <span className="text-help text-text-soft-400">{t("accountRoles.noRulesEnabled")}</span>;
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      {items.map((d) => {
        const on = resolved[d.key];
        return (
          <Tooltip
            key={d.key}
            content={`${t(d.labelKey)} (${on ? t("accountRoles.stateOn") : t("accountRoles.stateOff")}) — ${t(d.descKey)}`}
          >
            <span className={cn("acct-rule-pill", on ? `acct-tone-${d.tone}` : "is-off")}>
              <RuleKeyIcon ruleKey={d.key} className="size-[11px]" />
              <span>{t(d.shortKey)}</span>
            </span>
          </Tooltip>
        );
      })}
    </div>
  );
}

export function AccountPlanPicker({
  value,
  onChange,
}: {
  value: PlanTier;
  onChange: (tier: PlanTier) => void;
}) {
  useT();
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {PLAN_ORDER.map((pid) => {
        const m = PLAN_META[pid];
        const selected = value === pid;
        return (
          <Button
            key={pid}
            variant="neutral"
            mode="stroke"
            size="xsmall"
            className={cn(
              "acct-picker-btn",
              selected && `acct-tone-${m.tone} acct-chip-active`,
            )}
            leftIcon={<PlanTierIcon tier={pid} className="size-[13px]" />}
            onClick={() => onChange(pid)}
          >
            {planLabel(m)}
          </Button>
        );
      })}
    </div>
  );
}

export function AccountRuleToggles({
  value,
  onChange,
}: {
  value: AccountRules;
  onChange: (next: AccountRules) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {RULE_DEFS.map((d) => {
        const on = value[d.key];
        return (
          <Tooltip key={d.key} content={t(d.descKey)}>
            <Button
              variant="neutral"
              mode="stroke"
              size="xsmall"
              className={cn(
                "acct-rule-btn",
                on ? `acct-tone-${d.tone}` : "opacity-65",
              )}
              leftIcon={<RuleKeyIcon ruleKey={d.key} className="size-[13px]" />}
              rightIcon={
                <span className="text-micro font-semibold">
                  {on ? t("accountRoles.shortOn") : t("accountRoles.shortOff")}
                </span>
              }
              onClick={() => onChange({ ...value, [d.key]: !on })}
            >
              {t(d.shortKey)}
            </Button>
          </Tooltip>
        );
      })}
    </div>
  );
}

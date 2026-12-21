import { t } from "../../../shared/i18n";
import type { AccountRuleKey, AccountRules, PlanTier } from "../model/types";
import type { CreateDurationPreset } from "./license";

export type SemanticTone =
  | "teal"
  | "sky"
  | "indigo"
  | "violet"
  | "amber"
  | "orange"
  | "rose"
  | "emerald"
  | "danger"
  | "neutral";

export type PlanMeta = {
  id: PlanTier;
  labelKey: string;
  short: string;
  tone: SemanticTone;
  defaultPreset: CreateDurationPreset;
  defaultQuota: number;
  defaultDevices: number;
  defaultRules: AccountRules;
};

export const PLAN_META: Record<PlanTier, PlanMeta> = {
  trial: {
    id: "trial",
    labelKey: "accountRoles.planTrial",
    short: "Trial",
    tone: "teal",
    defaultPreset: "7d",
    defaultQuota: 10,
    defaultDevices: 1,
    defaultRules: {
      cloud_sync: true,
      proxy_socks5: true,
      automation: false,
      extensions: true,
      api_access: false,
      export_cookies: false,
    },
  },
  starter: {
    id: "starter",
    labelKey: "accountRoles.planStarter",
    short: "Starter",
    tone: "sky",
    defaultPreset: "30d",
    defaultQuota: 50,
    defaultDevices: 3,
    defaultRules: {
      cloud_sync: true,
      proxy_socks5: true,
      automation: false,
      extensions: true,
      api_access: false,
      export_cookies: true,
    },
  },
  pro: {
    id: "pro",
    labelKey: "accountRoles.planPro",
    short: "Pro",
    tone: "violet",
    defaultPreset: "30d",
    defaultQuota: 150,
    defaultDevices: 5,
    defaultRules: {
      cloud_sync: true,
      proxy_socks5: true,
      automation: true,
      extensions: true,
      api_access: true,
      export_cookies: true,
    },
  },
  business: {
    id: "business",
    labelKey: "accountRoles.planBusiness",
    short: "Business",
    tone: "amber",
    defaultPreset: "180d",
    defaultQuota: 300,
    defaultDevices: 10,
    defaultRules: {
      cloud_sync: true,
      proxy_socks5: true,
      automation: true,
      extensions: true,
      api_access: true,
      export_cookies: true,
    },
  },
  vip: {
    id: "vip",
    labelKey: "accountRoles.planVip",
    short: "VIP",
    tone: "rose",
    defaultPreset: "365d",
    defaultQuota: 0,
    defaultDevices: 0,
    defaultRules: {
      cloud_sync: true,
      proxy_socks5: true,
      automation: true,
      extensions: true,
      api_access: true,
      export_cookies: true,
    },
  },
  lifetime: {
    id: "lifetime",
    labelKey: "accountRoles.planLifetime",
    short: "Lifetime",
    tone: "emerald",
    defaultPreset: "lifetime",
    defaultQuota: 0,
    defaultDevices: 0,
    defaultRules: {
      cloud_sync: true,
      proxy_socks5: true,
      automation: true,
      extensions: true,
      api_access: true,
      export_cookies: true,
    },
  },
};

export const PLAN_ORDER: PlanTier[] = ["trial", "starter", "pro", "business", "vip", "lifetime"];

export function planLabel(meta: PlanMeta): string {
  return t(meta.labelKey);
}

export type RuleMeta = {
  key: AccountRuleKey;
  labelKey: string;
  shortKey: string;
  tone: SemanticTone;
  descKey: string;
};

export const RULE_DEFS: RuleMeta[] = [
  {
    key: "cloud_sync",
    labelKey: "accountRoles.ruleCloudSyncLabel",
    shortKey: "accountRoles.ruleCloudSyncShort",
    tone: "sky",
    descKey: "accountRoles.ruleCloudSyncDesc",
  },
  {
    key: "proxy_socks5",
    labelKey: "accountRoles.ruleProxySocks5Label",
    shortKey: "accountRoles.ruleProxySocks5Short",
    tone: "emerald",
    descKey: "accountRoles.ruleProxySocks5Desc",
  },
  {
    key: "automation",
    labelKey: "accountRoles.ruleAutomationLabel",
    shortKey: "accountRoles.ruleAutomationShort",
    tone: "violet",
    descKey: "accountRoles.ruleAutomationDesc",
  },
  {
    key: "extensions",
    labelKey: "accountRoles.ruleExtensionsLabel",
    shortKey: "accountRoles.ruleExtensionsShort",
    tone: "indigo",
    descKey: "accountRoles.ruleExtensionsDesc",
  },
  {
    key: "api_access",
    labelKey: "accountRoles.ruleApiAccessLabel",
    shortKey: "accountRoles.ruleApiAccessShort",
    tone: "amber",
    descKey: "accountRoles.ruleApiAccessDesc",
  },
  {
    key: "export_cookies",
    labelKey: "accountRoles.ruleExportCookiesLabel",
    shortKey: "accountRoles.ruleExportCookiesShort",
    tone: "rose",
    descKey: "accountRoles.ruleExportCookiesDesc",
  },
];

export function isPlanTier(raw?: string | null): raw is PlanTier {
  return typeof raw === "string" && raw in PLAN_META;
}

export function getPlanMeta(tier?: string | null, expiresAt?: number | null): PlanMeta {
  const norm = typeof tier === "string" ? tier.trim().toLowerCase() : "";
  if (isPlanTier(norm)) return PLAN_META[norm];
  if (expiresAt == null || expiresAt <= 0) return PLAN_META.lifetime;
  return PLAN_META.starter;
}

export function resolveAccountRules(
  rules?: Partial<AccountRules> | null,
  tier?: string | null,
  expiresAt?: number | null,
): AccountRules {
  const base = getPlanMeta(tier, expiresAt).defaultRules;
  if (!rules) return { ...base };
  return {
    cloud_sync: typeof rules.cloud_sync === "boolean" ? rules.cloud_sync : base.cloud_sync,
    proxy_socks5: typeof rules.proxy_socks5 === "boolean" ? rules.proxy_socks5 : base.proxy_socks5,
    automation: typeof rules.automation === "boolean" ? rules.automation : base.automation,
    extensions: typeof rules.extensions === "boolean" ? rules.extensions : base.extensions,
    api_access: typeof rules.api_access === "boolean" ? rules.api_access : base.api_access,
    export_cookies: typeof rules.export_cookies === "boolean" ? rules.export_cookies : base.export_cookies,
  };
}

export function countEnabledRules(
  rules?: Partial<AccountRules> | null,
  tier?: string | null,
  expiresAt?: number | null,
): number {
  const resolved = resolveAccountRules(rules, tier, expiresAt);
  return RULE_DEFS.reduce((acc, d) => acc + (resolved[d.key] ? 1 : 0), 0);
}

export type DurationTierKey =
  | "disabled"
  | "expired"
  | "today"
  | "soon"
  | "month"
  | "quarter"
  | "long"
  | "lifetime";

export type DurationTierInfo = {
  key: DurationTierKey;
  label: string;
  tone: SemanticTone;
  daysLeft: number | null;
};

export function getDurationTier(
  params: { active?: boolean; expires_at?: number | null },
  nowSecs = Math.floor(Date.now() / 1000),
): DurationTierInfo {
  if (params.active === false) {
    return { key: "disabled", label: t("accountRoles.durDisabled"), tone: "neutral", daysLeft: null };
  }
  const exp = params.expires_at;
  if (exp == null || exp <= 0) {
    return { key: "lifetime", label: t("accountRoles.durLifetime"), tone: "emerald", daysLeft: null };
  }
  const rem = exp - nowSecs;
  if (rem <= 0) {
    return { key: "expired", label: t("accountRoles.durExpired"), tone: "danger", daysLeft: 0 };
  }
  if (rem < 86_400) {
    const hrs = Math.max(1, Math.ceil(rem / 3600));
    return { key: "today", label: t("accountRoles.durHoursLeft", { n: hrs }), tone: "orange", daysLeft: 1 };
  }
  const days = Math.ceil(rem / 86_400);
  if (days <= 7) {
    return { key: "soon", label: t("accountRoles.durSoonDays", { n: days }), tone: "amber", daysLeft: days };
  }
  if (days <= 30) {
    return { key: "month", label: t("accountRoles.durDaysLeft", { n: days }), tone: "sky", daysLeft: days };
  }
  if (days <= 90) {
    return { key: "quarter", label: t("accountRoles.durDaysLeft", { n: days }), tone: "emerald", daysLeft: days };
  }
  return { key: "long", label: t("accountRoles.durLongDays", { n: days }), tone: "indigo", daysLeft: days };
}

export function getAccountRoleClass(
  params: {
    admin?: boolean;
    active?: boolean;
    plan_tier?: string | null;
    expires_at?: number | null;
    rules?: Partial<AccountRules> | null;
  },
  nowSecs = Math.floor(Date.now() / 1000),
): string {
  if (params.admin) return "acct-name acct-name-admin";
  if (params.active === false) return "acct-name acct-name-disabled";
  if (params.expires_at != null && params.expires_at > 0 && nowSecs >= params.expires_at) {
    return "acct-name acct-name-inactive";
  }
  const plan = getPlanMeta(params.plan_tier, params.expires_at);
  const cnt = countEnabledRules(params.rules, params.plan_tier, params.expires_at);
  const restricted = cnt <= 2 ? " acct-name-restricted" : "";
  return `acct-name acct-name-${plan.id}${restricted}`;
}

export function getSidebarAccountNavClass(params: {
  admin?: boolean;
  plan_tier?: string | null;
  expires_at?: number | null;
}): string {
  if (params.admin) return "acct-nav-admin";
  const plan = getPlanMeta(params.plan_tier, params.expires_at);
  return `acct-nav-${plan.id}`;
}

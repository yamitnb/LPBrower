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
  label: string;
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
    label: "Dùng thử",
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
    label: "Cơ bản",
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
    label: "Chuyên nghiệp",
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
    label: "Doanh nghiệp",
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
    label: "VIP",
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
    label: "Trọn đời",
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

export type RuleMeta = {
  key: AccountRuleKey;
  label: string;
  short: string;
  tone: SemanticTone;
  desc: string;
};

export const RULE_DEFS: RuleMeta[] = [
  {
    key: "cloud_sync",
    label: "Đồng bộ đám mây",
    short: "Đồng bộ",
    tone: "sky",
    desc: "Đồng bộ hồ sơ và phiên làm việc đa máy tính",
  },
  {
    key: "proxy_socks5",
    label: "Proxy SOCKS5/UDP",
    short: "Proxy",
    tone: "emerald",
    desc: "Định tuyến SOCKS5, UDP Relay và chống rò rỉ WebRTC",
  },
  {
    key: "automation",
    label: "Tự động hóa",
    short: "Tự động",
    tone: "violet",
    desc: "Chạy kịch bản tự động hóa trình duyệt",
  },
  {
    key: "extensions",
    label: "Tiện ích mở rộng",
    short: "Tiện ích",
    tone: "indigo",
    desc: "Cài đặt và đồng bộ kho tiện ích mở rộng",
  },
  {
    key: "api_access",
    label: "Local API / CDP",
    short: "API/CDP",
    tone: "amber",
    desc: "Kết nối tự động hóa qua Local API và CDP",
  },
  {
    key: "export_cookies",
    label: "Xuất / Nhập Cookie",
    short: "Cookie",
    tone: "rose",
    desc: "Cho phép xuất và nhập tệp Cookie hồ sơ",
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
    return { key: "disabled", label: "Đã khóa", tone: "neutral", daysLeft: null };
  }
  const exp = params.expires_at;
  if (exp == null || exp <= 0) {
    return { key: "lifetime", label: "Vĩnh viễn", tone: "emerald", daysLeft: null };
  }
  const rem = exp - nowSecs;
  if (rem <= 0) {
    return { key: "expired", label: "Đã hết hạn", tone: "danger", daysLeft: 0 };
  }
  if (rem < 86_400) {
    const hrs = Math.max(1, Math.ceil(rem / 3600));
    return { key: "today", label: `Còn ${hrs} giờ`, tone: "orange", daysLeft: 1 };
  }
  const days = Math.ceil(rem / 86_400);
  if (days <= 7) {
    return { key: "soon", label: `Sắp hết hạn (${days} ngày)`, tone: "amber", daysLeft: days };
  }
  if (days <= 30) {
    return { key: "month", label: `Còn ${days} ngày`, tone: "sky", daysLeft: days };
  }
  if (days <= 90) {
    return { key: "quarter", label: `Còn ${days} ngày`, tone: "emerald", daysLeft: days };
  }
  return { key: "long", label: `Dài hạn (${days} ngày)`, tone: "indigo", daysLeft: days };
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

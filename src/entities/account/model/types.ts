export const DEFAULT_CLOUD_SERVER = "https://browser.phamlam.io.vn";

export type PlanTier = "trial" | "starter" | "pro" | "business" | "vip" | "lifetime";

export type AccountRuleKey =
  | "cloud_sync"
  | "proxy_socks5"
  | "automation"
  | "extensions"
  | "api_access"
  | "export_cookies";

export type AccountRules = Record<AccountRuleKey, boolean>;

export type AccountSession = {
  server: string;
  team_id: string;
  team_name: string;
  user_id: string;
  username: string;
  email?: string | null;
  display_name: string;
  admin: boolean;
  plan_tier?: string | null;
  rules?: Partial<AccountRules> | null;
  phone?: string;
  company?: string;
  expires_at?: number | null;
  started_at?: number | null;
  max_profiles?: number;
  max_devices?: number;
  workspace_key: string;
};

export type AccountState = {
  session: AccountSession | null;
  last_server: string;
  last_username: string;
  session_lost_reason?: string | null;
  has_legacy_local_data: boolean;
};

export type ManagedUser = {
  id: string;
  name: string;
  username?: string | null;
  email?: string | null;
  phone?: string;
  company?: string;
  plan_tier?: string | null;
  rules?: Partial<AccountRules> | null;
  active: boolean;
  expires_at?: number | null;
  started_at?: number | null;
  max_profiles?: number;
  max_devices?: number;
  note?: string;
  created_at: number;
  last_seen_at?: number | null;
  has_password: boolean;
  profile_count?: number;
  device_count?: number;
};

export type AdminSelfAccount = {
  username: string;
  email?: string | null;
  has_password: boolean;
};

export type CreateManagedUserInput = {
  name: string;
  username?: string;
  email?: string;
  phone?: string;
  company?: string;
  planTier?: PlanTier;
  rules?: AccountRules;
  password: string;
  expiresAt?: number | null;
  maxProfiles?: number;
  maxDevices?: number;
  note?: string;
};

export type UpdateManagedUserPatch = {
  name?: string;
  username?: string;
  email?: string;
  phone?: string;
  company?: string;
  planTier?: PlanTier;
  rules?: AccountRules;
  password?: string;
  expiresAt?: number | null;
  clearExpiry?: boolean;
  maxProfiles?: number;
  maxDevices?: number;
  note?: string;
  revokeSessions?: boolean;
};

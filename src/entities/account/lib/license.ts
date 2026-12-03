import type { ManagedUser } from "../model/types.ts";

export const ACCOUNT_USERNAME_RE = /^[a-zA-Z0-9._@-]{2,64}$/;
export const ACCOUNT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const KEY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Generates a software-license-formatted access key (`LPB-XXXX-XXXX-XXXX`)
 * using unambiguous uppercase characters and digits.
 */
export function generateSoftwareKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let raw = "";
  for (let i = 0; i < 12; i += 1) {
    raw += KEY_CHARS[bytes[i] % KEY_CHARS.length];
  }
  return `LPB-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function suggestAccountUsername(raw: string): string {
  const base = raw.includes("@") ? raw.split("@")[0] : raw;
  return base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .replace(/\.{2,}/g, ".")
    .slice(0, 32);
}

export function isValidAccountEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length <= 120 && ACCOUNT_EMAIL_RE.test(trimmed);
}

export function isValidAccountUsername(raw: string): boolean {
  return ACCOUNT_USERNAME_RE.test(raw.trim());
}

export function isUserExpired(
  user: Pick<ManagedUser, "expires_at">,
  nowSecs = Math.floor(Date.now() / 1000),
): boolean {
  const exp = user.expires_at;
  return typeof exp === "number" && exp > 0 && nowSecs >= exp;
}

export function daysUntilExpiry(
  expiresAt: number | null | undefined,
  nowSecs = Math.floor(Date.now() / 1000),
): number | null {
  if (typeof expiresAt !== "number" || expiresAt <= 0) return null;
  const diff = expiresAt - nowSecs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 86400);
}

export type CreateDurationPreset = "lifetime" | "7d" | "30d" | "90d" | "180d" | "365d" | "custom";
export type RenewDurationPreset = "keep" | "lifetime" | "+7d" | "+30d" | "+90d" | "+180d" | "+365d" | "custom";

const PRESET_DAYS: Record<string, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "365d": 365,
  "+7d": 7,
  "+30d": 30,
  "+90d": 90,
  "+180d": 180,
  "+365d": 365,
};

export function computeCreateExpiry(
  preset: CreateDurationPreset,
  customDays: number,
  nowSecs = Math.floor(Date.now() / 1000),
): number | null {
  if (preset === "lifetime") return null;
  const days = preset === "custom" ? Math.max(1, Math.floor(customDays || 1)) : (PRESET_DAYS[preset] ?? 30);
  return nowSecs + days * 86400;
}

export function computeRenewExpiry(
  preset: RenewDurationPreset,
  customDays: number,
  currentExpiresAt: number | null | undefined,
  nowSecs = Math.floor(Date.now() / 1000),
): { expiresAt?: number; clearExpiry?: boolean } {
  if (preset === "keep") return {};
  if (preset === "lifetime") return { clearExpiry: true };
  const days = preset === "custom" ? Math.max(1, Math.floor(customDays || 1)) : (PRESET_DAYS[preset] ?? 30);
  const anchor = typeof currentExpiresAt === "number" && currentExpiresAt > nowSecs ? currentExpiresAt : nowSecs;
  return { expiresAt: anchor + days * 86400 };
}

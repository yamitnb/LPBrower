import { t } from "../../../shared/i18n";
import { explainError, rawError } from "../../../shared/lib/errors";

export function accountError(e: unknown): string {
  const raw = rawError(e)?.trim() ?? "";
  if (raw === "auth_invalid_credentials" || /\binvalid username or password\b/i.test(raw)) {
    return t("account.errInvalidCredentials");
  }
  if (raw === "auth_account_disabled" || /\bswitched off\b|\baccount has been disabled\b/i.test(raw)) {
    return t("account.errAccountDisabled");
  }
  if (raw === "auth_account_expired" || /\baccount license has expired\b|\baccount_expired\b/i.test(raw)) {
    return t("account.errAccountExpired");
  }
  if (raw === "auth_rate_limited" || /\btoo many\b.*\blogin attempts\b/i.test(raw)) {
    return t("account.errRateLimited");
  }
  if (raw.startsWith("auth_server_unreachable:")) {
    const host = raw.slice("auth_server_unreachable:".length);
    return t("account.errServerUnreachable", { server: host });
  }
  if (raw.startsWith("auth_not_lpbrowser_server:")) {
    const host = raw.slice("auth_not_lpbrowser_server:".length);
    return t("account.errNotLpServer", { server: host });
  }
  if (/\bnot a server address\b|\bserver address is required\b/i.test(raw)) {
    return t("account.errBadServer");
  }
  if (/\ba password must be at least 6 characters\b/i.test(raw)) {
    return t("account.errPasswordShort");
  }
  if (/\bthat username is already taken\b/i.test(raw)) {
    return t("account.errUsernameTaken");
  }
  if (/\bthat email is already used\b|\bemail_taken\b/i.test(raw)) {
    return t("account.errEmailTaken");
  }
  if (/\binvalid email address\b/i.test(raw)) {
    return t("account.errBadEmail");
  }
  if (/\bprofile limit reached\b|\bprofile_limit_reached\b/i.test(raw)) {
    return t("account.errProfileLimit");
  }
  return explainError(e) ?? t("account.errUnknown");
}

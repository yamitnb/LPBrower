import { invoke } from "@tauri-apps/api/core";
import type {
  AccountState,
  AdminSelfAccount,
  CreateManagedUserInput,
  ManagedUser,
  UpdateManagedUserPatch,
} from "./types";

export const accountGetState = (): Promise<AccountState> =>
  invoke<AccountState>("account_state");

export const accountLogin = (server: string, username: string, password: string): Promise<AccountState> =>
  invoke<AccountState>("account_login", { server, username, password });

export const accountLogout = (): Promise<AccountState> =>
  invoke<AccountState>("account_logout");

export const accountChangePassword = (currentPassword: string, newPassword: string): Promise<void> =>
  invoke<void>("account_change_password", { currentPassword, newPassword });

export const accountSyncViews = (views: unknown): Promise<void> =>
  invoke<void>("account_sync_views", { views });

export const accountGetViews = (): Promise<unknown> =>
  invoke<unknown>("account_get_views");

export const accountImportLegacy = (): Promise<number> =>
  invoke<number>("account_import_legacy");

export const accountAdminListUsers = (): Promise<ManagedUser[]> =>
  invoke<ManagedUser[]>("account_admin_users_list");

export const accountAdminCreateUser = (
  input: CreateManagedUserInput,
): Promise<ManagedUser> =>
  invoke<ManagedUser>("account_admin_user_create", {
    name: input.name,
    username: input.username ?? null,
    email: input.email ?? null,
    password: input.password,
    expiresAt: input.expiresAt ?? null,
    maxProfiles: input.maxProfiles ?? null,
    note: input.note ?? null,
    planTier: input.planTier ?? null,
    rules: input.rules ?? null,
    phone: input.phone ?? null,
    company: input.company ?? null,
    maxDevices: input.maxDevices ?? null,
  });

export const accountAdminUpdateUser = (
  userId: string,
  patch: UpdateManagedUserPatch,
): Promise<ManagedUser> =>
  invoke<ManagedUser>("account_admin_user_update", {
    userId,
    name: patch.name ?? null,
    username: patch.username ?? null,
    email: patch.email !== undefined ? patch.email : null,
    password: patch.password ?? null,
    expiresAt: patch.expiresAt ?? null,
    clearExpiry: patch.clearExpiry ?? false,
    maxProfiles: patch.maxProfiles !== undefined ? patch.maxProfiles : null,
    note: patch.note !== undefined ? patch.note : null,
    revokeSessions: patch.revokeSessions ?? false,
    planTier: patch.planTier ?? null,
    rules: patch.rules ?? null,
    phone: patch.phone !== undefined ? patch.phone : null,
    company: patch.company !== undefined ? patch.company : null,
    maxDevices: patch.maxDevices !== undefined ? patch.maxDevices : null,
  });

export const accountAdminSetUserActive = (
  userId: string,
  active: boolean,
): Promise<ManagedUser> =>
  invoke<ManagedUser>("account_admin_user_set_active", { userId, active });

export const accountAdminDeleteUser = (userId: string): Promise<void> =>
  invoke<void>("account_admin_user_delete", { userId });

export const accountAdminGetSelf = (): Promise<AdminSelfAccount> =>
  invoke<AdminSelfAccount>("account_admin_self_get");

export const accountAdminUpdateSelf = (patch: {
  username?: string;
  email?: string;
  newPassword?: string;
}): Promise<AdminSelfAccount> =>
  invoke<AdminSelfAccount>("account_admin_self_update", {
    username: patch.username ?? null,
    email: patch.email !== undefined ? patch.email : null,
    newPassword: patch.newPassword ?? null,
  });

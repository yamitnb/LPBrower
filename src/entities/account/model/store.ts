import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import {
  accountChangePassword,
  accountGetState,
  accountImportLegacy,
  accountLogin,
  accountLogout,
} from "./api";
import type { AccountState } from "./types";

type Status = "idle" | "loading" | "ready" | "error";

export const useAccount = create<{
  status: Status;
  state: AccountState | null;
  error: string | null;
  load: () => Promise<AccountState>;
  login: (server: string, username: string, password: string) => Promise<AccountState>;
  logout: () => Promise<AccountState>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  importLegacy: () => Promise<number>;
}>((set, get) => ({
  status: "idle",
  state: null,
  error: null,
  load: async () => {
    if (get().status === "idle") set({ status: "loading", error: null });
    try {
      const state = await accountGetState();
      set({ state, status: "ready", error: null });
      return state;
    } catch (e) {
      set({ status: "error", error: String(e) });
      throw e;
    }
  },
  login: async (server, username, password) => {
    const state = await accountLogin(server, username, password);
    set({ state, status: "ready", error: null });
    return state;
  },
  logout: async () => {
    const state = await accountLogout();
    set({ state, status: "ready", error: null });
    return state;
  },
  changePassword: async (currentPassword, newPassword) => {
    await accountChangePassword(currentPassword, newPassword);
  },
  importLegacy: async () => {
    const count = await accountImportLegacy();
    const state = await accountGetState();
    set({ state, status: "ready" });
    return count;
  },
}));

let wired = false;

export function wireAccountEvents(): () => void {
  if (wired || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
    return () => {};
  }
  wired = true;
  let unlisten: (() => void) | undefined;
  void listen<AccountState>("account-changed", (e) => {
    if (e.payload) {
      useAccount.setState({ state: e.payload, status: "ready", error: null });
    }
  }).then((fn) => {
    unlisten = fn;
  });
  return () => {
    wired = false;
    unlisten?.();
  };
}

import { useLayoutEffect } from "react";
import { useTheme, type Theme } from "@proxyshard/shardx-ui-kit";
import { settingsGet, settingsSave } from "../../entities/settings";

export const THEME_STORAGE_KEY = "shardx-ui-kit-theme";

// The kit keeps the theme in a React context. Commands run outside React, so
// the shell hands the current theme and its setters over here once.
let current: { theme: Theme; setTheme: (t: Theme) => void; setPreviewTheme: (t: Theme | null) => void } | null = null;

/** Mount once inside the kit's ThemeProvider (the app shell). */
export function useThemeBridge(): void {
  const { theme, setTheme, setPreviewTheme } = useTheme();
  useLayoutEffect(() => {
    current = { theme, setTheme, setPreviewTheme };
  }, [theme, setTheme, setPreviewTheme]);
}

/** Read the persisted theme from localStorage, or null if not yet saved. */
export function readStoredTheme(): Theme | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch { /* storage blocked */ }
  return null;
}

/** The chosen (stored) theme; a preview is not it. */
export function currentTheme(): Theme | null {
  return current?.theme ?? readStoredTheme();
}

export function setThemeFromCommand(theme: Theme): void {
  try { window.localStorage.setItem(THEME_STORAGE_KEY, theme); } catch { /* blocked */ }
  current?.setTheme(theme);
}

/** Persist the chosen theme into backend settings.json so restarts and multi-device sync keep it. */
export function persistThemeToSettings(theme: Theme): void {
  void settingsGet()
    .then((s) => {
      if (s.theme !== theme) return settingsSave({ ...s, theme });
      return undefined;
    })
    .catch(() => {});
}

/** Apply a theme immediately in UI + localStorage and persist it to backend settings.json. */
export function applyAndPersistTheme(theme: Theme): void {
  setThemeFromCommand(theme);
  persistThemeToSettings(theme);
}

/** Shows `theme` without storing it; null shows the chosen theme again (Settings, until Save). */
export function previewThemeFromSettings(theme: Theme | null): void {
  current?.setPreviewTheme(theme);
}

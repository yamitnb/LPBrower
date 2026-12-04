import { useEffect } from "react";
import { checkEngineUpdate } from "../../../widgets/FirstRunGate/engineUpdate";
import { checkLauncherUpdate, promptStartupLauncherUpdate } from "../model/launcherUpdate";

/** Run the first background check shortly after initial paint settles. */
const FIRST_CHECK_MS = 2_000;
/** Re-check every 30 minutes while the launcher stays open to catch new GitHub patches quickly. */
const RECHECK_MS = 30 * 60 * 1000;

/** Mount once in the Shell: checks for both App Launcher patches on GitHub and
 *  Chromium engine updates; automatically prompts when a new launcher patch arrives. */
export function useUpdateChecks(): void {
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      if (gone) return;
      const [, launcherRes] = await Promise.allSettled([
        checkEngineUpdate({ silent: true }),
        checkLauncherUpdate({ silent: true }),
      ]);
      if (!gone && launcherRes.status === "fulfilled" && launcherRes.value) {
        void promptStartupLauncherUpdate(launcherRes.value);
      }
      if (!gone) timer = setTimeout(() => void run(), RECHECK_MS);
    };

    timer = setTimeout(() => void run(), FIRST_CHECK_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);
}

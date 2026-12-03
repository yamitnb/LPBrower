import { useAccount } from "../../account";
import { useSpace } from "./store";
import type { Space } from "./types";

const accountTag = (ws: string | undefined) => (ws ? `#${ws}` : "");
const suffix = (space: Space | undefined) => (space?.kind === "team" ? `@${space.team_id}` : "");

/** A key of this window's storage for the active account and space: unit tests
 *  with no account keep the plain key; each signed-in account gets its own slot. */
export function spaceKey(base: string): string {
  const ws = useAccount.getState().state?.session?.workspace_key;
  return base + accountTag(ws) + suffix(useSpace.getState().state?.space);
}

/** Runs `fn` each time the launcher moves to another space or account. */
export function onSpaceChange(fn: () => void): () => void {
  const offSpace = useSpace.subscribe((s, prev) => {
    if (suffix(s.state?.space) !== suffix(prev.state?.space)) fn();
  });
  const offAccount = useAccount.subscribe((s, prev) => {
    if (s.state?.session?.workspace_key !== prev.state?.session?.workspace_key) fn();
  });
  return () => {
    offSpace();
    offAccount();
  };
}

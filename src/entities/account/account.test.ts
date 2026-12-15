import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULT_CLOUD_SERVER } from "./model/types.ts";
import {
  computeCreateExpiry,
  computeRenewExpiry,
  daysUntilExpiry,
  generateSoftwareKey,
  isUserExpired,
  isValidAccountEmail,
  isValidAccountUsername,
  suggestAccountUsername,
} from "./lib/license.ts";
import { USERNAME_RE, generateRandomPassword, suggestUsername } from "../../features/team-admin/lib/password.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const readRepo = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("account authentication, fixed cloud server & software key management", () => {
  it("connects exclusively to the default Cloudflare sync server with no server switcher in AccountGate", () => {
    assert.equal(DEFAULT_CLOUD_SERVER, "https://browser.phamlam.io.vn");
    const rustAccount = readRepo("src-tauri/src/account.rs");
    assert.ok(
      rustAccount.includes(`pub const DEFAULT_SERVER_URL: &str = "${DEFAULT_CLOUD_SERVER}";`),
      "account.rs DEFAULT_SERVER_URL must match DEFAULT_CLOUD_SERVER",
    );
    const gate = readRepo("src/widgets/AccountGate/AccountGate.tsx");
    assert.ok(!gate.includes("showServer"), "AccountGate must not expose a custom server picker");
    assert.ok(gate.includes("login(DEFAULT_CLOUD_SERVER,"), "AccountGate must sign in against DEFAULT_CLOUD_SERVER");

    const rustTeam = readRepo("src-tauri/src/team.rs");
    const bindFn = rustTeam.slice(
      rustTeam.indexOf("pub fn bind_account_session("),
      rustTeam.indexOf("pub fn update_session_token("),
    );
    assert.ok(!bindFn.includes("s.teams.push"), "bind_account_session must not pollute s.teams");
  });

  it("keeps Rust account error codes aligned with frontend error mapper", () => {
    const rust = readRepo("src-tauri/src/account.rs");
    const ts = readRepo("src/entities/account/lib/errors.ts");
    for (const name of [
      "ERR_INVALID_CREDENTIALS",
      "ERR_ACCOUNT_DISABLED",
      "ERR_ACCOUNT_EXPIRED",
      "ERR_RATE_LIMITED",
      "ERR_SERVER_UNREACHABLE",
      "ERR_NOT_LPBROWSER_SERVER",
    ]) {
      const m = new RegExp(`pub const ${name}: &str = "([^"]+)";`).exec(rust);
      assert.ok(m, `${name} missing in account.rs`);
      assert.ok(ts.includes(m[1]), `${m[1]} missing in account/lib/errors.ts`);
    }
  });

  it("registers all account and user-credential commands in doors.rs and dev mock", () => {
    const doors = readRepo("src-tauri/src/space/doors.rs");
    const handlers = readRepo("src/dev/mock/handlers.ts") + "\n" + readRepo("src/dev/mock/teamServer.ts");
    for (const cmd of [
      "account_state",
      "account_login",
      "account_logout",
      "account_change_password",
      "account_sync_views",
      "account_get_views",
      "account_import_legacy",
      "account_admin_users_list",
      "account_admin_user_create",
      "account_admin_user_update",
      "account_admin_user_set_active",
      "account_admin_user_delete",
      "account_admin_self_get",
      "account_admin_self_update",
      "team_admin_member_credentials",
      "team_admin_account_get",
      "team_admin_account_update",
    ]) {
      assert.ok(doors.includes(`"${cmd}"`), `${cmd} missing in doors.rs`);
      assert.ok(handlers.includes(`${cmd}:`), `${cmd} missing in mock handlers`);
    }
  });

  it("validates usernames, emails, software access keys, and license renewals", () => {
    assert.equal(suggestUsername("Nguyễn Văn A"), "nguyen.van.a");
    assert.equal(suggestAccountUsername("Đặng Thị Bình 01"), "dang.thi.binh.01");
    assert.equal(suggestAccountUsername("khachhang.vip@gmail.com"), "khachhang.vip");
    assert.ok(USERNAME_RE.test("nguyen.van.a"));
    assert.ok(isValidAccountUsername("user@domain.com"));
    assert.ok(isValidAccountEmail("user@domain.com"));
    assert.ok(!isValidAccountEmail("not-an-email"));

    const key = generateSoftwareKey();
    assert.match(key, /^LPB-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const pwd = generateRandomPassword(12);
    assert.equal(pwd.length, 12);

    const now = 1_700_000_000;
    assert.equal(computeCreateExpiry("lifetime", 30, now), null);
    assert.equal(computeCreateExpiry("30d", 30, now), now + 30 * 86400);
    assert.equal(isUserExpired({ expires_at: now - 1 }, now), true);
    assert.equal(isUserExpired({ expires_at: now + 3600 }, now), false);
    assert.equal(daysUntilExpiry(now + 2 * 86400, now), 2);

    // Extending an active license adds onto current expires_at; extending an expired one starts from now
    const activeExp = now + 10 * 86400;
    assert.deepEqual(computeRenewExpiry("+30d", 30, activeExp, now), {
      expiresAt: activeExp + 30 * 86400,
    });
    assert.deepEqual(computeRenewExpiry("+30d", 30, now - 500, now), {
      expiresAt: now + 30 * 86400,
    });
    assert.deepEqual(computeRenewExpiry("lifetime", 30, activeExp, now), {
      clearExpiry: true,
    });
  });
});

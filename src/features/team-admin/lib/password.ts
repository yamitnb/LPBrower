const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export const USERNAME_RE = /^[a-zA-Z0-9._@-]{2,64}$/;

/** Generate a readable random password with Web Crypto. */
export function generateRandomPassword(length = 12): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) {
    out += ALPHABET[b % ALPHABET.length];
  }
  return out;
}

/** Suggest a clean login username from a member's display name. */
export function suggestUsername(name: string): string {
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._@-]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
  return ascii.slice(0, 32);
}

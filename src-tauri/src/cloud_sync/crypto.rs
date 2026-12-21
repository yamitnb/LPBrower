//! AES-256-GCM + Gzip authenticated encryption envelope (`LPBC1`) for external
//! cloud sync providers (Google Drive, S3/R2, WebDAV, Local Cloud Folder).
//!
//! Ensures third-party cloud providers never inspect raw `.zip` archives,
//! Chromium `Cookies` SQLite databases, or plaintext profile/proxy JSON,
//! and supports an optional user-defined zero-knowledge sync passphrase.

use std::io::{Read, Write};
use std::num::NonZeroU32;

use anyhow::{bail, Context, Result};
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use ring::pbkdf2;
use ring::rand::{SecureRandom, SystemRandom};

const MAGIC_V1: &[u8; 5] = b"LPBC1";
const MAGIC_V2: &[u8; 5] = b"LPBC2";
const FLAG_DEFAULT_KEY: u8 = 0x01;
const FLAG_CUSTOM_PASSPHRASE: u8 = 0x02;
const FLAG_GZIPPED: u8 = 0x10;

const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const HEADER_LEN: usize = 5 + 1 + SALT_LEN + NONCE_LEN; // 34 bytes
const PBKDF2_ITERS_V1: u32 = 210_000;
const PBKDF2_DEFAULT_ITERS_V1: u32 = 10_000;
/// OWASP 2023+ recommendation for PBKDF2-HMAC-SHA256.
const PBKDF2_ITERS_V2: u32 = 600_000;
const PBKDF2_DEFAULT_ITERS_V2: u32 = 100_000;
/// Hard cap on decompressed object size (256 MiB) to prevent gzip-bomb OOM DoS.
const MAX_DECOMPRESSED_BYTES: usize = 256 * 1024 * 1024;

/// Stable error prefix recognized by the UI when the user's sync passphrase does not match.
pub const ERR_BAD_PASSPHRASE: &str = "cloud_sync_bad_passphrase";

fn derive_key(secret: &str, salt: &[u8; SALT_LEN], iterations: u32) -> Result<LessSafeKey> {
    let mut key_bytes = [0u8; 32];
    let iters = NonZeroU32::new(iterations.max(1)).expect("non-zero pbkdf2 iterations");
    pbkdf2::derive(
        pbkdf2::PBKDF2_HMAC_SHA256,
        iters,
        salt,
        secret.as_bytes(),
        &mut key_bytes,
    );
    let unbound = UnboundKey::new(&AES_256_GCM, &key_bytes)
        .map_err(|_| anyhow::anyhow!("failed to initialize AES-256-GCM key"))?;
    Ok(LessSafeKey::new(unbound))
}

fn default_workspace_secret(account_scope: &str) -> String {
    format!("lpbrowser-cloud-vault-v1::{account_scope}")
}

/// Encrypt `plaintext` into an `LPBC2` AES-256-GCM authenticated envelope
/// (authenticating the full 34-byte header: magic, flags, salt, and nonce).
/// When `compress` is true, `plaintext` is gzip-compressed prior to encryption.
pub fn seal_bytes(
    plaintext: &[u8],
    account_scope: &str,
    passphrase: Option<&str>,
    compress: bool,
) -> Result<Vec<u8>> {
    let rng = SystemRandom::new();
    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rng.fill(&mut salt)
        .map_err(|_| anyhow::anyhow!("RNG failure generating salt"))?;
    rng.fill(&mut nonce_bytes)
        .map_err(|_| anyhow::anyhow!("RNG failure generating nonce"))?;

    let clean_pass = passphrase.map(str::trim).filter(|s| !s.is_empty());
    let (mut flags, key) = match clean_pass {
        Some(pass) => (
            FLAG_CUSTOM_PASSPHRASE,
            derive_key(pass, &salt, PBKDF2_ITERS_V2)?,
        ),
        None => (
            FLAG_DEFAULT_KEY,
            derive_key(&default_workspace_secret(account_scope), &salt, PBKDF2_DEFAULT_ITERS_V2)?,
        ),
    };

    let payload = if compress {
        flags |= FLAG_GZIPPED;
        let mut enc = GzEncoder::new(Vec::new(), Compression::fast());
        enc.write_all(plaintext).context("gzip compress cloud payload")?;
        enc.finish().context("finalize gzip cloud payload")?
    } else {
        plaintext.to_vec()
    };

    let mut out = Vec::with_capacity(HEADER_LEN + payload.len() + AES_256_GCM.tag_len());
    out.extend_from_slice(MAGIC_V2);
    out.push(flags);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce_bytes);

    // Authenticate the entire 34-byte envelope header (magic || flags || salt || nonce).
    let aad_header = out[..HEADER_LEN].to_vec();
    let body_start = out.len();
    out.extend_from_slice(&payload);

    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let tag = key
        .seal_in_place_separate_tag(nonce, Aad::from(&aad_header), &mut out[body_start..])
        .map_err(|_| anyhow::anyhow!("AES-256-GCM encryption failed"))?;
    out.extend_from_slice(tag.as_ref());
    Ok(out)
}

/// Decrypt and authenticate an `LPBC2` (or legacy `LPBC1`) AES-256-GCM envelope.
pub fn open_bytes(
    envelope: &[u8],
    account_scope: &str,
    passphrase: Option<&str>,
) -> Result<Vec<u8>> {
    if envelope.len() < HEADER_LEN + AES_256_GCM.tag_len() {
        bail!("cloud_sync_bad_format: Invalid LPBrowser encrypted cloud envelope");
    }
    let is_v2 = match &envelope[..5] {
        m if m == MAGIC_V2 => true,
        m if m == MAGIC_V1 => false,
        _ => bail!("cloud_sync_bad_format: Invalid LPBrowser encrypted cloud envelope"),
    };
    let flags = envelope[5];
    let mut salt = [0u8; SALT_LEN];
    salt.copy_from_slice(&envelope[6..6 + SALT_LEN]);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    nonce_bytes.copy_from_slice(&envelope[6 + SALT_LEN..HEADER_LEN]);

    let key_mode = flags & 0x0F;
    let key = if key_mode == FLAG_CUSTOM_PASSPHRASE {
        let Some(pass) = passphrase.map(str::trim).filter(|s| !s.is_empty()) else {
            bail!(
                "{ERR_BAD_PASSPHRASE}: Cloud vault is protected with a custom sync passphrase."
            );
        };
        let iters = if is_v2 { PBKDF2_ITERS_V2 } else { PBKDF2_ITERS_V1 };
        derive_key(pass, &salt, iters)?
    } else if key_mode == FLAG_DEFAULT_KEY {
        let iters = if is_v2 { PBKDF2_DEFAULT_ITERS_V2 } else { PBKDF2_DEFAULT_ITERS_V1 };
        derive_key(&default_workspace_secret(account_scope), &salt, iters)?
    } else {
        bail!("cloud_sync_bad_format: Unsupported cloud encryption key mode ({key_mode})");
    };

    let aad_len = if is_v2 { HEADER_LEN } else { 6 };
    let mut buf = envelope[HEADER_LEN..].to_vec();
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let plain = key
        .open_in_place(nonce, Aad::from(&envelope[..aad_len]), &mut buf)
        .map_err(|_| {
            if key_mode == FLAG_CUSTOM_PASSPHRASE {
                anyhow::anyhow!(
                    "{ERR_BAD_PASSPHRASE}: Incorrect sync passphrase for AES-256 cloud vault."
                )
            } else {
                anyhow::anyhow!(
                    "cloud_sync_decrypt_failed: Unable to decrypt cloud vault (belongs to another account or corrupted)."
                )
            }
        })?;

    if (flags & FLAG_GZIPPED) != 0 {
        let mut dec = GzDecoder::new(&*plain).take((MAX_DECOMPRESSED_BYTES + 1) as u64);
        let mut out = Vec::new();
        dec.read_to_end(&mut out).context("decompress cloud payload")?;
        if out.len() > MAX_DECOMPRESSED_BYTES {
            bail!("cloud_sync_bad_format: Cloud object exceeds maximum allowed size (256 MiB)");
        }
        Ok(out)
    } else {
        Ok(plain.to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_default_key_and_custom_passphrase() {
        let sample = b"{\"profiles\":[{\"id\":\"p1\",\"name\":\"Shopee VN\"}]}";

        let enc_default = seal_bytes(sample, "user_123", None, true).unwrap();
        assert_eq!(&enc_default[..5], b"LPBC2");
        let dec_default = open_bytes(&enc_default, "user_123", None).unwrap();
        assert_eq!(dec_default, sample);
        // Even if user sets a passphrase later, existing default-key objects still open cleanly
        let dec_with_pass = open_bytes(&enc_default, "user_123", Some("MySecret#2026")).unwrap();
        assert_eq!(dec_with_pass, sample);
        // Different user account cannot decrypt
        assert!(open_bytes(&enc_default, "other_user", None).is_err());

        // Header tampering (salt/nonce) must fail AEAD verification in LPBC2
        let mut tampered = enc_default.clone();
        tampered[10] ^= 0x01;
        assert!(open_bytes(&tampered, "user_123", None).is_err());

        let enc_custom = seal_bytes(sample, "user_123", Some("MySecret#2026"), false).unwrap();
        assert!(open_bytes(&enc_custom, "user_123", None)
            .unwrap_err()
            .to_string()
            .contains(ERR_BAD_PASSPHRASE));
        assert!(open_bytes(&enc_custom, "user_123", Some("WrongPass"))
            .unwrap_err()
            .to_string()
            .contains(ERR_BAD_PASSPHRASE));
        let dec_custom = open_bytes(&enc_custom, "user_123", Some("MySecret#2026")).unwrap();
        assert_eq!(dec_custom, sample);
    }
}

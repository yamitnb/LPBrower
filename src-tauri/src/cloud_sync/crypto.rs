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

const MAGIC: &[u8; 5] = b"LPBC1";
const FLAG_DEFAULT_KEY: u8 = 0x01;
const FLAG_CUSTOM_PASSPHRASE: u8 = 0x02;
const FLAG_GZIPPED: u8 = 0x10;

const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const HEADER_LEN: usize = 5 + 1 + SALT_LEN + NONCE_LEN; // 34 bytes
const PBKDF2_ITERS: u32 = 210_000;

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

/// Encrypt `plaintext` into an `LPBC1` AES-256-GCM authenticated envelope.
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
            derive_key(pass, &salt, PBKDF2_ITERS)?,
        ),
        None => (
            FLAG_DEFAULT_KEY,
            derive_key(&default_workspace_secret(account_scope), &salt, 10_000)?,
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
    out.extend_from_slice(MAGIC);
    out.push(flags);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce_bytes);

    let aad_header = out[..6].to_vec();
    let body_start = out.len();
    out.extend_from_slice(&payload);

    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let tag = key
        .seal_in_place_separate_tag(nonce, Aad::from(&aad_header), &mut out[body_start..])
        .map_err(|_| anyhow::anyhow!("AES-256-GCM encryption failed"))?;
    out.extend_from_slice(tag.as_ref());
    Ok(out)
}

/// Decrypt and authenticate an `LPBC1` AES-256-GCM envelope.
pub fn open_bytes(
    envelope: &[u8],
    account_scope: &str,
    passphrase: Option<&str>,
) -> Result<Vec<u8>> {
    if envelope.len() < HEADER_LEN + AES_256_GCM.tag_len() || &envelope[..5] != MAGIC {
        bail!("Tệp trên Cloud không đúng định dạng mã hóa LPBrowser (LPBC1)");
    }
    let flags = envelope[5];
    let mut salt = [0u8; SALT_LEN];
    salt.copy_from_slice(&envelope[6..6 + SALT_LEN]);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    nonce_bytes.copy_from_slice(&envelope[6 + SALT_LEN..HEADER_LEN]);

    let key_mode = flags & 0x0F;
    let key = if key_mode == FLAG_CUSTOM_PASSPHRASE {
        let Some(pass) = passphrase.map(str::trim).filter(|s| !s.is_empty()) else {
            bail!(
                "{ERR_BAD_PASSPHRASE}: Dữ liệu trên Cloud được bảo vệ bằng mật khẩu mã hóa riêng — vui lòng nhập mật khẩu đồng bộ trong Cài đặt › Đồng bộ."
            );
        };
        derive_key(pass, &salt, PBKDF2_ITERS)?
    } else if key_mode == FLAG_DEFAULT_KEY {
        derive_key(&default_workspace_secret(account_scope), &salt, 10_000)?
    } else {
        bail!("Phiên bản khóa mã hóa Cloud không được hỗ trợ ({key_mode})");
    };

    let mut buf = envelope[HEADER_LEN..].to_vec();
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let plain = key
        .open_in_place(nonce, Aad::from(&envelope[..6]), &mut buf)
        .map_err(|_| {
            if key_mode == FLAG_CUSTOM_PASSPHRASE {
                anyhow::anyhow!(
                    "{ERR_BAD_PASSPHRASE}: Sai mật khẩu giải mã dữ liệu Cloud (AES-256) — vui lòng kiểm tra lại mật khẩu đồng bộ."
                )
            } else {
                anyhow::anyhow!(
                    "Không thể giải mã dữ liệu Cloud (dữ liệu thuộc tài khoản khác hoặc đã bị hỏng)."
                )
            }
        })?;

    if (flags & FLAG_GZIPPED) != 0 {
        let mut dec = GzDecoder::new(&*plain);
        let mut out = Vec::new();
        dec.read_to_end(&mut out).context("decompress cloud payload")?;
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
        assert_eq!(&enc_default[..5], b"LPBC1");
        let dec_default = open_bytes(&enc_default, "user_123", None).unwrap();
        assert_eq!(dec_default, sample);
        // Even if user sets a passphrase later, existing default-key objects still open cleanly
        let dec_with_pass = open_bytes(&enc_default, "user_123", Some("MySecret#2026")).unwrap();
        assert_eq!(dec_with_pass, sample);
        // Different user account cannot decrypt
        assert!(open_bytes(&enc_default, "other_user", None).is_err());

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

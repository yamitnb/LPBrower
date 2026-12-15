# LPBrowser Cloud Sync — 100% Serverless Cloudflare Backend

Backend đồng bộ đám mây, quản lý người dùng và cấp Key bản quyền độc lập cho **LPBrowser**, chạy hoàn toàn serverless trên **Cloudflare** tại **`https://browser.phamlam.io.vn`**:

- **Web Quản lý Người dùng & Cấp Key** (`admin-portal.mjs`): Giao diện quản trị trực tiếp trên trình duyệt tại `https://browser.phamlam.io.vn/` (`/admin`, `/login`) — đăng nhập bằng Username hoặc Email, cấp tài khoản kèm mã Key `LPB-XXXX-XXXX-XXXX`, gia hạn thời hạn sử dụng (`expires_at`), giới hạn số hồ sơ (`max_profiles`), khóa/mở tài khoản và sao chép phiếu bàn giao 1 chạm.
- **Cloudflare Workers** (`worker.mjs`): Xử lý xác thực tài khoản (`PBKDF2-HMAC-SHA256`), quản trị user độc lập (`/admin/users`), và API đồng bộ cá nhân hóa (`/me/*`).
- **Cloudflare D1** (`schema.sql`): Cơ sở dữ liệu SQLite phân tách dữ liệu **tuyệt đối theo từng `user_id`** (`profiles`, `proxies`, `folders`, `items`, `leases`, `user_sessions`).
- **Cloudflare Durable Objects**:
  - `UserHubDO`: WebSocket thời gian thực (`/live`) theo từng user với Hibernation API (đẩy sự kiện đồng bộ sang thiết bị khác và thu hồi phiên ngay lập tức khi đổi mật khẩu hoặc khóa tài khoản).
  - `BlobStoreDO`: Lưu trữ nhị phân phân mảnh 512 KB trên SQLite Durable Object cho phiên trình duyệt `.zip` (lên tới 256 MB) và gói tiện ích mở rộng (lên tới 64 MB). Nếu bạn bật thêm **Cloudflare R2** và gắn binding `BLOBS`, Worker sẽ tự động ưu tiên ghi/đọc qua R2.

## Triển khai / Cập nhật thủ công qua Wrangler CLI

```bash
cd cloudflare-server
npx wrangler d1 execute lpbrowser-sync-db --remote --file=schema.sql
npx wrangler deploy
```

## Tùy chọn gắn thêm R2 (không bắt buộc)

Nếu sau này bạn bật R2 trên Cloudflare Dashboard, tạo bucket `lpbrowser-blobs` và thêm vào `wrangler.jsonc`:

```jsonc
"r2_buckets": [
  {
    "binding": "BLOBS",
    "bucket_name": "lpbrowser-blobs"
  }
]
```

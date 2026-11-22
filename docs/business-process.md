# Business Process Specification — `project-wedding-invitation-store`

## 1. Roles & Access Control Matrix

| Role | Allowed Capabilities | Strict Prohibitions |
| :--- | :--- | :--- |
| **Public (Visitor)** | - Browse themes registered in code while names, categories, descriptions and prices are retrieved from invitation-db.<br>- Add/remove themes in client-side cart.<br>- Checkout via `wa.me` message generator.<br>- View `LIVE` invitation at `/{slug}/?to=Nama+Tamu`.<br>- Submit Guestbook wishes & RSVP attendance. | - Cannot access `/admin` or `/dashboard`.<br>- Cannot view `ASSIGNED` or `EXPIRED` invitations. |
| **Customer** | - Login using Admin-provisioned credentials.<br>- Manage multiple independent orders (`1:N`).<br>- Fill couple/event details & choose unique `slug`.<br>- Upload photos & video to MinIO within quota.<br>- Publish (`ASSIGNED` -> `LIVE`) & dapat memperbarui konten selama `LIVE`, kecuali slug yang terkunci.<br>- View RSVP & guestbook wishes per order. | - Cannot create new orders or assign themes themselves.<br>- Cannot change `slug` once status becomes `LIVE`.<br>- Cannot re-activate an `EXPIRED` invitation. |
| **Admin** | - Create/activate/deactivate customer login accounts & reset customer passwords.<br>- Assign `themeId` to a customer (`status: ASSIGNED`).<br>- **Read-only monitoring** of customers, orders, and `LIVE` invitations.<br>- Trigger **Manual Expire** (`LIVE` -> `EXPIRED`). | - **No Theme CRUD:** Themes are locked in `web-frontend/src/themes/`.<br>- **No Content Editing:** Cannot edit customer invitation text, photos, or videos.<br>- Cannot reassign or edit an order once it becomes `LIVE`. |

---

## 2. End-to-End Business Flow

1. **Stateless WhatsApp Checkout (`Public`):**
   - Visitors browse themes in `web-frontend` and add desired themes to a client-side browser cart.
   - Before generating the `wa.me` URL, the frontend validates cached `themeId` items against the active code-locked theme registry and silently drops any retired theme IDs.
   - Clicking **Checkout** opens `https://wa.me/<ADMIN_WA>?text=...` prefilled with the selected themes. **No database record is created during checkout.**

2. **Admin Account Provisioning & Theme Assignment (`Admin`):**
   - After confirming payment manually via WhatsApp, Admin logs into `/admin`, creates a customer user account (if the customer does not have one yet), and creates an order assignment linking a valid `themeId` to that customer (`status: ASSIGNED`).
   - A single customer account can hold multiple orders (`1:N`). Each order represents a completely independent wedding invitation instance with its own data, media, and `slug`.

3. **Customer Customization & Publishing (`Customer`):**
   - Customer logs into `/dashboard`, selects an order from their order list, fills in invitation details (bride/groom, events, location, love story, gift accounts), uploads photos/video, and sets a unique `slug`.
   - Customer clicks **Publish** (`ASSIGNED` -> `LIVE`).
   - **Pending Assignment Removal Rule:** As soon as an order transitions to `LIVE`, that active assignment item **must automatically disappear from Admin's pending assignment list** so Admin cannot accidentally overwrite or double-assign a live order.

4. **Live Invitation, Guestbook & RSVP (`Public`):**
   - Guests access `/{slug}/?to=Nama+Tamu` (using the `slug` configured in that specific order).
   - The `?to=` parameter populates the dynamic guest greeting (sanitized against XSS, trimmed to max `60` characters, defaulting to `"Tamu Undangan"` when absent or blank).
   - Guests can submit **Guestbook Wishes** and **RSVP Attendance Confirmation** (`HADIR` / `TIDAK_HADIR`, guest count), which are persisted in `invitation-db` and displayed on both the live invitation and the customer's dashboard.

5. **Manual Expiration (`Admin`):**
   - Admin can click **Manual Expire** on any `LIVE` invitation to transition it to `EXPIRED`.
   - Once `EXPIRED`, public access to `/{slug}` immediately returns an *Invitation Expired* (`410 Gone`) page, and all content edits, media uploads, and RSVP/wish submissions are permanently locked.

---

## 3. Invitation State Machine (FSM)

| Current State | Next State | Triggered By | Mandatory Conditions & Side Effects |
| :--- | :--- | :--- | :--- |
| *(None)* | `ASSIGNED` | Admin | Target customer account exists & is active; `themeId` exists in code-locked theme registry. Appears in Admin's pending assignment list. |
| `ASSIGNED` | `LIVE` | Customer | Required fields match theme schema; `slug` is unique and not reserved; `publishedAt = now()`. **Removes item from Admin's pending assignment list.** |
| `LIVE` | `LIVE` *(Update)* | Customer | Konten dapat diperbarui dengan pemeriksaan versi; `slug` tetap terkunci dan tidak boleh berubah. Menginvalidasi Redis cache `inv:{slug}`. |
| `LIVE` | `EXPIRED` | Admin | **Manual Expire** action. Invalidates Redis cache `inv:{slug}`, closes public route `/{slug}`, and blocks all further mutations. |
| `EXPIRED` | *(Terminal)* | — | Final state. Cannot revert to `LIVE` or `ASSIGNED`. Customer must place a new order for a new invitation. |

---

## 4. Media Quotas & Slug Validation Rules

### 4.1 MinIO Media Quotas (Per Order)
Each order has an isolated media quota enforced transactionally by `media-service`:
- **Photos:** Maximum **10 files** per order, max **5 MB/file** (`image/jpeg`, `image/png`, `image/webp`).
- **Video:** Maximum **1 file** per order, max **50 MB/file** (`video/mp4`).
- **Replacement & Cleanup:** When a customer replaces or deletes a photo/video, the previous MinIO object is marked `ORPHANED` and purged automatically by the `media-worker` garbage collection job.

### 4.2 URL Slug Constraints (`/{slug}`)
- **Format:** Lowercase alphanumeric and hyphens only (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), length `3-60` characters.
- **Uniqueness:** Enforced via a database `UNIQUE` constraint on `Invitation.slug` in `invitation-db`.
- **Reserved Slugs (Strictly Rejected):** `admin`, `login`, `register`, `dashboard`, `cart`, `checkout`, `template`, `collections`, `demo`, `api`, `assets`, `static`, `_next`, `health`, `expired`, `404`, `500`, `robots.txt`, `sitemap.xml`.

---

## 5. Concurrency & Edge-Case Resolutions

1. **Simultaneous Slug Publication (`Slug Collision`):**
   - Real-time slug availability checks in the UI are advisory only. If two customers publish with the same `slug` simultaneously, the database `UNIQUE` constraint rejects the second transaction with `409 Conflict` and prompts the user to pick another slug.
2. **Concurrent Admin `Manual Expire` vs. Customer Save / Guest RSVP:**
   - All write operations in `invitation-service` and `media-service` verify `status !== 'EXPIRED'` and check optimistic locking `version` inside the database transaction. Once `EXPIRED` commits, concurrent saves or RSVP submissions fail cleanly with `409 Conflict` / `410 Gone`.
3. **Concurrent Media Uploads Exceeding Quota:**
   - Quota counting sums both `ATTACHED` and `PENDING` `MediaAsset` rows inside a database transaction before issuing a Presigned PUT URL, preventing multi-tab parallel uploads from exceeding the 10-photo or 1-video limit.
4. **Viral WhatsApp Traffic Spike (`/{slug}/?to=...`):**
   - Public invitation fetches normalize cache keys by ignoring `?to=` and `utm_*` parameters so all guests opening personalized links hit a single Redis cached payload (`inv:{slug}`).
5. **Suspended Customer Account with Active `LIVE` Invitation:**
   - Deactivating a customer account in `auth-service` immediately revokes their Redis login sessions, while any already-`LIVE` invitations remain publicly accessible until Admin explicitly triggers **Manual Expire**.

---

## 6. Isolasi Tema dan Sumber Teks Presentasi

- Kontrak konten undangan (mempelai, keluarga, acara, media, cerita, rekening) disimpan sebagai JSON di `Invitation.content` (`invitation-db`). Tema hanya menerima konten terverifikasi untuk dirender.
- Seluruh label yang tampil dalam undangan—judul, navigasi, opening, countdown, teks alternatif, dan formulir tamu—diambil dari `ThemePresentation.labels` dalam `invitation-db`, berdasarkan `themeId`. Renderer tidak boleh memasukkan teks label atau contoh sebagai literal JSX.
- `ThemePresentation.demoContent`, `demoMedia`, dan `demoWishes`, beserta metadata katalog (`name`, `code`, `category`, `description`, `price`, `originalPrice`, `displayOrder`), juga merupakan data database. Konten demo tidak ditanam di frontend, dan submit demo tidak membuat RSVP/ucapan produksi.
- Kontrak bisnis, status, RSVP, ucapan, dan kontrol keamanan tetap satu sumber bersama; tiap tema memiliki renderer, susunan, CSS, dan konfigurasi motion sendiri.
- Saat menambahkan tema baru, masukkan `themeId` ke registry frontend dan allowlist order-service, lalu migrasikan/seed `ThemePresentation` untuk tema tersebut sebelum dapat membuka demo/live. Tidak ada fallback teks hardcode bila row DB tidak ada atau tidak sesuai skema.

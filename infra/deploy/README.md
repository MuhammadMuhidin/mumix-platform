# Operasi produk dari root monorepo

Jalankan `make <operasi> PRODUCT=<landing|wedding|cash>` dari root checkout rilis yang direview. CLI menargetkan satu produk per perintah. `config` menginisialisasi konfigurasi privat bila instalasi kosong dan memvalidasi konfigurasi, `status` menampilkan service, `verify` memeriksa layanan existing (tambahkan `VERIFY_PUBLIC=1` untuk HTTP 200 pada health dan root domain publik), dan `build` membentuk image dari context produk. `deploy` dan `update` menjalankan validasi, build bila diperlukan, rollout, dan verifikasi internal; `restart` dan `rollback` memverifikasi layanan setelah operasi. Untuk pemeriksaan HTTPS publik, jalankan `make verify PRODUCT=<produk> VERIFY_PUBLIC=1` secara terpisah.

| Operasi | Landing | Wedding | Cash |
| --- | --- | --- | --- |
| `build` | Compose `build frontend`. | Build image runtime, provisioning dan migrasi melalui skrip build Wedding. | `infra/build.sh` membentuk pasangan image sesuai SHA checkout. |
| `update` | Build dan rollout frontend dari checkout saat ini. | Deploy ulang dari checkout saat ini dengan lock, migrasi, guard snapshot, dan health yang sama dengan update existing. | Build pasangan image jika belum tersedia lalu operasi `infra/ops.py` dengan state existing. |
| `restart` | Hanya container frontend existing, dengan cek health. | Hanya core, backend, worker, dan frontend existing setelah guard volume/proyek. | Hanya frontend existing yang cocok dengan image rilis sehat, memakai lock operator dan cek readiness. |
| `rollback` | Berikan `ROLLBACK_IMAGE` berupa tag yang dicetak saat deploy/update. Tag memuat ID image yang harus cocok dengan image lokal. | Berikan `ROLLBACK_REVISION` berupa SHA penuh monorepo dengan image Wedding yang masih tersimpan dan riwayat migrasi identik. | Gunakan pasangan rilis sehat terdahulu yang dipilih guard operator. Histori migrasi dan image ID diperiksa. |

`update` dari root memakai checkout yang sudah dipilih operator. Untuk menghindari restart pada perubahan produk lain, berikan `DEPLOYED_REVISION=<SHA rilis aktif>` yang tercatat. Jika tree produk identik, perintah keluar sebelum operasi Docker. Landing dan Wedding mengunci operasi root per produk. Cash memakai `ops.lock` di state lokal; gunakan checkout produksi permanen dan jangan menjalankan project yang sama dari checkout lain dengan lock berbeda. Gunakan satu entry point operasi per project selama perubahan berlangsung.

## Instalasi dan pemeliharaan

```sh
make config PRODUCT=cash
make deploy PRODUCT=cash
make status PRODUCT=cash
make verify PRODUCT=cash VERIFY_PUBLIC=1
```

Ganti `cash` dengan `landing` atau `wedding`. Build terpisah bersifat opsional; Landing memakai cache Compose, Wedding tag tree, Cash pasangan image sesuai SHA. Untuk Cash dengan artefak image terverifikasi, gunakan `CASH_BUILD=0` agar rollout tidak build di VPS. Cash tetap membutuhkan anggaran CPU/memori dan konfigurasi operator di `apps/cash/.env` (0600), sedangkan state rilis otomatis dibuat di `apps/cash/.state/cash` (0700), tanpa sudo; config pertama membuat file privat dan berhenti sampai nilai wajib diisi. Ingress produksi Cash ditetapkan di Compose ke network `proxy`, tanpa parameter env baru. Pastikan NPM terhubung ke network `proxy`; konfigurasi existing tidak ditimpa. Wedding membuat secret hanya pada instalasi kosong; periksa ADMIN_WA. Config tidak menjalankan container. Cash dan Wedding melakukan bootstrap admin saat deploy; Cash meminta kredensial hanya jika admin belum ada. Target admin tetap tersedia sebagai cadangan. Update dari root memakai revisi yang sudah dipilih operator.

## Sebelum rollout dan rollback

1. Cocokkan project Compose, label container, network, mount, state operator, identitas volume serta image rilis lama. Jaga checkout dan konfigurasi lama. Pindahkan konfigurasi privat dengan cara yang disetujui. Jalankan `make config` dan `make status` untuk produk yang dipilih.
2. Untuk Wedding dan Cash, verifikasi histori schema, identitas data dan backup yang bisa dipulihkan. Latih workflow media, session, role, nama DNS dan rollback pada salinan terisolasi. Pakai package image yang sudah diverifikasi untuk Cash, dan catat ID semua image sebelum cutover.
3. Untuk Landing, simpan tag `mumix-store-frontend:rollback-<id>` yang dicetak oleh CLI. Rollback memakai ID lokal itu dan melakukan cek health dan redirect setelah pergantian. Untuk container existing dalam project `landing`, CLI menyimpan ID image sebelum membangun image baru. Untuk transisi satu kali dari project `mumix`, ikuti [prosedur cutover Landing](../../apps/landing/README.md#transisi-dari-container-lama); container lama tidak dihapus otomatis.
4. Untuk Wedding, rollback otomatis dibatasi pada kandidat monorepo dengan Compose, template ENV, definisi Redis/MinIO, schema dan migrasi yang sama. CLI membandingkan histori dan checksum pada empat database, memastikan image sudah ada, lalu mengganti container aplikasi. Frontend tetap berhenti bila smoke katalog gagal. Jika guard menolak atau target berada di checkout lama, gunakan prosedur pemulihan di runbook Wedding setelah review.
5. Untuk Cash, gunakan state operator dan `release.json` existing. Jika histori schema berbeda, ikuti prosedur perbaikan maju atau restore terisolasi dan rekonsiliasi sesuai runbook Cash. Pertahankan ingress masing-masing saat mengembalikan image.

Perubahan production memerlukan persetujuan pemilik. Jangan memakai fresh deploy sebagai pemulihan state yang hilang. Pertahankan volume dan image terdahulu selama periode rollback. [Konfigurasi Compose](../compose/README.md) · [Runbook Wedding](../../apps/wedding/docs/vps-deployment.md) · [Runbook Cash](../../apps/cash/docs/operations.md)

## Perintah operator bersama

- `make admin PRODUCT=wedding` atau `make admin PRODUCT=cash`: bootstrap melalui prompt tersembunyi dan kebijakan password masing-masing produk, menggunakan image rilis aktif dan pemeriksaan schema. Landing tidak memiliki akun admin. Wedding tetap membuat admin pada deploy awal; Cash menggunakan target admin sesudah deploy sehat. Tidak ada reset password otomatis.
- `make logs PRODUCT=<produk>`: tampilkan 100 baris terakhir per service tanpa follow. Perlakukan output sebagai data operasional privat.
- `make images PRODUCT=<produk>`: inventaris tag dan ID image lokal milik produk, termasuk tag lama untuk rollback. Nama image existing tidak diubah agar rollback tetap tersedia.

## Resource runtime

`make resources PRODUCT=<landing|wedding|cash|order|booking>` reads the effective production Compose CPU/memory values from the product configuration, locks its existing operator, and applies changed positive limits to existing running containers with available Docker healthchecks healthy, plus native application readiness checks for Cash, Order and Booking. It does not build, migrate, recreate, restart, or change volumes. `make help` lists the command. Set `<SERVICE>_CPUS` and `<SERVICE>_MEMORY` (e.g. `FRONTEND_CPUS=1.5`, `FRONTEND_MEMORY=768m`) in `apps/<product>/.env` (0600); Landing may copy its resource-only template. Order/Booking accept their existing private stack.env if .env is absent; never create a new secret file for an existing stack. Move the original file only when no operator is running and no .env exists. Legacy keys are accepted; use the new names for new configurations. For Wedding the old shared WEDDING_NODE_CPUS remains a fallback for frontend/core and old backend/worker keys remain fallbacks; explicit service values take precedence. Existing unlimited Wedding data services remain unlimited unless configured. Removing an active limit by clearing its variable is rejected by resources; use a reviewed rollout instead.

CPU/memory must fit daemon capacity individually; the sum of ceilings is not a reservation. Keep headroom for the OS and other products. A memory decrease below reported current usage is rejected; a decrease may still cause OOM, so schedule a quiet period. If a finite memory+swap limit exists, the previous swap allowance is retained. Changes are not transactional across containers: a Docker error stops the operation, reports partial application, and can be retried after inspection. Check `make verify PRODUCT=<product>` and `docker stats --no-stream` after changing limits. The command does not alter release records or Compose identity. Revert values in .env and rerun to restore positive previous limits. The next Compose rollout may recreate services to reconcile configuration labels.

### Pemulihan admin

`make reset-password PRODUCT=wedding` (atau `cash`, `order`, `booking`) meminta identitas admin aktif dan konfirmasi password baru di terminal privat. Hanya untuk rilis yang sudah mendukung target ini. Sesi lama dicabut; bootstrap `make admin` tidak berubah. Landing tidak memiliki admin. Tidak ada migrasi atau restart khusus saat reset.

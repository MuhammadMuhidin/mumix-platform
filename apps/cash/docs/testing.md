# Testing dan verification

Dari `apps/cash`, jalankan `npm ci` dan `make test`. Makefile menjalankan migration fixture, tes operator Python, lint, typecheck, unit, integration, security, build dan Playwright E2E. Fixture harus sintetis dengan PostgreSQL nyata, storage dan scanner yang representatif. Mock hanya untuk unit atau external adapter yang jelas. Hasil eksekusi dibuktikan per revisi; daftar gate berikut adalah persyaratan, bukan status kelulusan.

| Gate | Cakupan |
|---|---|
| lint/typecheck | strict TS, lint, no ignored security failures |
| unit | money, periods/timezone, slug, policy, ledger calculation, entitlement |
| integration | migrations, PostgreSQL constraints/RLS, transactions, idempotency, storage ACL |
| E2E | admin create/activate/reset/suspend, customer cashflow/member/iuran/pay/reverse/report/publish, public view/proof |
| concurrency | same/different idempotency key, duplicate settlement, concurrent approve/reverse, slug race, expiry/write race |
| security | ASVS matrix, auth/CSRF/XSS/IDOR, files, cache, SAST/SCA/secret/image scan |
| operations | clean install, update from previous migration, health, backup + isolated restore, compatible rollback, smoke |

## Required negative cases
- Anonymous access admin/customer; CUSTOMER access ADMIN; ADMIN access private ledger/export/file; role unknown fails closed.
- Tenant A reads/updates/deletes/uploads/exports B object by UUID/slug/body/query, forged tenant, composite FK mismatch; all denied for private data. Public A can read B public DTO only if enabled.
- RLS direct SQL using real runtime roles, no context, wrong context, pooled reuse, owner/bypass absence; admin/public role grants verified, no unrestricted table read.
- Expired blocks writes and public, suspended revokes sessions, renewal restores entitlement as specified; no trust browser time; race at expiration.
- Invalid/reserved/encoded slug, case variants, concurrent collision, published change/reassignment blocked, draft/unpublished/expired inaccessible.
- Session replay after revoke/reset, invalid CSRF, login abuse, XSS in descriptions, SQL injection filters, CORS, generic errors, no PII in logs or response.
- Public proof token invalid/expired/wrong tenant, oversized/forged MIME/quarantine/unscanned upload, signed URL unauthorized, no storage public access, proof cannot directly post ledger.
- Double pay / two concurrent approvals / same key diff body / duplicate reversal, rejected proof no income, injected failure after payment insert rolls back payment+allocation+ledger+audit.
- Integer precision, negative/decimal/overflow reject, zero-payment period, rate change snapshot, membership dates, multi-period payment receipt date, reversal reopens invoice, balance reconciliation, month boundary Asia/Jakarta.
- Public DTO default excludes PII/private notes, files/audit/token; privacy toggle and expiry immediately honored; report/public cache no cross tenant.
- UI responsive/keyboard/empty/error/loading; filtered PDF/CSV consistency; CSV formula injection escaped for text fields.

## CI and evidence
Use locked dependencies and isolated ephemeral services; never production credentials. Run tests in PR and protect main before production. No skipping failing tests, no blanket suppression. Document commands, versions, exit status, test counts, logs/artifacts sanitized, and failure reasons. Manual visual review screenshots for mobile/desktop and deploy smoke; ASVS review independent of code author where possible. Restore drill compare ledger sums, object availability and sample tenancy. If environment lacks Docker/browser/source access, mark gate NOT RUN, provide exact reproduction, do not claim pass or launch. Review release against acceptance criteria.

- Regresi hardening: kehilangan respons setelah commit DIRECT lalu reload/retry, scope tab lama lintas akun, CSRF mismatch, logout sesi invalid, rentang laporan dipotong ke hari ini, penggantian reservasi lampiran belum final, storage readiness dengan kredensial runtime, pencarian privat tanpa q di URL. Uji tanggal efektif masa depan tetap terjadwal sesuai cutoff; bukan perubahan aturan posting.

- Form mutasi memiliki fallback POST agar input privat tidak masuk query URL bila JavaScript belum aktif; endpoint tetap wajib JSON/CSRF. Drill menguji permission storage dicabut saat MinIO hidup (503), lalu dikembalikan (200).
- Navigasi sesi aktif: beranda menampilkan Dashboard sesuai role, `/login` redirect server-side; refresh/tab baru, logout, reset/revoke, cookie palsu, idle 30 menit dan expiry absolut 12 jam tidak membuka akses yang tidak sah.

- Uji penolakan penyimpanan dari tab visibilitas yang kedaluwarsa dan pastikan data yang disembunyikan tetap privat. Uji tanggal pertama nonaktif, jadwal bergabung kembali, pembatalan undangan, reversal tagihan di luar masa keanggotaan, serta penerbitan ulang dengan tarif terbaru dan dua permintaan bersamaan. Verifikasi migrasi pada data lama untuk memastikan tagihan lunas dan alokasinya tetap tercatat.

- Regresi Cash: `tests/integration/functional-parity.test.ts`, `tests/integration/payments.test.ts`, `tests/e2e/self-service.spec.ts` dan `tests/e2e/phase-4.spec.ts` mencakup opt-in, bukti mandiri beberapa tagihan, bulk payment, booking, visibilitas keterangan transaksi, kuitansi serta penolakan kode unggah lama dan penghormatan opt-in portal yang sudah ada. Jalankan gate Cash dan verifikasi migrasi additive terhadap database kosong dan database versi sebelumnya. Daftar ini bukan bukti lulus.

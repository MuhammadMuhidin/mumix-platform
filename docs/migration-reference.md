# Referensi migrasi Kas Amarta

Source read-only: https://github.com/MuhammadMuhidin/kas-amarta-blok-e/tree/97d14bc09e8a0ed10748dc01bfeccc751e98ec84
Referensi commit hasil inspeksi GitHub. Jangan fork, cherry-pick seluruh repo, mengubah repo sumber, membawa DB/data warga, logo, kredensial, konfigurasi atau asset Amarta. Review hak penggunaan kode/asset; repository dapat berubah/akses connector dapat terbatas. Bila tidak tersedia, implement berdasarkan invariant dan laporkan keterbatasan.

| Source path pada commit referensi | Ambil konsep | Perubahan wajib |
|---|---|---|
| features/cashflow/cashflowService.js, cashflowRepository.js | income/expense, summary, receipts | tenant scope, SQL pagination, exact money, ledger/reversal, atomic audit |
| features/personal/ | CRUD/filter anggota | generic code/name/join/active, hapus house/trash |
| features/payment/ | pembayaran periode dan cashflow | invoice materialized, multi-period allocation, DB lock/transaction, idempotency |
| features/deposit/ | pembayaran beberapa periode ke depan | invoice snapshot, received date, bukan deposit wallet atau booking counted as cash |
| features/paymentProof/ | submit/review/reject proof | private storage, invoice token, rate limits, atomic approve |
| lib/public/publicCalculations.js | status dan tunggakan | berdasarkan invoice/eligibility; tidak publish PII default |
| lib/reportSummary.js | opening/current balance, recap | shared domain calculation, SQL aggregate, timezone, periods independent of paid rows |
| app/api/report/pdf/route.js | konsep export PDF | generic branding, authorized snapshot, no sensitive image URLs |
| features/activity/, lib/adminActivity.js | audit event | actor/tenant scope, same transaction, append-only |
| lib/adminSession.js, lib/auth.js | konsep hashed session/revoke/CSRF | reimplement auth dan guards, no default admin fallback |
| components/admin/tabs/, components/public/tabs/ | referensi flow UI | redesign generic Mumix, responsive, accessible; jangan copy CSS patch bertumpuk |

Tidak diambil: features/trash, approval master/version/lifecycle, timeline, pengaduan, WAHA/Telegram, WebAuthn spesifik, integrasi Cloudflare/Supabase/R2, route /api/sheets, role ketua/bendahara bertingkat. MFA admin tetap target security, bukan menyalin integrasi lama.

## Temuan inspeksi statis
Service cashflow mengambil list seluruh data sebelum filter/pagination; payment/deposit melakukan insert dan recovery terpisah; check-before-insert belum membuktikan concurrency safety; nominal Number; house/trash coupling; report periods berasal dari pembayaran, sehingga periode tanpa payment berisiko terlewat. Rancang ulang dengan constraint dan transaction. Tidak terlihat migration/schema atau suite automated test pada tree sumber yang diperiksa. Ini bukan audit runtime, bukan bukti source bebas bug. Jangan mempertahankan bug karena kompatibilitas; tidak ada data migration yang diminta.

## Cara kerja Codex
Verifikasi path pada commit pin, baca dependency relevan, buat mapping source concept -> module -> test/acceptance ID. Jika source unavailable, jangan mengarang detail source. Implement ulang domain logic sesuai spesifikasi, adaptasi util murni hanya setelah review/test. Jangan copy secret/PII atau setup deployment. Laporkan bagian yang benar-benar diadaptasi dan bagian baru pada PR.

# Kontrak backup dan recovery MUMIX

Status: kontrak arsitektur, bukan bukti kesiapan runtime. Tidak mengaktifkan scheduler atau mengganti gate migrasi existing.

## Keputusan operator
1. Backup lokal VPS; mode offsite Cash yang sudah ada tidak dihapus.
2. Full product: database PostgreSQL, objek MinIO, konfigurasi/secret privat, metadata rilis dan histori migrasi. Redis Wedding perlu inventarisasi antrean durable; tidak boleh menganggap semua Redis cache. Image, source code dan signature scanner dapat dibangun ulang.
3. Enkripsi autentikasi per produk, kunci independen di luar arsip dan Git; operator menyimpan salinan recovery terpisah. Kehilangan kunci berarti kehilangan arsip.
4. Backup harian pukul 02:00 Asia/Jakarta; restore-test mingguan Minggu 03:00 setelah backup selesai, serial lintas produk.
5. Backup harian: pembacaan tetap tersedia, writer dihentikan secara konsisten (termasuk job, webhook, upload dan worker); drain transaksi in-flight sebelum snapshot. Jika produk belum mampu membuktikan read-only, jangan mengaktifkan scheduler untuk produk tersebut. Pra-migrasi: maintenance penuh. Restore tidak menyentuh produksi.
6. Retensi harian 7 hari, pra-migrasi minimal 30 hari, jangan hapus backup valid terakhir atau arsip yang dipin. Cleanup hanya sesudah backup baru terverifikasi.
7. Budget adaptif 25% CPU, 10% RAM untuk job sementara, prioritas rendah, serial, preflight disk; resource server DB produksi tetap di bawah limit existing (kerja pg_dump di DB juga membebani DB). Tidak mengklaim limit proses host membatasi Docker daemon.
8. Migrasi normal: backup dan validasi integritas. Risiko tinggi/unknown: restore dan rehearsal SQL di stack terisolasi. Destruktif harus direview khusus. Tidak mengubah migrasi lama.
9. Restore-test memeriksa DB, objek, ACL, referensi, invariant bisnis, konfigurasi/secret; full app smoke manual.
10. Retry maksimal 3 untuk gangguan sementara saja; tunda job berkala saat overload. Gagal pra-migrasi: tidak menjalankan SQL; gagal setelah SQL: fail closed, jangan memulihkan produksi otomatis. Produk lain boleh lanjut pada jadwal berkala.
11. Terminal + satu Telegram bot platform; token privat; hanya metadata status tanpa secret, data pelanggan, atau dump log.
12. Guided recovery: restore baru, rekonsiliasi transaksi setelah snapshot, persetujuan operator eksplisit sebelum cutover. Simpan volume lama.
13. One-time setup idempotent, tidak merotasi kunci; konfirmasi operator untuk timer dan perubahan host.

## Batas dan acceptance
- Shared engine, independent product data. Landing tidak memiliki database.
- Identitas container dan volume diverifikasi dari label Compose dan state rilis, bukan sekadar nama. Lock yang sama dengan deployment setiap produk + lock serial platform. Jangan nesting lock yang menyebabkan deadlock.
- Backup menggunakan revisi aktif, bukan sekadar checkout HEAD. Manifest mencatat identitas rilis, DB, histori/checksum migrasi, image engine, inventory objek, fingerprint konfigurasi dan invariant; payload secret tidak muncul pada log.
- Semua data sementara privat; enkripsi sebelum publikasi atomik; baca balik dan validasi payload, bukan hanya TOC. Tidak ada penghapusan otomatis arsip legacy Cash. Retensi tidak mengikuti filename yang tidak tepercaya.
- DB restore membutuhkan roles/ACL dan engine yang kompatibel, bucket policy dan secret; target tanpa ingress/akses produksi. Cleanup resource hanya berdasarkan label/id target yang dibuat job.
- Kegagalan backup sebelum perubahan DB harus mengembalikan aplikasi lama jika aman. Setelah SQL dimulai, pertahankan proteksi fail-closed existing.
- Setup tidak boleh menonaktifkan gate manual Booking sebelum backup replacement, rehearsal dan failure tests terbukti lulus.
- Local-only tidak melindungi dari kerusakan disk/VPS; key escrow terpisah wajib. RPO harian target 24 jam jika job sukses; tidak menjamin RPO saat gagal.
- Uji pada fixture disposable, bukan data produksi. Jangan mengaktifkan timer maupun cutover sampai review dan acceptance selesai.

## Pemetaan aktual (main c212f4d)
| Produk | Database | Storage | Mekanisme existing |
|---|---|---|---|
| Wedding | 4 DB logis auth/order/invitation/media di satu PostgreSQL | wedding-media; Redis app/queue | vps.sh quiesce writer, snapshot invariant (bukan dump), verify-exact |
| Cash | cash | bucket STORAGE_BUCKET | ops.py backup/restore, object_backup.py, fingerprint ledger, local/offsite |
| Order | order | bucket STORAGE_BUCKET | ops.py expected_schema/database_schema, pending, rollback gate |
| Booking | booking | booking-private | ops.py schema/applied_schema, SHA approval, pending |
| Landing | tidak ada | tidak ada | di luar cakupan |

## Urutan PR
1. Kontrak dan klasifikasi manifest.
2. Engine arsip terautentikasi dan tests.
3. Adapter produk + konsistensi writer.
4. Restore/recovery dan invariant.
5. Gate deployment.
6. Scheduler/resource/retensi.
7. Setup/status/Telegram.
8. Acceptance lintas produk, failure injection, security review. Semua gate produksi tetap tertutup sampai lulus.

Metadata risiko ditinjau bersama SQL dan dikunci digest SHA-256. Default tidak dikenal = high; metadata tidak valid atau digest berbeda = tolak, bukan downgrade. Metadata tidak menggantikan review SQL, pengukuran lock, atau review destruktif. Tidak otomatis menjalankan SQL berisiko hanya karena restore berhasil.

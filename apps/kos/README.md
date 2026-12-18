# MUMIX Kos

Domain target: https://kos.mumix.biz.id. ID operasi: `kos`.

## Cakupan

Kontrak sewa, kamar, penghuni, tagihan, biaya tambahan, deposit, keluhan dan portal privat; daftar kamar kosong publik.

Kontrak bisnis: [PRODUCTS.md](../../PRODUCTS.md). Paket berdurasi berbeda dengan fitur yang sama. Admin platform mengelola paket dan akun, bukan transaksi pelanggan; pemilik dan operator memakai sesi produk sendiri. Langganan kedaluwarsa mempertahankan akses baca histori. Data bisnis terisolasi melalui role database terpisah, RLS, mutasi transaksi dan audit. Tidak ada upload berkas dalam cakupan ini; dokumen PDF/Excel dibuat dari database saat diminta, sehingga MinIO tidak dipasang.

## Operasi

Dari root:

```sh
make config PRODUCT=kos
make deploy PRODUCT=kos
make verify PRODUCT=kos
```

Gunakan `make update PRODUCT=kos` untuk rilis berikutnya, bukan deploy ulang. Simpan .env dan SMTP outbox key asli (0600). Database tidak diekspos ke host. Hubungkan NPM melalui network proxy ke `kos-frontend:3000` setelah rilis diverifikasi. Gunakan `VERIFY_PUBLIC=1` untuk pemeriksaan HTTPS. Operator mengunci rollout, memverifikasi schema dan image, dan membuat backup sebelum perubahan schema. Jangan menghapus volume atau merotasi secret saat recovery.

## Pengujian

Full CI WSL memilih `kos` atau `all`: setup, lint, typecheck, unit, build, integration PostgreSQL, E2E, security scan dan cleanup. Gate lokal: `bash apps/kos/infra/verify-release.sh`. Hanya revisi yang telah lulus semua gate dan acceptance manual boleh dirilis. Implementasi di PR belum merupakan bukti lulus CI, restore drill atau production deployment.

Pemilik dapat mengubah nama usaha, alamat, kontak WhatsApp, dan zona waktu melalui Profil usaha. Zona waktu dikunci setelah histori operasional terbentuk; slug tetap ditetapkan saat provisioning. Mutasi profil mengikuti status langganan dan audit.

Backup operasional privat: `(cd apps/kos && python3 -B infra/ops.py backup)` dari root, dalam maintenance window. Arsip database-only mengikuti verifier, ekspor dan restore drill bersama; lihat [runbook](../../infra/README.md#backup-kos-laundry-dan-absen). Tidak ada restore ke produksi otomatis.

Playwright memeriksa layar 390 dan 1280 piksel, pembuatan paket, pencabutan sesi, pendaftaran pemilik, pengaturan kata sandi melalui outbox disposable, aktivasi manual, input kamar dan tarif dan unduhan PDF/Excel. Tes PostgreSQL memeriksa transaksi bersaing, rollback, isolasi pool dan hak audit. Jalankan melalui gate lokal agar fixture, kunci dan database uji cocok.

### Perubahan akhir sewa

Tanggal akhir bersifat eksklusif. Sewa dapat diperpanjang selama belum ada tagihan periode akhir terpotong yang sudah ditinjau. Setelah tagihan itu terbit, catat kelanjutannya sebagai sewa baru agar rentang dan nominal tagihan lama tetap utuh. Migrasi `0013_preserve_invoiced_periods.sql` juga mencegah pemendekan sewa yang memotong tagihan terbit, tanpa menulis ulang histori.

# MUMIX Platform — aturan engineering

- Baca kode, konfigurasi dan aturan produk yang terdampak sebelum bekerja. Pertahankan direktori, lockfile, build context dan tes masing-masing produk di `apps/landing`, `apps/wedding`, `apps/cash`, `apps/order`.
- Kode, skema, migrasi database dan tes terkini adalah sumber fakta implementasi. Dokumen menjelaskan keadaan aktual, perintah yang tersedia, kontrak bisnis/security yang berlaku, serta batas yang belum diverifikasi. Jika kontrak berbeda dengan kode, laporkan; jangan diam-diam mengubah aturan bisnis atau keamanan.
- Hindari laporan fase, changelog manual, riwayat migrasi repository, rencana spekulatif dan duplikasi dokumentasi. Riwayat kerja berada di Git/PR; hasil verifikasi melekat pada revisi yang diuji. Pertahankan atribusi, keputusan keamanan, acceptance criteria dan runbook yang masih diperlukan.
- Jaga isolasi data, database, sesi, credential, network, volume, state operator dan identitas Compose per produk. Jangan mengubah logic, UI, API atau skema di luar scope yang disetujui.
- Operasi server harus menunjuk produk eksplisit. Dilarang deploy/merge tanpa persetujuan, prune global, menghapus volume, atau mengubah migrasi database yang telah diterapkan.
- Utamakan perubahan nyata pada kode jika tugas meminta implementasi. PR memuat scope, bukti tes yang benar-benar dijalankan, risiko, gap, dan rollback bila relevan. Perbarui dokumentasi yang terdampak bersama perubahan kode.

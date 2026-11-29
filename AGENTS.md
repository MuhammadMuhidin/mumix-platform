# MUMIX Platform

- Pertahankan root, lockfile, build context, tes, dan aturan lokal masing-masing produk di `apps/landing`, `apps/wedding`, dan `apps/cash`. Baca petunjuk produk sebelum perubahan.
- Jaga business logic, business process, UI, API, autentikasi, skema dan histori migrasi sumber selama konsolidasi. Dokumentasikan dan pisahkan temuan aplikasi yang sudah ada. Perbaikan sumber memerlukan persetujuan tersendiri.
- Pertahankan identitas Compose, batas jaringan, volume, state operator, credential, database dan sesi per produk. Operasi server harus menunjuk produk eksplisit. Jangan deploy production tanpa persetujuan, melakukan prune global atau menghapus volume.
- Buat PR per fase dengan bukti baseline, pengujian, gap dan rollback. Import sejarah membutuhkan merge commit agar ancestry sumber dapat diverifikasi.

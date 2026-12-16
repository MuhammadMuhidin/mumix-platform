# MUMIX Platform — aturan engineering

- Baca kode, konfigurasi dan aturan produk yang terdampak sebelum bekerja. Pertahankan direktori, lockfile, build context dan tes masing-masing produk di `apps/landing`, `apps/cash`, `apps/order`, `apps/booking`, `apps/kos`, `apps/laundry`, `apps/absen`.
- Kode, skema, migrasi database dan tes terkini adalah sumber fakta implementasi. Dokumen menjelaskan keadaan aktual, perintah yang tersedia, kontrak bisnis/security yang berlaku, serta batas yang belum diverifikasi. Jika kontrak berbeda dengan kode, laporkan; jangan diam-diam mengubah aturan bisnis atau keamanan.
- Hindari laporan fase, changelog manual, riwayat migrasi repository, rencana spekulatif dan duplikasi dokumentasi. Riwayat kerja berada di Git/PR; hasil verifikasi melekat pada revisi yang diuji. Pertahankan atribusi, keputusan keamanan, acceptance criteria dan runbook yang masih diperlukan.
- Identitas publik produk: Kas, Resto, Reservasi, Kos, Laundry dan Absen. Nama publik tidak mengubah ID teknis, domain aktif atau state operator tanpa migrasi yang disetujui. Katalog publik hanya memuat produk yang benar-benar tersedia; jangan membuat CTA atau klaim kapabilitas untuk produk belum terimplementasi.
- Jaga isolasi data, database, sesi, credential, network, volume, state operator dan identitas Compose per produk. Jangan mengubah logic, UI, API atau skema di luar scope yang disetujui.
- Operasi server harus menunjuk produk eksplisit. Dilarang deploy/merge tanpa persetujuan, prune global, menghapus volume, atau mengubah migrasi database yang telah diterapkan.
- Implementasi Kos, Laundry dan Absen wajib mengikuti [40 keputusan bisnis yang disetujui](PRODUCTS.md).
- Standardisasi kontrak lintas produk sebelum menambah implementasi: satu sumber kebenaran untuk perilaku yang sama, adapter hanya untuk perbedaan domain yang nyata. Jangan membuat solusi case-by-case, placeholder, status sukses palsu, atau kapabilitas separuh jadi yang dianggap production-ready.
- Kas (`apps/cash`) menjadi acuan kontrak keamanan database untuk semua produk yang memiliki database; implementasikan isolasi tenant dan batas role sesuai domain, dengan pengujian PostgreSQL nyata. Tidak ada bypass runtime untuk mengejar konsistensi semu.
- Pertahankan antarmuka Makefile dan workflow operasional existing. Jangan menambah target, dependency, service, atau konfigurasi operator baru tanpa kebutuhan yang terverifikasi dan persetujuan eksplisit.
- Utamakan perubahan nyata pada kode jika tugas meminta implementasi. PR memuat scope, bukti tes yang benar-benar dijalankan, risiko, gap, dan rollback bila relevan. Perbarui dokumentasi yang terdampak bersama perubahan kode.

## Anti-AI-slop (wajib untuk seluruh produk MUMIX)

- Utamakan kebutuhan pengguna, konteks bisnis, dan alur yang benar. Jangan menambah fitur, komponen, dekorasi, teks, atau dependensi hanya agar perubahan terlihat besar.
- UI harus disengaja, ringkas, mudah dipindai, responsif, dan konsisten dengan identitas produk. Hindari template generik, kartu bertumpuk tanpa fungsi, gradien/efek berlebihan, navigasi redundan, label ambigu, serta data atau aksi palsu. Tampilkan hanya aksi yang relevan; bedakan status, nilai historis, dan kewajiban aktif.
- Kode harus sederhana, terbaca, teruji, mengikuti pola yang sudah ada, serta memiliki batas tanggung jawab jelas. Hindari abstraksi prematur, fallback yang menyembunyikan bug, duplikasi, dead code, perubahan lintas produk tanpa persetujuan, dan refactor yang tidak terkait.
- Tinjau alur nyata, aksesibilitas, keadaan kosong/loading/error, dan mobile/desktop. Jangan mengklaim desain, tes, atau production readiness sudah lolos bila belum diverifikasi. Laporkan gap yang nyata dan pertahankan kontrak keamanan serta bisnis.
- Pertahankan satu README per produk dan AGENTS khusus jika perlu. Gabungkan aturan yang sama, jangan membuat dokumen fase/status; pertahankan invariant, atribusi, runbook dan acceptance criteria. Status rilis harus merujuk bukti revisi, bukan klaim permanen.

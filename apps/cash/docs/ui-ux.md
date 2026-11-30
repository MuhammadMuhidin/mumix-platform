# UI/UX

Brand MUMIX CASH, bahasa Indonesia, mobile-first, desktop nyaman. Desain original generik untuk bendahara, tidak membawa identitas Amarta. Jangan memunculkan data nyata sebagai demo, harga fiktif atau klaim fitur belum tersedia. Gunakan konfigurasi admin untuk paket dan WA CTA. Tampilan minimal, fokus ke angka, status, aksi yang jelas, accessible.

## Halaman
- Landing: value proposition transparansi, fitur inti, paket aktif dari DB (urut harga total naik), deskripsi publik yang dapat diubah admin (maksimal 200 karakter; jika kosong atau hanya spasi, deskripsi tidak ditampilkan), harga pembanding dicoret dan hemat terhadap paket 30 hari jika tersedia, ekuivalen bulanan untuk periode standar, detail fitur dan CTA bersama design-system, cara pesan WA, FAQ, login. Tidak ada signup mandiri atau checkout otomatis.
- Login: label jelas, error generic, keyboard friendly, loading dan disabled submit; reset melalui admin sesuai alur aman.
- Admin: Ringkasan, Pelanggan, Paket (daftar diurutkan berdasarkan harga total sebelum paginasi), Langganan, Monitoring, Pengaturan. Tidak ada transaksi privat pelanggan. Buat akun, aktivasi/perpanjangan, suspend/reset dengan konfirmasi dan audit.
- Customer: Ringkasan, Cashflow, Anggota, Iuran, Pembayaran (termasuk Verifikasi), Laporan, Aktivitas, Transparansi, Pengaturan. Ringkasan saldo, pemasukan/pengeluaran, tunggakan, status masa aktif. Jangan sediakan field edit saldo.
- Transparansi /member/[slug]: identitas kas, periode, saldo dan ringkasan, transaksi publik, status iuran agregat, optional proof submission dengan token valid, public report hanya jika enabled. Preview sebagai pengunjung dengan DTO identik; jangan expose draft melalui public route.
- Expired: status dan CTA perpanjangan, read-only private dan export; publik generik tidak tersedia. Suspended: pesan generik tanpa data privat. Not found, empty, loading, retry dan error states konsisten.

## Detail interaksi
Slug live preview, server availability check tidak dianggap reservasi, validasi submit authoritative; confirm publikasi menjelaskan slug permanen dan data publik. Toggle visibility default off untuk identitas anggota; preview dampak sebelum save. Konfirmasi reversal dan approval menampilkan nominal, periode, anggota, alasan, konsekuensi; submit idempotency dan disabled saat proses. Jangan melakukan optimistic update pada saldo. Toast tidak menutupi navigasi atau menyebabkan scroll jump; focus management dialog; loading skeleton; mobile no horizontal overflow kecuali tabel terkontrol. Filter/search/pagination server-side; export memakai filter yang sama dan jelas mode publik/privat.

## Aksesibilitas
Target WCAG 2.2 AA untuk alur inti: semantic headings, label input, focus visible, keyboard, screen-reader status/error, contrast, touch target, reduced motion. Warna bukan satu-satunya penanda status. Format IDR dan tanggal lokal konsisten, angka negatif jelas. Uji viewport 390x844 dan 1440x900, slow network dan error; tidak ada visual claim sebelum screenshot/inspection.

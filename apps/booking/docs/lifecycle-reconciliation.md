# Rekonsiliasi siklus reservasi
- Node menjalankan sweep saat startup dan 60 detik setelah sweep sebelumnya. Lock tenant menyelaraskan petugas dan sistem. Tidak menambah container, database, atau produk lain.
- No-show hanya setelah jadwal berakhir tanpa check-in dan tanpa pengajuan/bukti pending. Refund adalah kewajiban, bukan transfer otomatis. Reservasi lama yang terkonfirmasi juga diproses.
- Selesai otomatis opt-in per layanan, tersimpan dalam snapshot; layanan lama tetap manual.
- Tenggat verifikasi/persetujuan adalah target tindak lanjut, bukan penolakan otomatis terhadap dana. Rekonsiliasi reservasi gagal setelah tenggat/jadwal melalui konfirmasi petugas, bukti pending harus diselesaikan dulu.
- Antrean Perlu tindakan lintas tanggal menampilkan 50 terawal per kategori. Kalender mengambil maksimal 2.000; filter bila lebih banyak.
- Durasi kehadiran tercatat dihitung dari check-in hingga selesai/waktu saat ini, dibatasi interval jadwal; bukan sensor penggunaan fasilitas.
- Jalankan build, lint, unit, database integration, E2E, restart dan recovery sebelum deploy. Periksa log booking_reconcile_success dan alarm operasional jika tidak ada keberhasilan dalam beberapa siklus.

- Booking tidak lagi mencatat penerimaan transfer terlambat, ganda, atau salah transfer sebagai transaksi baru setelah reservasi berstatus akhir. Dana di luar tagihan diselesaikan langsung oleh pengelola di luar Booking. Riwayat penerimaan tambahan, dokumen, laporan dan kewajiban pengembalian yang sudah tercatat tetap tersedia; retry idempoten lama tetap dapat dibaca tanpa menciptakan transaksi baru. Rekonsiliasi siklus reservasi (no-show, kedaluwarsa, selesai) tetap berjalan.

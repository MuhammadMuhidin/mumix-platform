# Pemeliharaan siklus reservasi (Booking-first)

- Sweep Node saat startup dan 60 detik setelah sweep sebelumnya menggunakan lock tenant; tanpa container baru.
- Reservasi baru (flowVersion 2) yang belum dikonfirmasi saat jadwal dimulai menjadi kedaluwarsa dan slot dilepas. Bukti pending tidak dihapus, tetap bisa diterima/ditolak tanpa mengaktifkan kembali reservasi. Penerimaan bukti untuk jadwal yang sudah ditutup mencatat kewajiban refund.
- Dana dikembalikan di luar Booking. Operator menandai sudah dikembalikan setelah dana benar-benar keluar; sistem mencatat ledger/audit idempoten. Tidak ada transfer otomatis. Bukti dan rekening refund lama tetap kompatibel.
- No-show otomatis setelah jadwal berakhir tanpa check-in dan tanpa konflik pengajuan/bukti. Selesai otomatis bila snapshot mengizinkan, sudah check-in dan pembayaran lunas/gratis. Refund pending bukan penghalang penyelesaian layanan.
- Antrean operasional dikelompokkan menjadi konfirmasi, kedatangan dan pengecualian; tindak lanjut pembayaran dapat dicari melalui filter. Histori internal dan aturan snapshot lama tetap tersedia.
- Dana di luar tagihan seperti transfer ganda/salah transfer diselesaikan langsung oleh pengelola. Tidak ada transaksi penerimaan tambahan baru; histori dan retry idempoten lama tetap dapat dibaca.
- Durasi kehadiran dihitung dari check-in hingga selesai/waktu saat ini, dibatasi interval jadwal, bukan sensor penggunaan fasilitas.
- Sebelum deploy, jalankan build, lint, unit, database integration, E2E, restart dan recovery melalui release gate Booking. Pantau log booking_reconcile_success.

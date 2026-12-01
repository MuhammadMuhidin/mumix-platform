# Kontrak bisnis Mumix Order
Produk pemesanan melalui QR meja dengan pembayaran langsung ke kasir. Satu outlet per pelanggan; pesanan masing-masing pengunjung independen. Ketentuan disetujui pemilik:
1. Satu outlet, satu akun pemilik, satu langganan; tidak ada multi-cabang.
2. Akun kasir individual dibuat/reset/dinonaktifkan pemilik; pemilik boleh menjadi kasir; audit identitas transaksi.
3. Kategori dinamis, menu dengan foto/deskripsi opsional, variasi dan tambahan opsional, catatan.
4. Pengunjung hanya mengubah keranjang; pemilik/kasir mengubah order pending dengan audit dan tanpa harga manual.
5. Metode pembayaran dinamis tunai/nontunai; tunai default dapat nonaktif; satu metode per transaksi, verifikasi manual, kembalian tunai otomatis.
6. Pajak dan biaya layanan opsional default mati; total final terlihat sebelum order, rincian pada struk, snapshot konfigurasi. Dasar pajak/rule pembulatan harus ditentukan eksplisit; tarif mengikuti kebijakan outlet dan aturan setempat.
7. QR permanen per meja, nama bebas, aktif/nonaktif, unduh/cetak, rotasi token; tanpa sesi meja.
8. Kasir/pemilik boleh buat order meja atau takeaway; jalur QR dan CASHIER memakai kalkulasi yang sama.
9. Lunas final; kasir wajib konfirmasi rincian/ketersediaan sebelum menerima uang; tidak ada refund; pengembalian luar sistem tidak mengoreksi laporan.
10. Pending kedaluwarsa otomatis, default 30 menit dapat diatur; batal/expired tidak dapat dibayar kembali; simpan histori.
11. Jadwal mingguan, lintas tengah malam dan 24 jam, penutupan sementara pemilik/kasir; hanya pemilik mengatur jadwal; menu QR masih bisa dilihat ketika tutup, order lama tetap dapat dibayar selama valid.
12. Ketersediaan menu/variasi/tambahan manual oleh kasir/pemilik; menu habis tetap terlihat; hanya pemilik kelola harga/menu/arsip; validasi saat order dan sebelum pembayaran; tanpa inventaris.
13. Semua fitur untuk semua paket; admin menentukan harga jual, durasi, deskripsi tanpa fallback, harga normal opsional yang lebih besar dari harga jual, serta maksimal satu paket unggulan aktif. Harga coret, penghematan dan estimasi bulanan hanya presentasi langganan; aktivasi/perpanjangan tetap memakai snapshot harga jual. Pembayaran langganan manual; batas teknis keamanan.
14. Expired: pemilik akses histori dan ekspor/cetak ulang read-only; kasir dan operasional serta katalog berhenti; pending ditutup, tidak hidup lagi setelah renewal; pengingat H-7/3/1; QR tetap berlaku; pesan publik netral.
15. Struk dan tiket dapur opsional setelah lunas; tiket tanpa harga; tanpa akun/status dapur.
16. Laporan transaksi PAID, subtotal/pajak/layanan/total terpisah; periode, kasir, metode; tren, menu terlaris, jam teramai; Excel; kasir hanya histori sendiri; tanpa akuntansi.
17. UI seragam MUMIX; nama, alamat, kontak outlet; tanpa logo/tema/warna custom.
18. Nomor urut harian per outlet dengan zona waktu lokal; dari 001, tidak didaur ulang, ID permanen terpisah; atomik PostgreSQL.
19. Cetak via browser thermal 58/80mm, ukuran default configurable; struk digital, cetak ulang tidak menciptakan transaksi; gagal cetak tidak membatalkan pembayaran.
20. Tanpa diskon, voucher, promosi, loyalitas.
21. Tanpa shift kasir dan rekonsiliasi laci.
22. Nama panggilan opsional; tanpa login/email/WA pengunjung; token status/struk aman, bukan nomor antrean.
23. Polling 5 detik; notifikasi visual dan suara opsional setelah interaksi browser; cari nomor/meja/nama; antrean bersama, histori per kasir.
24. Data katalog yang belum digunakan dapat dihapus; yang pernah dipakai diarsipkan; histori snapshot tidak berubah.
25. Admin MUMIX hanya akun, paket, langganan; tidak akses menu, rincian maupun nominal penjualan.
26. Slug dibuat admin, permanen, unik, reserved names, tidak dialokasikan ulang; keamanan berdasarkan tenant ID.
27. Katalog hanya melalui QR meja yang valid; tidak ada katalog publik terpisah, delivery atau order dari rumah.
28. Keranjang localStorage per outlet/meja, kedaluwarsa 24 jam; validasi server; kosongkan setelah sukses; arahkan langsung ke halaman status/struk bertoken tanpa menyimpan tautan pesanan terakhir atau menampilkannya di katalog QR.
29. Akun dan langganan dibuat atomik setelah pembayaran langganan; password sementara, wajib diganti saat pertama login; renewal aktif menambah dari akhir sebelumnya, expired dari aktivasi baru; histori permanen; tanpa trial.
30. Lock pembayaran sementara atomik, hanya pemegang lock dapat konfirmasi; pelepasan hanya sebelum uang diterima, lease terbatas dan pemeriksaan ketika ditinggalkan; idempotent; jangan menerima pembayaran lagi tanpa rekonsiliasi jika koneksi putus.

## Siklus kata sandi akun

- Akun pelanggan/pemilik baru dan akun yang direset menggunakan kata sandi sementara yang berlaku 24 jam. Server membuatnya dengan CSPRNG 32 byte (64 karakter hex), hanya mengirim hasil penerbitan setelah transaksi berhasil, dan menyimpan hash Argon2id. Formulir provisioning tidak menerima kata sandi pilihan operator. Admin platform yang dikelola melalui CLI tetap menggunakan jalur bootstrap/reset operator yang terpisah. Pada Order, aturan juga berlaku untuk kasir; pada Booking, untuk staf.
- Login pertama setelah pembuatan/reset membatasi sesi sampai kata sandi pribadi dibuat. Tidak perlu memasukkan ulang kata sandi sementara. Kata sandi baru harus 15–128 karakter, berbeda dari sebelumnya, dan dikonfirmasi.
- Perubahan mandiri pada akun aktif membutuhkan kata sandi saat ini dan konfirmasi kata sandi baru. Menu Ganti kata sandi tersedia dari akun. Reset/perubahan mencabut sesi lama dan dicatat dalam audit; kredensial tidak dicatat dalam log.
- Akun aktif lama tidak dipaksa mengganti kata sandi melalui migrasi. Kata sandi disimpan sebagai hash, bukan plaintext. Autentikasi dan data tiap produk tetap independen.
- Akun yang masih menunggu penggantian kata sandi pada saat migrasi mendapat tenggat 24 jam dari migrasi.

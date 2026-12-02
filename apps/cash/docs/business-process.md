# Proses bisnis dan batas produk

## BP-01 Role dan kepemilikan
| Aktor | Wewenang | Larangan |
|---|---|---|
| ADMIN MUMIX | Akun, paket, masa aktif, aktivasi/suspensi, reset kredensial, monitoring operasional | Membaca data privat, impersonasi, membuat/mengubah ledger pelanggan |
| CUSTOMER | Bendahara: identitas kas, anggota, kategori, saldo awal, transaksi, iuran, pembayaran, verifikasi, laporan, transparansi | Akses kas lain, role/admin, mengatur entitlement sendiri |
| Pengunjung | Baca DTO publik, kirim bukti jika diaktifkan | Login sebagai anggota, baca file privat, posting uang |

Hanya ADMIN dan CUSTOMER adalah role akun. Anggota merupakan record bisnis, bukan akun. Baseline satu CUSTOMER memiliki satu tenant/kas; jangan gunakan slug sebagai primary key. Tidak ada B2B2C atau reseller. Admin aplikasi dan operator infrastruktur adalah trust boundary yang berbeda; akses operator DB wajib dibatasi dan diaudit.

## BP-02 Onboarding dan langganan
Landing -> pilih paket -> pesan WhatsApp admin (nomor konfigurasi) -> verifikasi pembayaran langganan manual -> ADMIN buat akun dan tenant secara atomik, beri akses onboarding aman -> CUSTOMER login -> atur kas -> publikasikan portal.
Tidak ada self-registration. Tidak kirim password permanen melalui chat; gunakan kata sandi sementara yang dibuat server, paksa ganti password, revoke session ketika reset. Bootstrap ADMIN melalui mekanisme one-time terkontrol, tanpa default password.

Akun: ACTIVE/SUSPENDED; tenant portal: DRAFT/PUBLISHED/ARCHIVED; entitlement: PENDING/ACTIVE/EXPIRED/REVOKED (efektif berdasarkan waktu server). Pisahkan state ini; jangan campur masa aktif dengan slug. Paket/masa aktif ditentukan admin, tanpa harga hardcoded. Catat event aktivasi, perpanjangan, pencabutan dan aktor. Pembayaran langganan MUMIX tidak boleh masuk ledger kas pelanggan.
- Draft: CUSTOMER aktif boleh konfigurasi dan mencatat transaksi; portal tidak publik.
- PUBLISHED + entitlement aktif + akun aktif: portal dapat dibuka sesuai setting publik.
- EXPIRED: default aman yang diusulkan, akses privat pelanggan read-only dan export; portal dan upload publik nonaktif; slug tetap dimiliki. Perpanjangan memulihkan akses bila akun aktif dan portal published. Tidak mengubah histori.
- SUSPENDED/REVOKED: blok mutasi dan akses publik; akun suspended tidak boleh login, sesi dicabut. Pemulihan melalui admin. Export saat suspended hanya lewat kebijakan yang disetujui, bukan bypass.
- ARCHIVED: portal off; histori disimpan, slug tidak dialokasikan ulang. Tidak ada delete tenant otomatis karena expiry.

## BP-03 Cashflow
Saldo = jumlah pemasukan posted - jumlah pengeluaran posted, termasuk saldo awal yang direkam sebagai entri berjenis opening, dan reversal. Nilai uang integer rupiah positif, direction menentukan tanda. Catat tanggal efektif, waktu sistem, kategori, deskripsi, aktor, referensi dan lampiran opsional. Saldo awal maksimal satu entri per kas, default nol, koreksi melalui reversal. Kas boleh defisit dengan peringatan (default usulan, bukan saldo rekening bank).
Transaksi posted tidak diedit atau dihapus; koreksi = reversal penuh yang tertaut ke original, lalu transaksi pengganti bila perlu. Satu reversal per original; reversal tidak direversal lagi. Semua mutasi atomik dan idempotent; tidak menyimpan saldo yang bisa diedit.

## BP-04 Anggota, iuran dan tagihan
Anggota: kode unik per tenant, nama, tanggal bergabung, status aktif/nonaktif; field privat seperlunya. Tidak ada house/trash hardcoded. Jenis iuran configurable, sekali bayar atau bulanan pada baseline; nominal IDR dan tanggal berlaku. Tagihan dibuat berdasarkan jadwal dan keanggotaan pada tanggal jatuh tempo. Tarif baru tidak mengubah snapshot tagihan lama. Saat tanggal nonaktif ditetapkan, tagihan belum lunas di luar masa keanggotaan dibatalkan dan akses pengiriman buktinya ditutup.
Tagihan berstatus unpaid, paid, atau void. Jatuh tempo menentukan status overdue. Pembayaran parsial ditunda untuk baseline. Balikkan pembayaran sebelum membatalkan tagihan yang sudah lunas. Bendahara dapat menerbitkan tagihan pengganti secara eksplisit untuk anggota yang memenuhi syarat pada tanggal jatuh tempo, dengan tarif yang berlaku pada tanggal tersebut. Tagihan lama tetap tercatat sebagai void dan hanya satu tagihan per anggota, jenis iuran, dan periode yang dapat berlaku. Pembuatan tagihan reguler melewati periode yang sudah tercatat, termasuk tagihan void.

## BP-05 Pembayaran dan bukti
Pembayaran manual (tunai/transfer) atau hasil review bukti. Satu payment dapat mengalokasikan nominal penuh ke beberapa tagihan dari anggota dan tenant sama; pencatatan massal membentuk payment terpisah per anggota secara atomik; total alokasi = total bayar; satu pemasukan ledger per payment. Tidak ada wallet/deposit saldo bebas. Booking mencatat reservasi tagihan mendatang, tidak menambah saldo sebelum dana diterima; pembayaran periode depan menambah saldo pada tanggal penerimaan aktual, bukan bulan tagihan. Tunggakan memakai tagihan yang belum lunas dan sudah jatuh tempo, bukan sekadar selisih bulan.
Bukti publik bersifat opsional. Pengiriman mandiri (satu opt-in, default OFF) memungkinkan pencarian tagihan melalui kode anggota yang sudah dikenal dan satu bukti untuk maksimal 50 tagihan anggota yang sama. Tidak ada penerbitan kode unggah. Portal lama yang belum menyetujui pencarian tagihan tetap tertutup sampai bendahara mengaktifkan fitur; bukti historis tidak dihapus. Kode anggota adalah pengenal, bukan autentikasi; nama/status/kuitansi hanya dipublikasikan setelah izin dan pengaturan terpisah. Pengunjung mengirim bukti -> PENDING -> CUSTOMER approve/reject. Approval hanya setelah verifikasi dana nyata, atomik dengan payment, allocations dan ledger; rejection tidak menambah saldo. Retry/concurrent approve tidak boleh posting dua kali; bukti konflik dilaporkan dan tidak otomatis di-approve. Reversal payment atomik membalik ledger dan membuka kembali tagihan yang masih memenuhi masa keanggotaan pada tanggal jatuh tempo. Tagihan di luar masa keanggotaan menjadi void dan bukti tetap tercatat sebagai riwayat.

## BP-06 Transparansi, slug, laporan
Pelanggan memilih slug dan preview sebelum publikasi. Format ASCII lowercase, 3–50, satu hyphen sebagai pemisah, unique global, reserved system names. Slug dikunci setelah publikasi dan tidak pernah diberikan ke kas lain. URL /member/[slug]. Portal opt-in dengan public DTO allowlist, noindex default, status publik dan entitlement diperiksa di setiap endpoint. Nama/status anggota tidak terbuka default; publikasi identitas perlu keputusan eksplisit pemilik kas dan dasar pemrosesan yang sesuai. Bukti transfer asli, kontak, audit internal selalu privat. Laporan privat PDF/CSV (format Excel-compatible) dan laporan publik hanya dari DTO terizinkan. Filter tanggal/periode konsisten, saldo awal/akhir dan reversal jelas.

## BP-07 Di luar baseline
Approval bertingkat, iuran sampah khusus, timeline, pengaduan, Telegram/WAHA, akun anggota, multi-kas per akun, payment gateway, multi-currency, akuntansi double-entry penuh, cicilan/partial payment, impor data riil Kas Amarta.

## Keputusan terbuka untuk pemilik
Usulan yang dipakai sementara: satu kas per akun, pemesanan WA/aktivasi manual, expired read-only privat dan portal off, defisit diperbolehkan, full settlement per tagihan, publikasi nama opt-in, PDF + CSV. Konfirmasi sebelum production: paket/harga/durasi, kebijakan retensi/penghapusan/ekspor akun suspended, batas storage, kebijakan publikasi data pribadi, RPO/RTO, domain/DNS dan MFA admin (target production). Jangan mengarang nilai komersial atau melakukan pemrosesan data asli sebelum keputusan terkait disetujui.

### Persetujuan untuk rilis produksi

| Keputusan | Pemilik keputusan | Bukti yang masih dibutuhkan |
|---|---|---|
| Harga, durasi dan isi paket | Pemilik produk | Daftar paket dan persetujuan penawaran |
| Retensi DB, file, audit, backup serta hak ekspor/hapus saat suspended | Pemilik produk dan penanggung jawab privasi | Privacy notice, dasar pemrosesan, jadwal retensi dan alur permintaan pengguna |
| Kuota storage dan tindakan saat penuh | Produk dan operasi | Angka per paket, kapasitas VPS terukur dan perilaku upload saat batas tercapai |
| RPO/RTO dan jadwal backup | Pemilik layanan dan DBA | Toleransi kehilangan data/downtime, penanggung jawab on-call dan hasil drill sesuai skala nyata |
| DNS/TLS cash.mumix.biz.id | Pengelola DNS dan ingress | A/AAAA, penanggung jawab sertifikat, rencana cutover dan validasi eksternal |
| MFA admin | Pemilik keamanan | Faktor, enrollment, recovery dan persetujuan kebijakan. Implementasi MFA admin masih terbuka |
| Penyedia penyimpanan privat | Pemilik keamanan dan operasi | Pilihan build MinIO dengan dukungan serta perbaikan advisory, verifikasi lisensi dan kompatibilitas S3 |
| Review rilis | Reviewer independen | Pemeriksaan privilege, integritas finansial, restore, rekomendasi ASVS dan persetujuan gate |

Belum ada persetujuan pemilik yang direkam untuk keputusan dalam tabel.

## Siklus kata sandi akun

- Akun pelanggan/pemilik baru dan akun yang direset menggunakan kata sandi sementara yang berlaku 24 jam. Server membuatnya dengan CSPRNG 32 byte (64 karakter hex), hanya mengirim hasil penerbitan setelah transaksi berhasil, dan menyimpan hash Argon2id. Formulir provisioning tidak menerima kata sandi pilihan operator. Admin platform yang dikelola melalui CLI tetap menggunakan jalur bootstrap/reset operator yang terpisah. Pada Order, aturan juga berlaku untuk kasir; pada Booking, untuk staf.
- Login pertama setelah pembuatan/reset membatasi sesi sampai kata sandi pribadi dibuat. Tidak perlu memasukkan ulang kata sandi sementara. Kata sandi baru harus 15–128 karakter, berbeda dari sebelumnya, dan dikonfirmasi.
- Perubahan mandiri pada akun aktif membutuhkan kata sandi saat ini dan konfirmasi kata sandi baru. Menu Ganti kata sandi tersedia dari akun. Reset/perubahan mencabut sesi lama dan dicatat dalam audit; kredensial tidak dicatat dalam log.
- Akun aktif lama tidak dipaksa mengganti kata sandi melalui migrasi. Kata sandi disimpan sebagai hash, bukan plaintext. Autentikasi dan data tiap produk tetap independen.
- Satu formulir login email dan kata sandi untuk semua akun. Kode aktivasi lama dihentikan; sebelum rilis, periksa akun aktif tanpa hash dan terbitkan ulang kata sandi sementara pelanggan atau reset kata sandi admin melalui operator. Lihat README untuk langkah transisi.

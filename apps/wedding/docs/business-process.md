# Aturan Bisnis — Wedding Invitation Store (B2C)

## Peran dan akses

| Aktor | Boleh | Tidak boleh |
| --- | --- | --- |
| Pengunjung | Melihat koleksi, keranjang lokal, checkout `wa.me`, membaca undangan `LIVE`, mengirim RSVP/ucapan. | Mengakses panel Admin/pelanggan atau undangan `ASSIGNED`/`EXPIRED`. |
| Pelanggan | Login akun dari Admin; mempunyai banyak pesanan; isi konten/slug dan kelola media saat `ASSIGNED`, review privat, publish, lihat riwayat RSVP/ucapan. | Membuat pesanan/menetapkan tema sendiri, mengubah konten, slug atau media `LIVE`, mengaktifkan ulang `EXPIRED`. |
| Admin | Buat/aktif/nonaktifkan pelanggan, reset sandi, tetapkan tema/pesanan, mengatur harga dan status tema, memantau, Manual Expire. | Mengedit konten/media pelanggan, mengubah pesanan `LIVE`, menonaktifkan tema dengan Draf/LIVE, atau mem-publish undangan pelanggan. |

## Alur B2C

1. **Pengunjung:** pilih tema yang aktif dari registry yang tersedia; nama/kategori/deskripsi/harga berasal dari `ThemePresentation`. Keranjang menyimpan ID tema di browser dan membuang ID yang tidak terdaftar. Checkout membuka `https://wa.me/<ADMIN_WA>?text=...`; **tidak membuat transaksi/pesanan di database**.
2. **Admin:** verifikasi pembayaran secara manual melalui komunikasi WhatsApp, buat akun pelanggan, lalu buat satu atau lebih order dengan `customerId` dan `themeId` valid. Masing-masing order terpisah (`ASSIGNED`), memiliki data, media, dan slug sendiri.
3. **Pelanggan:** masuk `/dashboard`, isi nama kedua mempelai/orang tua, acara, lokasi, cerita, hadiah, media, serta slug unik; simpan dan review dengan data sebenarnya, lalu konfirmasi publikasi setelah data wajib lengkap dan media siap; setelah LIVE seluruh data terkunci. Order yang `LIVE` tidak lagi tampil pada daftar pending Admin. Pelanggan dapat memasukkan nama tamu (1–60 karakter) dan mengonfirmasi pembagian undangan melalui WhatsApp; tautan memakai `?to=` yang dienkode, kontak dipilih di WhatsApp, dan pengiriman tetap manual. Tidak ada penyimpanan nama tamu atau perubahan data undangan akibat pembagian.
4. **Tamu:** buka `/{slug}?to=...`; nilai `to` dibersihkan, dibatasi 60 karakter, dan memakai teks default dari database. RSVP (`HADIR` dengan 1–10 tamu atau `TIDAK_HADIR` dengan 0) dan ucapan disimpan di `invitation-db`; pelanggan dapat melihat ringkasan dan rinciannya.
5. **Admin:** masa aktif produk adalah satu bulan sejak undangan diterbitkan (`LIVE`). Admin mengakhiri masa aktif melalui Manual Expire; penjadwalan kedaluwarsa otomatis belum diimplementasikan. Panel Pantau Undangan menampilkan waktu LIVE, akhir masa aktif satu bulan kalender (tanggal dijepit ke akhir bulan bila diperlukan) dan sisa hari berdasarkan tanggal WIB: hijau H-20 atau lebih, kuning H-19 hingga H-1, merah sejak hari H atau setelah Manual Expire. Badge informatif, bukan perubahan status otomatis. Manual Expire mengunci undangan permanen. Backend public mengembalikan `410 Gone`; frontend menampilkan halaman kedaluwarsa. Edit konten, pengiriman tamu, dan media setelah `EXPIRED` ditolak.

## Status dan konkurensi

| Perubahan | Pelaku | Syarat/akibat |
| --- | --- | --- |
| Baru → `ASSIGNED` | Admin | Akun aktif, `themeId` terdaftar dan aktif pada `order-db.ThemeAvailability` (dicek atomik saat insert; tidak memakai ENV). |
| `ASSIGNED` → `LIVE` | Pelanggan | Konten memenuhi `themeContent`; slug unik/valid; `publishedAt` dicatat; hilang dari pending Admin. |
| `LIVE` → `EXPIRED` | Admin | Manual Expire; hapus cache; tutup akses publik dan seluruh mutasi. |
| `EXPIRED` → — | — | Terminal; memerlukan order baru untuk undangan baru. |

Semua mutasi menggunakan pemeriksaan versi dan transaksi untuk mencegah benturan simpan, publish, expire, dan RSVP. Konflik menghasilkan `409`; kedaluwarsa `410`. Keunikan slug dijamin constraint PostgreSQL; pemeriksaan UI hanya informatif. Nonaktifnya akun pelanggan mencabut sesi, **bukan** otomatis mematikan undangan LIVE.

## Batasan konten, media, dan slug

- Sebelum publish, kedua nama mempelai, keempat nama orang tua, dan detail acara utama wajib lengkap; acara kedua opsional, diabaikan jika semua kolom kosong (termasuk spasi), dan wajib lengkap hanya bila diisi; informasi rekening jika mulai diisi wajib lengkap. Skema aktual: `services/web-frontend/src/themes/contract.ts`.
- Media per order: maksimal **13 foto** JPG/PNG/WebP @ **5 MiB**, **1 MP4** @ **50 MiB**. Reservasi `PENDING` ikut dihitung secara transaksional, sehingga upload paralel tidak melewati kuota. Media terlampir tidak dapat dihapus langsung; penggantian jenis yang sama hanya pada `ASSIGNED` menjaga ID logis serta file lama hingga seluruh varian baru selesai diproses, kemudian menandai file lama `ORPHANED`. Mutasi konten dan media ditolak saat `LIVE` maupun `EXPIRED`; RSVP dan ucapan tetap aktif saat LIVE. Editor membedakan sampul, kedua potret, hingga sepuluh foto galeri dan satu video; foto lama tidak dihapus saat migrasi. Review dashboard hanya dapat diakses pemilik pesanan ASSIGNED, memakai renderer yang sama dengan LIVE dan tidak menyimpan respons tamu. Publikasi memeriksa versi dan revisi media di bawah lock media per order.
- Slug: huruf kecil/angka/tanda hubung tanpa pengulangan, panjang **3–60**, unik di `Invitation.slug`. Daftar reservasi: `admin`, `login`, `register`, `dashboard`, `cart`, `checkout`, `template`, `collections`, `demo`, `api`, `assets`, `static`, `_next`, `health`, `expired`, `404`, `500`, `robots.txt`, `sitemap.xml`.
- Redis menyimpan satu payload per `inv:{slug}`, terlepas dari `?to=` atau `utm_*`; publikasi dan expiry menginvalidasinya.

## Data vs. tampilan tema

`Invitation.content` (PostgreSQL `invitation-db`) adalah sumber data pesanan. Semua label, judul, navigasi, tombol, teks alternatif, metadata/harga koleksi, serta demo (`demoContent`, `demoMedia`, `demoWishes`) berasal dari `ThemePresentation` per `themeId`. **Tema hanya mengatur UI/UX, CSS, dan animasi secara terisolasi:** tidak boleh membuat teks/label/fallback hardcode maupun menduplikasi bisnis, akses, RSVP, atau lifecycle. Demo tidak menulis RSVP/ucapan produksi. Tema baru memerlukan registry frontend dan migrasi kedua database (`ThemePresentation`, `ThemeAvailability`) sebelum ditayangkan. Status awal nonaktif, tanpa perubahan ENV.

## Pengelolaan data tema oleh Admin

- Menu `/admin?panel=data-tema` mengatur `price` (harga tampil) dan `originalPrice` (harga coret) melalui invitation-service. Validasi API dan constraint database mewajibkan `originalPrice > price >= 0`. Update menggunakan `expectedVersion`.
- Status aktif/nonaktif berada di `order-db.ThemeAvailability`. Transaksi penetapan pesanan memegang `FOR SHARE` pada tema, sedangkan penonaktifan memegang `FOR UPDATE` serta memblokir bila terdapat pesanan Draf (`ASSIGNED`) atau LIVE. Operasi ini serial dan aman dari race.
- Tema nonaktif tidak tampil dalam katalog/keranjang atau demo dan tidak menerima pesanan baru, namun undangan LIVE dan riwayat tetap dapat dibaca. Tema baru wajib didaftarkan ke `ThemePresentation` dan `ThemeAvailability` melalui migrasi serta registry frontend; status awal nonaktif dan hanya diaktifkan setelah demo/renderer tervalidasi.
- Harga tampil di katalog adalah harga all-in untuk seluruh fitur selama masa aktif satu bulan, tanpa biaya tambahan. Pembayaran tetap diverifikasi manual melalui WhatsApp. Perubahan harga tidak menagih ulang pesanan yang sudah ada.

- Setiap acara dapat menyimpan `mapsUrl` opsional berupa tautan HTTPS Google Maps. Undangan DEMO/LIVE merender tombol lokasi per acara hanya jika tautan tersedia; label tombol berasal dari `ThemePresentation.labels.mapsButton`.

## Siklus kata sandi akun

- Akun pelanggan/pemilik baru dan akun yang direset menggunakan kata sandi sementara yang berlaku 24 jam. Server membuatnya dengan CSPRNG 32 byte (64 karakter hex), hanya mengirim hasil penerbitan setelah transaksi berhasil, dan menyimpan hash Argon2id. Formulir provisioning tidak menerima kata sandi pilihan operator. Admin platform yang dikelola melalui CLI tetap menggunakan jalur bootstrap/reset operator yang terpisah. Pada Order, aturan juga berlaku untuk kasir; pada Booking, untuk staf.
- Login pertama setelah pembuatan/reset membatasi sesi sampai kata sandi pribadi dibuat. Tidak perlu memasukkan ulang kata sandi sementara. Kata sandi baru harus 15–128 karakter, berbeda dari sebelumnya, dan dikonfirmasi.
- Perubahan mandiri pada akun aktif membutuhkan kata sandi saat ini dan konfirmasi kata sandi baru. Menu Ganti kata sandi tersedia dari akun. Reset/perubahan mencabut sesi lama dan dicatat dalam audit; kredensial tidak dicatat dalam log.
- Akun aktif lama tidak dipaksa mengganti kata sandi melalui migrasi. Kata sandi disimpan sebagai hash, bukan plaintext. Autentikasi dan data tiap produk tetap independen.

## Pustaka musik

- Admin mengunggah MP3 melalui **Pustaka Musik** (`/admin?panel=musik`), mengisi sumber dan izin penggunaan, lalu mendengarkan draf sebelum mengaktifkannya. Batas unggahan 5 MiB dan lima menit. Media API mengonversi audio dan menyimpan versi hasil olahan di MinIO privat. Katalog berada di `invitation-db` dan menggunakan penyimpanan bersama untuk seluruh tema dan pesanan.
- Di **Data Tema**, Admin bisa menetapkan satu trek aktif untuk DEMO. Pelanggan memilih satu trek aktif dari katalog atau **Tanpa musik** di editor. REVIEW memakai pilihan draf. Publikasi menyimpan versi trek bersama undangan. Draf lama tanpa musik tetap bisa disimpan dan diterbitkan.
- Arsip menghentikan pemilihan baru. Lepaskan trek dari DEMO sebelum mengarsipkannya. Undangan LIVE tetap bisa memutar trek yang diarsipkan. **Blokir pemutaran** menghentikan permintaan audio baru untuk trek yang izinnya dicabut. Katalog mempertahankan versi lama beserta berkasnya.
- Audio dikirim lewat BFF dengan pemeriksaan status per permintaan. Manual Expire menutup akses audio undangan tersebut. Penyimpanan MinIO dan referensi historis tetap tersedia bagi sistem.

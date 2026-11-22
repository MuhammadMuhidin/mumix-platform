# Deploy ke VPS

Siapkan Git, GNU Make, Docker dengan Compose v2, Python 3, dan `flock` dari util-linux.

1. Setelah clone repositori, jalankan `make deploy`. Pada checkout baru, perintah membuat `.env` lalu berhenti agar Anda bisa mengisinya.
2. Isi password database dan MinIO, `ORDER_STATUS_SYNC_TOKEN`, `MEDIA_DELIVERY_TOKEN`, `ADMIN_WA`, serta `ORDER_THEME_IDS`. Gunakan token acak yang berbeda dan pilih nilai produksi untuk semua kredensial contoh.
3. Sebelum deploy, samakan `ORDER_THEME_IDS` dengan registry di `services/web-frontend/src/themes/catalog.ts` (saat ini: `botanical,nocturne,velvet-rose,puspa-jawa,ivory-studio,azura`). Migrasi `ThemePresentation` menyimpan label dan data demo keenam tema di `invitation-db`; jangan lewati migrasi atau halaman demo/live akan gagal memuat presentasi.
4. Jalankan lagi `make deploy` dan masukkan email serta kata sandi Admin saat diminta. Otomasi bisa mengirim `ADMIN_EMAIL` dan `ADMIN_PASSWORD` melalui environment. Jika email sudah terdaftar sebagai Admin aktif, kata sandinya tetap berlaku.
5. Sambungkan reverse proxy ke network `proxy` dan arahkan domain HTTPS ke `http://web-frontend:3000`. Panel Admin berada di `/admin`.

Untuk pembaruan, jalankan `make update` dari branch VPS yang mengikuti branch deployment. Target menjalankan `git pull --ff-only`, membangun image, menerapkan migrasi, lalu mengganti container aplikasi dan menunggu pemeriksaan kesehatan. Migrasi yang gagal menghentikan penggantian container aplikasi. Pertahankan kompatibilitas migrasi dengan aplikasi yang masih berjalan selama pembaruan.


Tema baru harus memiliki folder sendiri untuk renderer, CSS, dan animasi. Sinkronkan ID katalog frontend, `ORDER_THEME_IDS`, dan row `ThemePresentation` via migrasi yang bersifat tambah-data sebelum merilis tema. Validasi sumber label/database dengan halaman `/demo/<themeId>` dan undangan yang sedang LIVE sebelum serta setelah update. Jangan membuat fallback teks hardcode pada renderer.


Metadata katalog—nama, kode, kategori, deskripsi, harga dan contoh kartu—diambil dari `ThemePresentation`, bukan hardcode di frontend. Migrasi harus menyertakan semua kolom ini dan konten demo agar katalog, keranjang, panel Admin, dan dashboard pelanggan tetap bekerja.

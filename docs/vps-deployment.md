# Deploy ke VPS

Siapkan Git, GNU Make, Docker dengan Compose v2, Python 3, dan `flock` dari util-linux.

1. Setelah clone repositori, jalankan `make deploy`. Pada checkout baru, perintah membuat `.env` lalu berhenti agar Anda bisa mengisinya.
2. Isi password database dan MinIO, `ORDER_STATUS_SYNC_TOKEN`, `MEDIA_DELIVERY_TOKEN`, dan `ADMIN_WA`. Gunakan token acak yang berbeda dan pilih nilai produksi untuk semua kredensial contoh.
3. Jalankan lagi `make deploy` dan masukkan email serta kata sandi Admin saat diminta. Otomasi bisa mengirim `ADMIN_EMAIL` dan `ADMIN_PASSWORD` melalui environment. Jika email sudah terdaftar sebagai Admin aktif, kata sandinya tetap berlaku.
4. Sambungkan reverse proxy ke network `proxy` dan arahkan domain HTTPS ke `http://web-frontend:3000`. Panel Admin berada di `/admin`.

Untuk pembaruan, jalankan `make update` dari branch VPS yang mengikuti branch deployment. Target menjalankan `git pull --ff-only`, membangun image, menerapkan migrasi, lalu mengganti container aplikasi dan menunggu pemeriksaan kesehatan. Migrasi yang gagal menghentikan penggantian container aplikasi. Pertahankan kompatibilitas migrasi dengan aplikasi yang masih berjalan selama pembaruan.

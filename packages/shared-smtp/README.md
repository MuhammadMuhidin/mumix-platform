# Shared SMTP

Library fondasi Node.js untuk Wedding, Order, Booking, dan Cash. Tidak menyediakan HTTP server, database, worker, atau UI. Pada revisi fondasi ini belum ada aplikasi yang mengimpor library; jangan deploy sebagai fitur password reset lengkap.

- `issueToken`: token acak 256 bit, hash SHA-256, TTL setup 24 jam/reset 30 menit.
- `sealToken/openToken`: payload antrean AES-256-GCM dengan AAD produk, akun, email, pekerjaan, tujuan dan expiry; kunci 32 byte terpisah per produk. Jangan gunakan password SMTP sebagai kunci.
- `createMailer`: adapter SMTP dengan transport yang diinjeksi, TLS wajib dan nama pengirim per produk. Aplikasi wajib menyediakan library SMTP yang dipin dan diuji. Status accepted bukan jaminan delivery.
- `retryDelay`: 1/5/15 menit setelah kegagalan sementara, maksimum 4 percobaan.

Kontrak integrasi yang wajib dipenuhi sebelum merge: penerbitan token dan outbox atomik di database produk; konsumsi token sekali pakai atomik dengan update hash password dan revokasi sesi; token lama dicabut saat penerbitan baru; hanya akun pelanggan yang diizinkan; jangan mengubah status langganan. Outbox menggunakan claim/lease dan hapus payload rahasia setelah terminal/expiry. SMTP di luar transaksi. Jangan mengulang pengiriman ketika token tidak lagi aktif. Pembatasan per IP/akun, respons publik seragam, URL dari origin tepercaya, no-store dan no-referrer. Jangan log token, URL, body email atau kesalahan mentah SMTP. Email HTML/plain text dan desain produk harus diintegrasikan oleh aplikasi.

Tes fondasi: `node --test packages/shared-smtp/index.test.mjs`. Transport tes tidak menghubungi Gmail.

Referensi: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html ; https://nodemailer.com/smtp .

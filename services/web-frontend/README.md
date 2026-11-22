# Web Frontend

Next.js App Router adalah **satu-satunya ingress publik**. Server Actions/route handler menjadi BFF untuk auth-, order-, invitation-, dan media-service pada jaringan internal. Sesi di cookie `HttpOnly`; keranjang menyimpan ID tema lokal dan checkout membuka WhatsApp.

**Konfigurasi:** `ADMIN_WA` angka internasional tanpa `+`; `MEDIA_DELIVERY_TOKEN` sama dengan invitation/media-service. Untuk rate limit tamu di belakang proxy, gunakan `TRUST_INGRESS_REAL_IP` hanya jika ingress menimpa `X-Real-IP`, lalu tetapkan `INVITATION_TRUST_PROXY` ke alamat/CIDR BFF tepercaya.

**Tema:** registry `src/themes` hanya mendaftarkan ID/kontrak; `import()` memuat renderer terpilih. Tiap `src/themes/<themeId>/` mandiri dalam layout/UI/UX, CSS, dekorasi, motion, dan interaksi. Semua data undangan (`Invitation.content`), label, metadata/harga katalog, dan demo (`ThemePresentation`) dibaca melalui invitation-service; **jangan hardcode teks atau data contoh di renderer**. Untuk tema baru, daftarkan renderer serta `ThemePresentation` dan `ThemeAvailability` lewat migrasi. Tema baru nonaktif hingga admin mengaktifkan setelah demo diuji; ID tema tidak perlu diatur melalui ENV. Lihat [AGENTS.md](../../AGENTS.md) dan [E2E](../../tests/e2e/README.md).

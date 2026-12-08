# Mumix Shared Scanner

Satu ClamAV/FreshClam untuk produksi Wedding, Order, Booking dan Cash. Landing tidak menerima upload. Tidak ada port host, mount database aplikasi, socket Docker atau akses NPM. Hanya backend Wedding dan frontend server Order/Booking/Cash yang bergabung ke jaringan internal `mumix-scanner`. Jaringan update terpisah diperlukan FreshClam. ClamD TCP tidak memiliki autentikasi/enkripsi; semua anggota jaringan ini harus dipercaya, dan anggota tetap dapat berkomunikasi satu sama lain. Jangan sambungkan container lain. Perintah SHUTDOWN melalui protokol ClamD dinonaktifkan; reload signature tetap tersedia untuk FreshClam.

## Operasi dan cutover

1. Setelah PR lulus CI, merge dan pull revisi. Sebelum mengubah aplikasi, periksa kapasitas Docker (4 GiB limit awal, 1.5 CPU). Jalankan `make scanner-deploy`, lalu `make scanner-verify` dari root. Override `MUMIX_SCANNER_CPUS` dan `MUMIX_SCANNER_MEMORY` hanya melalui environment operator yang disetujui. Untuk memeriksa status/log, gunakan `make scanner-status` atau `make scanner-logs`.
2. Pertahankan scanner Cash/Booking lama selama rollout. Jalankan update per produk satu per satu, verifikasi aplikasi dan uji upload valid. Perubahan ini tidak mengubah database engine, data, password, atau volume aplikasi; guard cutover PostgreSQL/MinIO dari PR sebelumnya tetap berlaku. Jangan melewati guard tersebut jika image engine produksi masih berbeda.
3. Verifikasi koneksi scanner dari masing-masing container runtime dengan fixture sintetis (bukan file pelanggan):
   ```bash
   for service in wedding-backend order-frontend booking-frontend cash-frontend; do
     docker exec -i "$service" node --input-type=module < infra/scanner/probe.mjs || break
   done
   ```
   Pastikan semuanya lulus, uji download bukti Cash, dan verifikasi kesehatan produk. Hanya setelah itu, hentikan scanner lokal lama apabila masih berjalan. Periksa identitas terlebih dahulu:
   ```bash
   docker inspect -f '{{.Name}} {{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' cash-scanner booking-scanner
   # Jika tepat /cash-scanner cash scanner dan /booking-scanner booking scanner:
   docker stop cash-scanner booking-scanner
   ```
   Jangan menjalankan `docker compose down -v`, `docker volume prune`, atau menghapus volume lama; simpan untuk rollback. Container lama tidak dihapus otomatis. Aplikasi yang memakai rilis lama masih mungkin membutuhkan konfigurasi scanner lokal lama.
4. Pemindaian berjalan fail-closed: file terinfeksi ditolak (422), service unavailable (503). Gangguan scanner tidak menjatuhkan readiness aplikasi; upload dan download bukti Cash tetap menolak akses bila scanner gagal. Sanitasi gambar, batas ukuran, otorisasi dan private storage tetap berlaku. Foto/video Wedding di-scan setelah upload staging privat dan sebelum attachment; musik sebelum transcoding. Jangan melayani staging secara publik.

## CI dan pemeliharaan

Image berasal dari satu Dockerfile, base digest dipin, patch Alpine eksplisit. Empat job CI membangun image yang sama dan memindai dengan Trivy HIGH/CRITICAL. Unit Test menggunakan TCP fixture (clean, infected, truncated, error, unavailable); Integration Test menguji ClamD aktual menggunakan file bersih dan EICAR harmless. Cash/Order/Booking memakai scanner disposable per project; Wedding memakai shared topology di runner disposable. Tidak ada koneksi ke VPS, port publik atau secret produksi. Cash dev memakai loopback khusus 53310 untuk host integration tests.

Dokumentasi resmi: [ClamAV Docker](https://docs.clamav.net/manual/Installing/Docker.html), [ClamD protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html), [Compose merge](https://docs.docker.com/reference/compose-file/merge/), [Compose profiles](https://docs.docker.com/reference/compose-file/profiles/), [Compose networks](https://docs.docker.com/reference/compose-file/networks/). ClamAV merekomendasikan minimum 3 GiB, lebih baik 4 GiB, karena reload signature menggunakan memori tambahan. Pantau OOM, log FreshClam, dan umur signature; healthcheck PING bukan bukti signature terbaru. Saat upgrade scanner, perbarui tag di seluruh deklarasi, jalankan CI, lalu deploy scanner satu kali. Jangan menonaktifkan validasi signature atau melonggarkan security gate untuk meloloskan CI.

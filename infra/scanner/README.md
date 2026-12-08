# Mumix Scanner

Satu ClamAV produksi untuk Cash, Booking, Order, dan Wedding. Landing tidak
memproses unggahan pengguna. Network Docker internal bernama `mumix-scanner`
dibuat dan dimiliki project Compose scanner; service ClamAV mempunyai network
egress terpisah untuk pembaruan signature. Tidak ada port host, mount data
produk, atau akses ke network proxy.

## Rollout bertahap (belum terverifikasi pada VPS)

1. Luluskan CI untuk keempat produk dan shared operations pada revisi ini.
2. Pastikan backup data existing dan image rollback tersedia. Jangan mengganti
   secret, engine database atau volume untuk cutover scanner ini.
3. Dari root repository, jalankan `make scanner-deploy` lalu
   `make scanner-verify`. Default anggaran 1.5 CPU dan 3 GiB RAM; nilai
   `MUMIX_SCANNER_CPUS` dan `MUMIX_SCANNER_MEMORY` dapat diatur oleh operator.
4. Update masing-masing produk sesuai runbook dan uji unggahan valid serta
   penolakan file tidak valid. Cash dan Booking tetap mewajibkan scanner pada
   readiness. Order/Wedding menolak unggahan bila scanner tidak tersedia.
5. Hanya setelah Cash dan Booking telah menggunakan host baru dan terverifikasi,
   hentikan container scanner lama. Periksa dahulu label project/service dan
   jangan hapus volume signature lama sampai rollback dinyatakan tidak perlu:
   ```sh
   docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' cash-scanner booking-scanner
   # Expected: cash scanner; booking scanner.
   docker stop cash-scanner booking-scanner
   ```
   Tidak ada penghapusan volume atau image otomatis. Setelah masa rollback
   berakhir, operator dapat menghapus container lama secara eksplisit.
6. Gunakan `make scanner-status` dan `make scanner-logs` untuk diagnosis.

CI/fixture membangun image scanner yang sama dari Dockerfile ini pada runner
terisolasi, tidak menggunakan scanner VPS. CI menguji respons bersih dan
penolakan EICAR, lalu memindai image dengan Trivy. Base image resmi ClamAV
dipertahankan dengan patch paket eksplisit sampai akses dan kompatibilitas image
Chainguard ClamAV dapat dibuktikan.

## Konsistensi image

`infra/docker/check-shared-images.py` memeriksa bahwa Cash dan Booking berbagi
referensi PostgreSQL 17, MinIO dan runtime glibc; Cash dan Order berbagi referensi
Node Chainguard; serta tiga Compose pengembangan menggunakan sumber build scanner
yang sama. `infra/docker/check-node-bases.py` tetap menjaga keselarasan base Node
Bookworm pada Cash, Booking dan Wedding. Jangan menyamakan image yang berbeda
ABI atau versi mayor hanya untuk menghemat disk.

PostgreSQL 17 dan MinIO lama masih memerlukan remediasi CVE. Jangan mengganti
PostgreSQL dengan Chainguard :latest tanpa memeriksa versi mayor, kompatibilitas
entrypoint, data directory, collation, dan hak akses. MinIO Chainguard memerlukan
verifikasi client mc, policy provisioning, health check, kompatibilitas data,
dan digest yang dapat ditarik. Tidak ada pengecualian Trivy untuk melewati
masalah ini.

Network bersama merupakan trust boundary lintas produk: container yang bergabung
dapat berkomunikasi satu sama lain. Jangan sambungkan database/Redis/storage
atau container yang tidak memerlukan pemindaian. Tidak ada autentikasi bawaan
pada clamd TCP; unggahan berkas tetap harus melalui otorisasi aplikasi.

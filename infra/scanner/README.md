# Shared scanner

Nama publik: Kas (`cash`), Resto (`order`), Reservasi (`booking`). Produk baru yang menerima unggahan wajib mengikuti kontrak scanner yang sama.

Satu ClamAV/FreshClam untuk Resto, Reservasi dan Kas. Landing, Kos, Laundry, dan Absen tidak memakai scanner karena tidak menerima unggahan berkas pengguna. Dokumen produk baru dihasilkan dari database. Jika unggahan ditambahkan, kontrak scanner wajib diterapkan terlebih dahulu.
Produksi: project `shared`, service `scanner`, container/DNS `shared-scanner`, image `shared-scanner:20261209-shared1`, network privat `shared_scanner`, network update `shared_scanner_updates`, volume `shared_scanner_signatures`. Tidak ada port host produksi, mount database aplikasi, Docker socket atau akses proxy. Hanya frontend Order/Booking/Cash bergabung pada network scanner; jangan sambungkan container lain. ClamD TCP tidak memiliki autentikasi/enkripsi, sehingga anggota network tetap harus dipercaya.

## Instalasi bersih
1. Pastikan backup data/konfigurasi terverifikasi apabila sebelumnya ada instalasi. Jangan menghapus volume aplikasi lain, proxy, atau NPM. Nama lama tidak dimigrasikan otomatis; guard menolak storage lama yang terdeteksi. Gunakan project yang bersih hanya setelah operator menyiapkan reset yang disetujui.
2. Jalankan `make scanner-deploy` dan `make scanner-verify`. Default 1.5 CPU dan 4 GiB RAM. Jalankan `make scanner-config` untuk membuat `.env` privat (0600), lalu isi `SHARED_SCANNER_CPUS` dan `SHARED_SCANNER_MEMORY` sesuai kebutuhan. Deployment berikutnya membaca file ini; override shell ditolak jika file sudah ada. Tanpa file, deploy lama tetap menggunakan default atau override shell. Periksa `make scanner-status` dan `make scanner-logs`.
3. Deploy produk satu per satu dan verifikasi. Uji file sintetis bersih dan EICAR melalui `infra/scanner/probe.mjs` dari container aplikasi. Scan tetap fail-closed; file terinfeksi ditolak, scanner gagal menyebabkan upload ditolak. Jangan mengekspos staging privat.
4. Untuk update berikutnya, pertahankan volume dan jalankan operasi per produk. Jangan gunakan global prune atau `down --volumes` pada produksi.

## Resource scanner produksi

```sh
make scanner-config
nano infra/scanner/.env
make scanner-resources
make scanner-verify
```

`scanner-config` tidak menimpa konfigurasi existing. `scanner-resources` memvalidasi kapasitas daemon, identitas dan kesehatan container, menolak penurunan RAM yang tidak melebihi penggunaan saat ini, mempertahankan allowance swap, lalu menerapkan limit dengan Docker update tanpa build, restart, recreate atau perubahan volume. Limit tetap dibaca pada deploy berikutnya. Nilai default bukan rekomendasi minimum; pantau puncak penggunaan RAM ketika FreshClam reload signature. Penurunan limit dapat menyebabkan OOM meskipun lolos validasi; lakukan saat beban rendah. Jika perubahan gagal, periksa limit aktual; tidak ada rollback otomatis.

## Development dan CI
`bash infra/scanner/manage.sh build` membangun image bersama.
`bash infra/scanner/manage.sh start-dev` menjalankan satu shared scanner development pada project `shared-dev` (network `shared-dev_scanner`, DNS `shared-scanner`). Override development menerbitkan port loopback 53310 untuk pengujian Cash berbasis host. Jangan gunakan override ini pada produksi. Development tidak mengubah scanner produksi. CI hanya memakai resource disposable di runner GitHub-hosted, dan membersihkannya setelah tes; scan keamanan image tetap wajib.

Dokumentasi: [ClamAV Docker](https://docs.clamav.net/manual/Installing/Docker.html), [ClamD protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html), [Compose networks](https://docs.docker.com/reference/compose-file/networks/). Pantau OOM, log FreshClam dan umur signature; PING saja bukan bukti signature terbaru.

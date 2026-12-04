# Pilot SSO Booking — staging terisolasi

Ini urutan operasi, bukan persetujuan produksi. Gunakan VM/host disposable dengan database sintetis, DNS terisolasi untuk hostname yang dipatok aplikasi, dan sertifikat dipercaya browser serta container. Jika Identity sudah terpasang di VPS produk aktif, lakukan hanya preflight lokal; jangan buka ingress, aktifkan client atau bind akun produksi sebelum semua gate dan persetujuan cutover selesai.

## 1. Setelah deploy
Dari root:
```sh
make status PRODUCT=identity
make verify PRODUCT=identity
python3 apps/identity/infra/preflight.py
```
Jika gagal, periksa `make logs PRODUCT=identity`; jangan hapus volume atau ulangi bootstrap. Preflight hanya membaca health dan port mapping.

## 2. Operator privat dan TLS
Gunakan HTTPS administratif privat (VPN atau tunnel ke listener privat dengan sertifikat dipercaya dan DNS staging). Keycloak memakai hostname tetap auth.mumix.biz.id; jangan mengakses console melalui HTTP publik. Sediakan ingress privat yang mengizinkan console/master/admin REST hanya untuk operator, dan ingress simulasi publik terpisah dengan allowlist infra/nginx-public.conf. Jangan arahkan DNS publik. Jika NPM berjalan di container, 127.0.0.1 adalah loopback NPM sendiri, bukan host Keycloak; desain upstream privat yang benar dan verifikasi sumber IP proxy. Jangan menambahkan PostgreSQL ke network proxy atau publish 8080/9000. Perubahan konfigurasi Identity yang sudah tercatat memerlukan prosedur recovery terencana, bukan edit .env lalu update paksa.

Login sementara dengan temporary-bootstrap melalui console privat. Siapkan operator permanen dengan izin admin yang diperlukan dan MFA pada realm tempat operator login. Buktikan login operator dari sesi browser baru dan akses administratif; baru hapus temporary-bootstrap. Jangan gunakan akun operator sebagai akun admin produk. Jika belum bisa mengakses operator permanen, tetap tutup ingress dan jangan hapus satu-satunya akses pemulihan.

## 3. Preflight HTTPS
Jalankan dari host staging:
```sh
python3 apps/identity/infra/preflight.py --tls --staging-approval isolated
```
Jalankan script yang sama dari mesin di luar jalur admin privat tetapi masih di jaringan DNS staging, dengan --external menggantikan --tls. Harus lulus keduanya. Pemeriksaan melakukan discovery, JWKS, dan memastikan rute admin/master/management ditolak; uji header dan konfigurasi aktif nginx -T tetap perlu review manual. Tidak ada login atau perubahan client yang dilakukan.

## 4. Siapkan Booking sintetis
Deploy Booking dari revisi yang sama pada host staging, dengan SSO flag tetap 0. Pastikan migrasi 0013 sudah tercatat, health lulus, login owner dan admin lokal sintetis berfungsi. Jalankan:
```sh
python3 apps/identity/infra/preflight.py --tls --booking --staging-approval isolated
```
Jika egress gagal, periksa DNS dan CA di frontend; jangan menonaktifkan TLS verification.

Di console realm mumix-admin, buat akun admin produk sintetis terpisah, beri booking-admin. Buka client mumix-booking, periksa callback persis https://booking.mumix.biz.id/api/admin/sso/callback, confidential client, authorization code + PKCE S256, direct grant/implicit/service account tetap off, role scope hanya booking-admin, mapper mumix_roles dan amr pada ID token, backchannel logout sesuai import. Beri secret acak unik melalui console privat. Aktifkan hanya client ini pada staging. Simpan secret pada konfigurasi Booking privat 0600; gunakan state key hex 32 byte terpisah. Jangan kirim secret, OTP, recovery codes atau token di chat/log.

## 5. Uji sebelum binding
Jalankan suite browser Keycloak dengan akun sintetis sesuai docs/verification.md. Enrollment pertama harus ditolak oleh relying party jika AMR belum menunjukkan MFA; login ulang dengan OTP baru harus membuktikan issuer, subject, role, dan AMR. Jangan menebak subject dari email atau username. Verifikasi subject dari akun yang benar melalui operator privat, cocokkan dengan token tervalidasi.

Binding script yang ada menggunakan koneksi migrator dan subject melalui stdin; ikuti apps/booking/docs/admin-sso.md. Binding langsung mencabut sesi admin lokal dan menolak password lokal. Hanya lakukan pada akun sintetis, setelah konfigurasi dan recovery tervalidasi. Booking operator membatasi update jika revisi sama; perubahan env membutuhkan rekonsiliasi container melalui operator yang ditinjau dan pemeriksaan aktual flag, bukan asumsi make update merecreate container. Jangan melakukan binding produksi.

Uji login dengan tombol SSO, refresh dashboard, owner tetap login, user tanpa role/binding ditolak, logout global, outage, expiry, disable dan role removal. Jalankan suite lint/test/scan image, migrasi, backup dan restore sesuai acceptance.md. Setelah pilot lulus, lakukan integrasi Order/Cash/Wedding dan portal pada staging; keputusan produksi tetap terpisah.

# Kontrak bisnis MUMIX Booking

Produk independen, SaaS satu cabang per langganan, booking.mumix.biz.id/<slug>. Dokumen ini adalah kontrak penerimaan, bukan klaim implementasi.

## Keputusan tetap (50)
1. Jasa dan fasilitas dalam satu engine.
2. Satu tenant, cabang, slug dan langganan; data terisolasi.
3. Admin platform, pemilik, staf opsional, pengunjung tanpa akun.
4. Konfirmasi otomatis atau manual per layanan; otomatis tidak melewati syarat pembayaran.
5. Bayar di tempat, DP nominal/persen, atau lunas di muka per layanan; gratis didukung.
6. Pembayaran manual diverifikasi operator berdasarkan dana nyata; MUMIX tidak memegang dana.
7. Hold atomik dengan tenggat terpusat; bukti tepat waktu mempertahankan hold sampai keputusan operator; kedaluwarsa tidak dihidupkan kembali.
8. Pemilihan resource manual, otomatis atau kombinasi; multi-resource satu transaksi.
9. Durasi tetap/fleksibel (min/max/step) dan buffer sebelum/sesudah.
10. Tarif tetap/satuan waktu, variasi hari/jam; harga server dan snapshot, tarif lintas periode diprorata.
11. Jadwal mingguan terpusat, bukan shift independen.
12. Lead time min/max terpusat, validasi server.
13. Pengunjung boleh membatalkan jika belum bayar dan tidak ada bukti pending; jika pending harus disetujui; sudah bayar hanya operator; alasan, histori, tidak untuk selesai.
14. Refund per layanan (nol, sebagian, penuh, berdasarkan waktu), snapshot dan dibayar manual dengan bukti; tidak melebihi dana terverifikasi.
15. Reschedule per layanan (boleh/tidak, cutoff, jumlah, otomatis/manual); jadwal lama tetap sampai perubahan berhasil, selisih positif wajib terverifikasi, negatif mengikuti kebijakan refund; tidak untuk terminal.
16. Nama, WhatsApp wajib; field tambahan per layanan: teks, angka, pilihan, wajib/opsional, snapshot; hindari data sensitif.
17. Tautan privat acak berentropi tinggi untuk satu reservasi; tidak ada pencarian publik atau login pengunjung.
18. Hanya halaman status dengan pembaruan otomatis; tidak ada notifikasi WA/manual wa.me/API. Operator dapat menyalin tautan atau menampilkan QR tautan saat reservasi manual.
19. Reservasi publik dan manual menggunakan engine, harga, lock dan validasi yang sama; catat sumber/operator.
20. Check-in tetap manual; no-show otomatis setelah jadwal berakhir jika tidak ada konflik pembayaran/perubahan; selesai otomatis hanya jika kebijakan snapshot mengizinkan, sudah check-in dan lunas/gratis; audit operator atau sistem.
21. Check-in manual dan QR opsional; token QR terpisah dari tautan privat, tanpa PII; idempoten.
22. Staf seragam: operasi, verifikasi, pembatalan, reschedule, check-in, selesai, refund. Konfigurasi, staf, langganan hanya pemilik.
23. Laporan operasional staf/pemilik; laporan keuangan hanya pemilik; enforcement server dan ekspor.
24. Satu reservasi satu layanan/periode/siklus transaksi; paket adalah satu layanan, tanpa cart.
25. Resource eksklusif atau bersama berbasis kapasitas; hold termasuk pemakaian kapasitas.
26. Harga per reservasi/per peserta per layanan, min/max peserta, jumlah snapshot; eksklusif memakai seluruh resource.
27. CRM sederhana per tenant dengan nomor WA ternormalisasi, bukan kredensial; agregat pembayaran hanya pemilik.
28. Expired: tidak ada booking baru, konfigurasi atau reschedule; boleh riwayat, status privat, verifikasi, check-in, pelunasan, selesai, pembatalan/refund existing.
29. Paket semua fitur sama; admin menentukan nama, deskripsi, harga, durasi; tanpa default/fallback; harga normal opsional harus lebih tinggi daripada harga jual, maksimal satu paket aktif unggulan; aktivasi/perpanjangan manual tetap memakai harga jual dan snapshot harga.
30. Identitas usaha: logo, cover, warna aksen, deskripsi, alamat, maps, kontak, foto layanan/fasilitas; satu desain responsif, branding MUMIX; tanpa HTML/CSS/JS kustom.
31. Slug pemilik, unik, reserved words, lowercase ASCII/digit/hyphen, terkunci permanen setelah publish; expiry tidak melepas slug.
32. Draft, preview setara publik, publish manual ketika konfigurasi siap & aktif; pause publik tidak menghalangi manual saat aktif; histori/status tetap.
33. Kalender hari/minggu/bulan, daftar, filter layanan/resource/status, pencarian, polling, detail, manual dari slot; tanpa drag-drop reschedule; desktop-first responsif.
34. Blok sementara global/resource oleh pemilik dengan alasan; tidak boleh bentrok reservasi aktif, berlaku publik/manual.
35. Beberapa rekening/QRIS statis terpusat, cash operator; metode aktif/nonaktif, instruksi snapshot; bukti privat diperiksa.
36. Tolak bukti dengan alasan, retry terbatas dengan tenggat terpusat, hold tetap; histori utuh; dana parsial/sengketa harus direkonsiliasi sebelum pelepasan.
37. Pelunasan DP hanya di tempat oleh operator (tunai/transfer/QRIS); pengunjung tidak unggah pelunasan.
38. Per layanan: lunas sebelum check-in atau sebelum selesai (revisi final); gratis pengecualian.
39. Toleransi terlambat terpusat dibatasi akhir jadwal; tidak memperpanjang durasi; no-show manual setelah toleransi atau otomatis setelah akhir jadwal.
40. Tidak ada extension saat berlangsung; reservasi baru mengikuti validasi biasa.
41. No-show mengikuti refund khusus pada snapshot jika ditentukan, jika tidak mengikuti snapshot refund pembatalan, hitung saat penetapan; tidak membuat tagihan baru, terminal; lepaskan sisa slot.
42. Tanpa voucher/diskon.
43. PDF bukti reservasi setelah confirm, kuitansi DP/pelunasan/refund setelah verifikasi; akses privat; tanpa thermal.
44. Dashboard, Excel XLSX, PDF; filter waktu/layanan/resource/status, operasional dan finansial sesuai role; dana nyata dan tanggal refund, bukan akuntansi.
45. Tanpa rating/review.
46. Master tanpa histori boleh hard delete; dengan histori hanya nonaktif; layanan/resource dengan booking aktif tidak boleh dinonaktifkan; sesi staf dicabut saat nonaktif.
47. Admin: limited (selesaikan existing) atau blocked (semua akses termasuk status ditutup, sesi dicabut); alasan, audit, independen dari langganan, tidak membatalkan otomatis.
48. Admin tidak mengakses reservasi, pengunjung, rekening, bukti, keuangan, impersonation; hanya akun, paket, langganan, status publikasi, metrik agregat sistem dan health; akses infrastruktur terpisah dan diaudit.
49. Harga all-in, tanpa biaya/pajak tambahan.
50. Resource bersama hanya sesi terjadwal, waktu dan kapasitas ditetapkan pemilik, dalam jam usaha.

## Penyelesaian konflik dan invariant penerimaan
- Prioritas akses: blocked menolak seluruh akses tenant/publik; limited atau expiry membolehkan penyelesaian existing tetapi bukan reservasi baru/reschedule/konfigurasi; pause hanya memblokir pengajuan publik. Admin platform tidak mendapatkan akses tenant melalui role platform.
- Status booking, pembayaran, refund dan perubahan jadwal terpisah. Bukti upload bukan dana; ledger append-only; pembayaran/refund dikunci, idempotency per tenant dan aksi, refund maksimal dana terverifikasi dikurangi refund yang sudah dibayar atau dijanjikan.
- Bukti pending tidak boleh otomatis expire; jika jadwal sudah berlalu tanpa keputusan, operator harus rekonsiliasi dan menolak/membatalkan/refund sesuai aturan, bukan konfirmasi jadwal lampau. Dana datang setelah expiry: rekonsiliasi manual tanpa menghidupkan slot lama. Pending approval tanpa dana/bukti mengikuti hold expiry. Kebijakan batas verifikasi dan penyalahgunaan wajib terlihat di dashboard.
- Waktu UTC tersimpan, timezone IANA tenant untuk kalender/tarif/operasional, interval [start,end) termasuk buffer. Jam lintas hari dan perubahan konfigurasi tidak boleh merusak reservasi aktif. Sumber daya sesi bersama tidak dapat dijadwalkan tumpang tindih dengan sesi lain; reservasi dalam sesi memakai jumlah peserta, staf/fasilitas eksklusif terkait sesi dikunci satu kali untuk sesi.
- Reschedule tidak boleh melepas slot lama sebelum semua prasyarat perubahan terpenuhi; hold baru memiliki deadline; gagal/expired melepaskan hanya hold baru; snapshot asli dan histori perubahan utuh. Harga baru dihitung server, kebijakan refund awal tidak diganti sepihak. Selisih positif dibayar dan diverifikasi sebelum swap (termasuk operator untuk kasus DP); refund negatif tidak mengubah ledger sebelum dana keluar.
- Harga rupiah integer, aturan rounding deterministik (half up); tolak konfigurasi tarif ambigu; hitung total sebelum DP. Waktu check-in/no-show divalidasi server; keterlambatan tidak memperpanjang waktu; status terminal tidak dihidupkan ulang.
- Master, tenant, link privat, QR, media, ekspor dan setiap mutasi menggunakan otorisasi server. Token tidak masuk log, referer eksternal atau data publik; QR check-in bukan otorisasi sendiri (operator wajib login). Bukti tidak boleh diakses sebelum scan bersih.
- Batas teknis upload, retry, pagination, rate limit dan horizon wajib terdokumentasi; bukan tier paket. Perubahan data bersejarah menggunakan snapshot. Jangan gunakan fixture terhadap production.
- Uji concurrency transaksi independen, expiry-vs-proof, cancel-vs-verify, reschedule-vs-book, refund ganda, tenant A/B, role, expiry/limited/blocked, buffer dan tarif lintas hari, kapasitas, QR ulang, dokumen privat, ekspor konsisten. Tidak boleh menyatakan siap produksi sebelum gate aktual dijalankan.

## Di luar scope
Marketplace, multi-cabang, payment gateway, WA API, notifikasi WA manual, membership, voucher, rating, printer thermal, tema, custom roles, cart, perpanjangan layanan, akuntansi lengkap.

## Siklus kata sandi akun

- Akun pelanggan/pemilik baru dan akun yang direset menggunakan kata sandi sementara yang berlaku 24 jam. Server membuatnya dengan CSPRNG 32 byte (64 karakter hex), hanya mengirim hasil penerbitan setelah transaksi berhasil, dan menyimpan hash Argon2id. Formulir provisioning tidak menerima kata sandi pilihan operator. Admin platform yang dikelola melalui CLI tetap menggunakan jalur bootstrap/reset operator yang terpisah. Pada Order, aturan juga berlaku untuk kasir; pada Booking, untuk staf.
- Login pertama setelah pembuatan/reset membatasi sesi sampai kata sandi pribadi dibuat. Tidak perlu memasukkan ulang kata sandi sementara. Kata sandi baru harus 15–128 karakter, berbeda dari sebelumnya, dan dikonfirmasi.
- Perubahan mandiri pada akun aktif membutuhkan kata sandi saat ini dan konfirmasi kata sandi baru. Menu Ganti kata sandi tersedia dari akun. Reset/perubahan mencabut sesi lama dan dicatat dalam audit; kredensial tidak dicatat dalam log.
- Akun aktif lama tidak dipaksa mengganti kata sandi melalui migrasi. Kata sandi disimpan sebagai hash, bukan plaintext. Autentikasi dan data tiap produk tetap independen.

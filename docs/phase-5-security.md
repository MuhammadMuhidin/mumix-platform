# Laporan keamanan Phase 5

**Gate security gagal.** Pada 28 November 2026 Trivy 0.76.2 mendeteksi 311 HIGH dan 14 CRITICAL pada pasangan image rilis dan tiga image layanan. Angka merupakan baris paket/advisory. Advisory yang sama dapat muncul pada beberapa paket atau binary. Seluruh temuan masuk daftar tindak lanjut tanpa suppression. [Daftar paket, versi, advisory dan versi perbaikan](phase-5-findings.csv)

| Target pemindaian asli | HIGH | CRITICAL |
|---|---:|---:|
| Runtime aplikasi SHA Git `f904fda`, image ID `1230036bb130` | 0 | 0 |
| Operator Prisma pada SHA yang sama, image ID `aa87542d5dff` | 44 | 1 |
| PostgreSQL 17 Bookworm, digest `1eff563f6c86` | 141 | 4 |
| MinIO RELEASE.2025-10-15T17-29-55Z, digest `69b55a1c1c5d` | 126 | 9 |
| ClamAV, digest `64e30c0bf976` | 0 | 0 |

Pemindaian memakai database advisory yang diunduh saat eksekusi, scanner `vuln`, severity HIGH/CRITICAL dan exit code 1. Dua audit npm atas lockfile aplikasi dan operator menghasilkan nol advisory. Gitleaks 8.30.1 memeriksa sumber terlacak dengan redaksi dan menghasilkan nol temuan. Pemindaian ESLint mencakup sink SQL mentah, eval dan HTML yang berbahaya. Lint harus diulang karena pemindahan node_modules ke tmpfs mengganggu resolusi paket selama scan pertama. Pengulangan lint dan typecheck lulus. Temuan image tetap memblokir rilis. Hasil nol pada suatu scanner hanya berlaku untuk cakupan dan database yang diuji.

Prioritas penanganan:

- **MinIO.** Binary server memasukkan advisory upstream, termasuk CVE-2026-33322 dan CVE-2026-33419 tanpa versi perbaikan pada hasil Trivy. Mengganti paket OS saja tidak menyelesaikan keduanya. Pemilik penyimpanan perlu memilih build yang mendapat pemeliharaan, memeriksa lisensi dan dukungan, lalu mengulang pengujian IAM, integritas objek dan restore pada salinan.
- **PostgreSQL dan operator.** Triage paket Debian yang memiliki versi perbaikan dan pisahkan status vendor untuk entri tanpa perbaikan. Contohnya CVE-2023-45853 pada zlib1g. Verifikasi versi dan paket yang terdampak dengan advisory vendor. Ganti digest base melalui PR, bangun dan pindai kembali, kemudian uji upgrade volume lama, role dan rekonsiliasi.
- **Rilis.** Admin GitHub perlu memulihkan kapasitas runner. Reviewer independen perlu memeriksa hasil scan, privilege operator, MFA admin, isolasi tenant, recovery key dan kontrol akses backup. Persetujuan pengecualian belum ada.

Reproduksi di runner Linux x86-64 dari checkout bersih dengan Docker dan Node 24: jalankan `npm ci`, `make build`, kemudian `make security`. Laporan mesin tersimpan pada `.local/security/`. Filter daftar CSV berdasarkan `image`, `severity` dan `fixed` untuk triage. Workflow menyimpan JSON sebagai artefak apabila langkah pemindaian berjalan.

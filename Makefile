.DEFAULT_GOAL := help
export PRODUCT

.PHONY: sso-staging help config status verify build deploy update resources restart rollback admin reset-password reset-mfa logs images
help:
	@printf '%s\n' \
		'MUMIX Platform - Panduan operasi' \
		'' \
		'Penggunaan: make <target> PRODUCT=<landing|wedding|cash|order|booking|identity>' \
		'' \
		'  help      Tampilkan panduan ini (tanpa PRODUCT).' \
		'  config    Inisialisasi konfigurasi baru jika aman, lalu validasi. Tidak menjalankan container.' \
		'  build     Build image produk. Tidak menjalankan container.' \
		'  deploy    Instalasi awal: validasi, build, rollout, dan verifikasi internal.' \
		'  update    Perbarui instalasi existing dari revisi checkout saat ini.' \
		'  resources Terapkan CPU/RAM dari .env pada container aktif tanpa build/migrasi.' \
		'  status    Lihat status container produk.' \
		'  verify    Periksa kesehatan layanan yang sudah berjalan.' \
		'  restart   Restart layanan aplikasi dan periksa kesehatan.' \
		'  rollback  Kembali ke rilis sebelumnya jika image dan schema kompatibel.' \
		'  admin     Bootstrap admin Wedding/Cash/Order/Booking; bukan reset password.' \
		'  reset-password  Reset password admin existing; cabut sesi lama (terminal interaktif).' \
		'  reset-mfa       Reset TOTP dan recovery codes Identity (terminal interaktif).' \
		'  logs      Lihat 100 baris log terakhir per service.' \
		'  images    Lihat daftar tag dan ID image lokal produk.' \
		'' \
		'Instalasi awal (contoh Wedding):' \
		'  make config PRODUCT=wedding' \
		'  make deploy PRODUCT=wedding' \
		'  make status PRODUCT=wedding' \
		'  make verify PRODUCT=wedding VERIFY_PUBLIC=1' \
		'' \
		'Pemeliharaan (contoh Cash):' \
		'  git pull --ff-only' \
		'  make update PRODUCT=cash' \
		'  make resources PRODUCT=cash' \
		'  make verify PRODUCT=cash VERIFY_PUBLIC=1' \
		'' \
		'Catatan:' \
		'  - Build terpisah opsional; deploy/update membangun image jika diperlukan.' \
		'  - Cash: isi anggaran CPU/RAM dan konfigurasi operator di apps/cash/.env, lalu ulangi config.' \
		'  - Cash: network proxy tetap di Compose produksi; pastikan NPM terhubung.' \
		'  - Cash, Wedding, Order dan Booking: bootstrap admin saat deploy; target admin untuk cadangan.' \
		'  - Booking: verifikasi lengkap terpisah; migrasi pada update beda schema memerlukan backup terverifikasi.' \
		'  - VERIFY_PUBLIC=1 memeriksa HTTPS publik; default hanya kesehatan internal.' \
		'  - Rollback Landing: ROLLBACK_IMAGE=<tag yang disimpan>.' \
		'  - Rollback Wedding: ROLLBACK_REVISION=<SHA penuh rilis sebelumnya>.' \
		'  - Rollback Cash: rilis sehat sebelumnya di apps/cash/.state/cash.' \
		'  - CASH_BUILD=0: gunakan image Cash yang sudah tersedia dan diverifikasi.' \
		'  - Landing tidak memiliki admin atau database.' \
		'  - Identity: staging terisolasi; update dan rollback image memerlukan backup terverifikasi.' \
		'  - Identity: tutup ingress; IDENTITY_PROXY_APPROVAL=ingress-closed make update PRODUCT=identity memperbaiki trusted proxy dengan backup otomatis.' \
		'  - Identity: make sso-staging PRODUCT=identity untuk integrasi pada fixture disposable.' \
		'  - Jangan hapus volume atau mengganti secret existing.'

config status verify build deploy update resources restart rollback admin reset-password reset-mfa logs images:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"

# Explicit isolated-fixture parameters; production flags remain disabled by default.
export IDENTITY_TEST_ONLY IDENTITY_TEST_PRODUCT_FIXTURE IDENTITY_TEST_CA IDENTITY_TEST_CHROMIUM IDENTITY_TEST_PORT IDENTITY_TEST_PROXY_PORT
sso-staging:
	@test "$${PRODUCT:-}" = identity || { echo 'Gunakan PRODUCT=identity' >&2; exit 2; }
	@test "$${IDENTITY_TEST_ONLY:-}" = disposable || { echo 'Hanya untuk staging disposable, bukan VPS produksi.' >&2; exit 2; }
	@for key in IDENTITY_TEST_PRODUCT_FIXTURE IDENTITY_TEST_CA IDENTITY_TEST_CHROMIUM IDENTITY_TEST_PORT IDENTITY_TEST_PROXY_PORT; do test -n "$$(printenv "$$key")" || { echo "Fixture staging belum lengkap: $$key" >&2; exit 2; }; done
	@python3 apps/identity/infra/sso_staging.py --fixture "$${IDENTITY_TEST_PRODUCT_FIXTURE}" --ca "$${IDENTITY_TEST_CA}" --chromium "$${IDENTITY_TEST_CHROMIUM}" --admin-port "$${IDENTITY_TEST_PORT}" --proxy-port "$${IDENTITY_TEST_PROXY_PORT}"

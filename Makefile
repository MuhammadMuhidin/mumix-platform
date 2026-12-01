.DEFAULT_GOAL := help
export PRODUCT

.PHONY: backup-check backup-preflight backup-setup backup-keys backup-status backup-telegram backup backup-full restore-test recovery backup-schedule backup-schedule-status backup-schedule-disable help config status verify build deploy update resources restart rollback admin reset-password logs images
help:
	@printf '%s\n' \
		'MUMIX Platform - Panduan operasi' \
		'' \
		'Penggunaan: make <target> PRODUCT=<landing|wedding|cash|order|booking>' \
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
		'  logs      Lihat 100 baris log terakhir per service.' \
		'  images    Lihat daftar tag dan ID image lokal produk.' \
		'  backup-check: validasi sintaks dan unit test lokal (tanpa Docker).' \
		'  backup-preflight: inspeksi read-only volume, kapasitas dan enkripsi VPS.' \
		'  backup-setup, backup-keys, backup-status, backup-telegram: persiapan eksperimen.' \
		'  backup/backup-full, restore-test, recovery: eksperimen; baca infra/backup/ACCEPTANCE.md.' \
		'  backup-schedule[-status|-disable]: timer hanya setelah read-only acceptance.' \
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
		'  - Jangan hapus volume atau mengganti secret existing.'

config status verify build deploy update resources restart rollback admin reset-password logs images:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"

# Experimental maintenance-only commands; no automatic production activation.
backup-keys:
	@python3 infra/backup/setup.py initialize-keys
backup-status:
	@python3 infra/backup/operator.py status
backup-telegram:
	@python3 infra/backup/setup.py configure-telegram
backup backup-full:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" backup-full
restore-test:
	@python3 infra/backup/cli.py restore-test
backup-setup:
	@python3 infra/backup/operator.py setup
backup-schedule:
	@python3 infra/backup/operator.py schedule
backup-schedule-status:
	@python3 infra/backup/operator.py schedule-status
backup-schedule-disable:
	@python3 infra/backup/operator.py schedule-disable
recovery:
	@python3 infra/backup/operator.py recovery

backup-check:
	@python3 -B infra/backup/check.py
backup-preflight:
	@python3 -B infra/backup/preflight.py

.DEFAULT_GOAL := help
export PRODUCT

.PHONY: help config status verify build deploy update resources restart rollback admin reset-password logs images
help:
	@printf '%s\n' \
		'MUMIX Platform - Panduan operasi' \
		'' \
		'Penggunaan: make <target> PRODUCT=<landing|cash|order|booking|kos|laundry|absen> (config/deploy/verify tanpa PRODUCT = semua produk)' \
		'' \
		'  help      Tampilkan panduan ini (tanpa PRODUCT).' \
		'  smtp-config  Siapkan Gmail SMTP dan enam kunci outbox (interaktif).' \
		'  smtp-verify  Verifikasi SMTP dari host atau container terpilih (PRODUCT=order|booking|cash|kos|laundry|absen).' \
		'  runner-start  Siapkan runner CI; pilih satu produk atau all di GitHub Actions.' \
		'  runner-stop   Penghentian darurat runner dan cleanup stack CI.' \
		'  config    Inisialisasi konfigurasi baru jika aman, lalu validasi. Tidak menjalankan container.' \
		'  build     Build image produk. Tidak menjalankan container.' \
		'  deploy    Instalasi awal: validasi, build, rollout, dan verifikasi internal.' \
		'  update    Git pull main sekali, lalu update produk yang dipilih atau all.' \
		'  resources Terapkan CPU/RAM dari .env pada container aktif tanpa build/migrasi.' \
		'  resource-adjust  Hitung limit dari target persentase RAM/CPU aktual semua produk dan scanner; RESOURCE_ADJUST_DRY_RUN=1 untuk simulasi.' \
		'  status    Lihat status container produk.' \
		'  verify    Periksa kesehatan layanan yang sudah berjalan.' \
		'  restart   Restart layanan aplikasi dan periksa kesehatan.' \
		'  rollback  Kembali ke rilis sebelumnya jika image dan schema kompatibel.' \
		'  admin     Bootstrap admin Cash/Order/Booking; bukan reset password.' \
		'  reset-password  Reset password admin existing; cabut sesi lama (terminal interaktif).' \
		'  logs      Lihat 100 baris log terakhir per service.' \
		'  images    Lihat daftar tag dan ID image lokal produk.' \
		'' \
		'Instalasi awal seluruh platform:' \
		'  make config' \
		'  make deploy' \
		'  make verify' \
		'' \
		'Operasi satu produk (contoh Order):' \
		'  make config PRODUCT=order' \
		'  make deploy PRODUCT=order' \
		'  make status PRODUCT=order' \
		'  make verify PRODUCT=order VERIFY_PUBLIC=1' \
		'' \
		'Pemeliharaan (contoh Cash):' \
		'  make update PRODUCT=cash' \
		'  make update PRODUCT=all' \
		'  make resources PRODUCT=cash' \
		'  make verify PRODUCT=cash VERIFY_PUBLIC=1' \
		'' \
		'Runner CI (tanpa PRODUCT):' \
		'  make runner-start  PAT dan CPU/RAM dari infra/runner/.env; pilih produk atau all pada Lightweight CI.' \
		'  make runner-stop   Opsional jika batal, macet, atau cleanup gagal.' \
		'  - Cek limit CI: python3 -B infra/runner/runner_config.py show.' \
		'  - Setelah job selesai, runner dan fixture dihapus otomatis.' \
		'' \
		'Catatan:' \
		'  - Build terpisah opsional; deploy/update membangun image jika diperlukan.' \
		'  - Config seluruh platform mengisi secret dan resource awal otomatis; masukkan WA dan Gmail App Password bila belum tersedia.' \
		'  - Cash: network proxy tetap di Compose produksi; pastikan NPM terhubung.' \
		'  - Cash, Order dan Booking: bootstrap admin saat deploy; target admin untuk cadangan.' \
		'  - Migrasi beda schema: backup otomatis sebelum migrasi; kegagalan menghentikan update.' \
		'  - VERIFY_PUBLIC=1 memeriksa HTTPS publik; default hanya kesehatan internal.' \
		'  - Rollback Landing: ROLLBACK_IMAGE=<tag yang disimpan>.' \
		'  - Rollback Cash: rilis sehat sebelumnya di apps/cash/.state/cash.' \
		'  - CASH_BUILD=0: gunakan image Cash yang sudah tersedia dan diverifikasi.' \
		'  - Landing tidak memiliki admin atau database.' \
		'  - Shared scanner: make scanner-config; make scanner-deploy; make scanner-resources; make scanner-verify; make scanner-status.' \
		'  - Jangan hapus volume atau mengganti secret existing.'

config deploy verify:
	@if [ -z "$${PRODUCT:-}" ] || [ "$${PRODUCT:-}" = all ]; then \
		python3 -B infra/deploy/fresh_deploy.py "$@"; \
	else \
		bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"; \
	fi

status build resources restart rollback admin reset-password logs images:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"

update:
	@case "$${PRODUCT:-}" in landing|cash|order|booking|kos|laundry|absen|all) ;; *) echo 'Pilih PRODUCT=landing, PRODUCT=cash, PRODUCT=order, PRODUCT=booking, PRODUCT=kos, PRODUCT=laundry, PRODUCT=absen, atau PRODUCT=all.' >&2; exit 2;; esac
	@test "$$(git branch --show-current)" = main || { echo 'Update produksi wajib pada branch main.' >&2; exit 1; }
	@git diff --quiet && git diff --cached --quiet || { echo 'Update membutuhkan checkout Git yang bersih.' >&2; exit 1; }
	@git pull --ff-only origin main
	@if [ "$${PRODUCT:-}" = all ]; then \
		for p in landing order booking cash kos laundry absen; do \
			printf '[%s] Update\n' "$$p"; \
			PRODUCT="$$p" bash infra/deploy/product.sh "$$p" update || exit $$?; \
		done; \
	else \
		bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"; \
	fi

.PHONY: scanner-config scanner-resources scanner-build scanner-deploy scanner-status scanner-verify scanner-logs
scanner-config scanner-resources scanner-build scanner-deploy scanner-status scanner-verify scanner-logs:
	@bash infra/scanner/manage.sh $(@:scanner-%=%)

.PHONY: resource-adjust
resource-adjust:
	@python3 infra/deploy/resource_adjust.py

.PHONY: runner-start runner-stop
runner-start runner-stop:
	@bash infra/runner/manage.sh $(@:runner-%=%)

.PHONY: smtp-config smtp-verify
smtp-config smtp-verify:
	@python3 infra/deploy/smtp-config.py $(@:smtp-%=%)

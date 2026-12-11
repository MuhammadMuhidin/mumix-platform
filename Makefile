.DEFAULT_GOAL := help
export PRODUCT

.PHONY: help config status verify build deploy update resources restart rollback admin reset-password logs images
help:
	@printf '%s\n' \
		'MUMIX Platform - Panduan operasi' \
		'' \
		'Penggunaan: make <target> PRODUCT=<landing|wedding|cash|order|booking> (all untuk update, doctor dan audit)' \
		'' \
		'  help      Tampilkan panduan ini (tanpa PRODUCT).' \
		'  smtp-config  Siapkan Gmail SMTP dan empat kunci outbox (interaktif).' \
		'  smtp-verify  Verifikasi SMTP dari host atau container terpilih (PRODUCT=wedding|order|booking|cash).' \
		'  runner-start  Siapkan runner CI; pilih satu produk atau all di GitHub Actions.' \
		'  runner-stop   Penghentian darurat runner dan cleanup stack CI.' \
		'  config    Inisialisasi konfigurasi baru jika aman, lalu validasi. Tidak menjalankan container.' \
		'  build     Build image produk. Tidak menjalankan container.' \
		'  deploy    Instalasi awal: validasi, build, rollout, dan verifikasi internal.' \
		'  update    Git pull main sekali, lalu update produk yang dipilih atau all.' \
		'  resources Terapkan CPU/RAM dari .env pada container aktif tanpa build/migrasi.' \
		'  resource-adjust  Hitung limit dari target persentase RAM/CPU aktual semua produk dan scanner; RESOURCE_ADJUST_DRY_RUN=1 untuk simulasi.' \
		'  doctor    Diagnosis read-only, PRODUCT=all atau satu produk; VERIFY_PUBLIC=1 opsional.' \
		'  monitor   Doctor strict + HTTPS; exit nonzero jika FAIL/WARN (external scheduler).' \
		'  database-security  Audit role, RLS dan grants (read-only), PRODUCT=all atau satu produk.' \
		'  release-status  Audit record rilis lokal, PRODUCT=all atau satu produk.' \
		'  backup-status   Inventaris bukti backup lokal tanpa perubahan.' \
		'  backup-verify   Periksa checksum arsip lokal yang didukung.' \
		'  backup          Backup DB+objek, PRODUCT=cash|order|booking (maintenance window).' \
		'  backup-export  Enkripsi arsip lokal ke filesystem terpisah (ARCHIVE, BACKUP_EXPORT_DIR, BACKUP_RECIPIENT).' \
		'  restore-drill  PostgreSQL disposable Order/Booking; ARCHIVE, DRILL_IMAGE, DRILL_CONFIRM=1.' \
		'  cleanup  Dry-run default; penghapusan tag frontend hanya PRODUCT=order|booking DRY_RUN=0.' \
		'  status    Lihat status container produk.' \
		'  verify    Periksa kesehatan layanan yang sudah berjalan.' \
		'  restart   Restart layanan aplikasi dan periksa kesehatan.' \
		'  rollback  Kembali ke rilis sebelumnya jika image dan schema kompatibel.' \
		'  admin     Bootstrap admin Wedding/Cash/Order/Booking; bukan reset password.' \
		'  reset-password  Reset password admin existing; cabut sesi lama (terminal interaktif).' \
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
		'  - Cash: isi anggaran CPU/RAM dan konfigurasi operator di apps/cash/.env, lalu ulangi config.' \
		'  - Cash: network proxy tetap di Compose produksi; pastikan NPM terhubung.' \
		'  - Cash, Wedding, Order dan Booking: bootstrap admin saat deploy; target admin untuk cadangan.' \
		'  - Migrasi beda schema: backup otomatis sebelum migrasi; kegagalan menghentikan update.' \
		'  - VERIFY_PUBLIC=1 memeriksa HTTPS publik; default hanya kesehatan internal.' \
		'  - Rollback Landing: ROLLBACK_IMAGE=<tag yang disimpan>.' \
		'  - Rollback Wedding: ROLLBACK_REVISION=<SHA penuh rilis sebelumnya>.' \
		'  - Rollback Cash: rilis sehat sebelumnya di apps/cash/.state/cash.' \
		'  - CASH_BUILD=0: gunakan image Cash yang sudah tersedia dan diverifikasi.' \
		'  - Landing tidak memiliki admin atau database.' \
		'  - Shared scanner: make scanner-config; make scanner-deploy; make scanner-resources; make scanner-verify; make scanner-status.' \
		'  - Jangan hapus volume atau mengganti secret existing.'

config status verify build deploy resources restart rollback admin reset-password logs images:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"

update:
	@case "$${PRODUCT:-}" in landing|wedding|cash|order|booking|all) ;; *) echo 'Pilih PRODUCT=landing, PRODUCT=wedding, PRODUCT=cash, PRODUCT=order, PRODUCT=booking, atau PRODUCT=all.' >&2; exit 2;; esac
	@test "$$(git branch --show-current)" = main || { echo 'Update produksi wajib pada branch main.' >&2; exit 1; }
	@git diff --quiet && git diff --cached --quiet || { echo 'Update membutuhkan checkout Git yang bersih.' >&2; exit 1; }
	@git pull --ff-only origin main
	@if [ "$${PRODUCT:-}" = all ]; then \
		for p in landing wedding order booking cash; do \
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

.PHONY: doctor
doctor:
	@case "$${VERIFY_PUBLIC:-0}" in 0) python3 -B infra/deploy/doctor.py "$${PRODUCT:-}" ;; 1) python3 -B infra/deploy/doctor.py "$${PRODUCT:-}" --public ;; *) echo 'Gunakan VERIFY_PUBLIC=0 atau 1.' >&2; exit 2;; esac

.PHONY: release-status backup-status backup-verify backup
release-status backup-status backup-verify:
	@python3 -B infra/deploy/platform-audit.py "$@" "$${PRODUCT:-}"

backup:
	@case "$${PRODUCT:-}" in cash) test "$${CASH_PROJECT:-cash}" = cash && test -z "$${CASH_STATE_ROOT:-}" && cd apps/cash && python3 -B infra/ops.py backup ;; order|booking) cd "apps/$$PRODUCT" && python3 -B infra/ops.py backup ;; *) echo 'Pilih PRODUCT=cash, order atau booking.' >&2; exit 2;; esac

.PHONY: cleanup
cleanup:
	@case "$${DRY_RUN:-1}" in 1) python3 -B infra/deploy/cleanup.py "$${PRODUCT:-}" ;; 0) python3 -B infra/deploy/cleanup.py "$${PRODUCT:-}" --apply ;; *) echo 'Gunakan DRY_RUN=1 atau 0.' >&2; exit 2;; esac

.PHONY: monitor
monitor:
	@python3 -B infra/deploy/doctor.py "$${PRODUCT:-}" --public --strict

.PHONY: restore-drill
restore-drill:
	@DRILL_CONFIRM="$${DRILL_CONFIRM:-0}" python3 -B infra/deploy/restore-drill.py "$${PRODUCT:-}" --archive "$${ARCHIVE:-}" --image "$${DRILL_IMAGE:-}"

.PHONY: backup-export
backup-export:
	@python3 -B infra/deploy/backup-export.py "$${PRODUCT:-}" --archive "$${ARCHIVE:-}" --destination "$${BACKUP_EXPORT_DIR:-}" --recipient "$${BACKUP_RECIPIENT:-}"

.PHONY: database-security
database-security:
	@python3 -B infra/deploy/database-security.py "$${PRODUCT:-}"

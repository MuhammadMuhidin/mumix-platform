# Mumix Cash

Cash management and financial reporting SaaS platform.

Status: Coming Soon — aplikasi belum diimplementasikan.

## Standar deployment

- Repository independen: `mumix-cash`.
- Tetapkan top-level `name: cash` pada docker-compose.yml saat aplikasi dikembangkan; jangan bergantung pada nama direktori clone atau override COMPOSE_PROJECT_NAME.
- Nama frontend `cash-frontend`, backend `cash-backend`, database `cash-postgres` jika diperlukan.
- Hanya frontend bergabung dengan external network `proxy`; backend dan database menggunakan jaringan internal project sendiri.
- NPM: `cash.mumix.biz.id` menuju `cash-frontend:3000` jika menggunakan Next.js; verifikasi port aktual setelah implementasi.
- Secret, volume, database, autentikasi, CI/CD dan make deploy/update independen. Jangan menjalankan prune global atau menggunakan volume aplikasi lain.

Belum ada Docker Compose atau container runtime; standar ini berlaku saat implementasi dimulai.

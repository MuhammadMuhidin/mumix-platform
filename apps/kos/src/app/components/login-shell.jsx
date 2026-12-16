import "./password-recovery.css";

/**
 * Common login card, status announcements and visual hierarchy.
 * Product pages own authentication, routing and form submission.
 * @param {{product: string, description: string, password?: unknown, email?: unknown, error?: unknown, children: import("react").ReactNode}} props
 */
export default function LoginShell({product, description, password, email, error, children}) {
  return (
    <div className="mumix-auth-wrap">
      <section className="mumix-auth-card" aria-labelledby="mumix-login-title">
        <div className="mumix-auth-heading">
          <span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span>
          <p className="mumix-auth-eyebrow">{product}</p>
          <h1 id="mumix-login-title">Masuk ke akun</h1>
          <p className="mumix-auth-description">{description}</p>
        </div>
        {error ? <p role="alert" className="error">Kredensial tidak valid atau akses tidak tersedia.</p> : null}
        {password === "setup" && <p role="status">Kata sandi berhasil diatur. Silakan masuk.</p>}
        {password === "changed" && <p role="status">Kata sandi berhasil diperbarui. Silakan masuk kembali.</p>}
        {email === "setup" && <p role="status">Email berhasil dikonfirmasi. Periksa email baru untuk mengatur kata sandi pertama.</p>}
        {email === "changed" && <p role="status">Email berhasil dikonfirmasi. Silakan masuk menggunakan email baru dan kata sandi sebelumnya.</p>}
        {children}
      </section>
    </div>
  );
}

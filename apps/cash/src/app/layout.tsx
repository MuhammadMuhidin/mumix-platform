import Link from "next/link";
import type { Metadata } from "next";
import "./style.css";
import "./brand.css";
export const metadata: Metadata = {
  title: "MUMIX CASH",
  description: "Pengelolaan kas bersama",
};
export const dynamic = "force-dynamic";
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body>
        <a className="skip-link" href="#main-content">
          Lewati ke konten
        </a>
        <header className="site-header mumix-unified-header" data-product="cash"><div className="mumix-brand-inner">
          <Link href="/" className="mumix-unified-brand" prefetch={false}><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v13H3zM3 10h18M15 14h6M17 14h.01"/></svg></span><span className="mumix-unified-word">MUMIX <b>Cash</b></span></Link>
        </div></header>
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
      </body>
    </html>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import "./style.css";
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
        <header className="site-header">
          <Link href="/" className="brand" prefetch={false}>
            <span aria-hidden="true">M</span>MUMIX CASH
          </Link>
        </header>
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
      </body>
    </html>
  );
}

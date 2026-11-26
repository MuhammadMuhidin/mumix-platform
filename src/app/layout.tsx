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
        <header>
          <Link href="/" className="brand">
            <span aria-hidden="true">M</span>MUMIX CASH
          </Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}

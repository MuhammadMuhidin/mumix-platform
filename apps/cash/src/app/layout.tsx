import "./customer.css";
import "./onboarding.css";
import "./skeleton.css";
import SiteHeader from "./components/site-header";
import {sessionDashboard} from "@/shared/page-auth";
import type { Metadata } from "next";
import "./style.css";
import "./brand.css";
import './dashboard.css';
import "./subscription.css";
export const metadata: Metadata = {
  title: "MUMIX CASH",
  description: "Pengelolaan kas bersama",
};
export const dynamic = "force-dynamic";
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const accountHref=(await sessionDashboard("customer"))??(await sessionDashboard("admin"))??"/login";
  return (
    <html lang="id">
      <body data-mumix-product="cash">
        <a className="skip-link" href="#main-content">
          Lewati ke konten
        </a>
        <SiteHeader accountHref={accountHref}/>
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
      </body>
    </html>
  );
}

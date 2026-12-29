import "./customer.css";
import "./onboarding.css";
import "./skeleton.css";
import SiteHeader from "./components/site-header";
import {sessionDashboard} from "@/shared/page-auth";
import type { Metadata } from "next";
import { site } from "../seo/site.mjs";
import "./style.css";
import "./brand.css";
import './dashboard.css';
import "./subscription.css";
export const metadata: Metadata = {
  metadataBase: new URL(site.baseUrl),
  title: { default: site.title, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-48.png", type: "image/png", sizes: "48x48" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icons/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: site.name,
    url: site.baseUrl,
    title: site.title,
    description: site.description,
  },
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

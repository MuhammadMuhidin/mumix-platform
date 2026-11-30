import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import './globals.css';
import './storefront.css';
import './storefront-design.css';
import './storefront-florals.css';
import './storefront-more-florals.css';
import '@/themes/invitation.css';
import '@/themes/experience-base.css';
import './brand.css';
import './dashboard.css';

export const metadata: Metadata = {
  title: 'Mumix Wedding · Undangan Pernikahan',
  description: 'Katalog tema dan undangan pernikahan digital.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}

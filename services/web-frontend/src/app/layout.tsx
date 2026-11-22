import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import './globals.css';
import './storefront.css';
import '@/themes/invitation.css';
import '@/themes/experience-base.css';
import '@/themes/ornaments.css';
import '@/themes/botanical/motion.css';
import '@/themes/nocturne/motion.css';
import '@/themes/velvet-rose/motion.css';
import '@/themes/puspa-jawa/motion.css';
import '@/themes/ivory-studio/motion.css';
import '@/themes/azura/motion.css';

export const metadata: Metadata = {
  title: 'Mumix Store · Undangan Pernikahan',
  description: 'Katalog tema dan undangan pernikahan digital.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}

import type { ReactNode } from 'react';
import type { ThemeContent } from './contract';

/** Stable interface consumed by live invitation and demo routes. */
export interface InvitationProps {
  content: ThemeContent;
  slug: string;
  guestName: string;
  children: ReactNode;
  initiallyOpen?: boolean;
  demoMedia?: Record<string, string>;
}

import { DM_Sans, Lora } from 'next/font/google';

// Scope font variables to the storefront. Invitation themes retain their own fonts.
const display = Lora({
  style: ['normal', 'italic'],
  subsets: ['latin'],
  variable: '--font-mumix-display',
  display: 'swap',
});
const body = DM_Sans({
  subsets: ['latin'],
  variable: '--font-mumix-body',
  display: 'swap',
});

export const storefrontFontClasses = `${display.variable} ${body.variable}`;

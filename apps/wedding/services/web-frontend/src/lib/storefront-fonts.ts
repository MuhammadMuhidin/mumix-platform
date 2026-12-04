import localFont from 'next/font/local';

// Scope font variables to the storefront. Invitation themes retain their own fonts.
// Vendored OFL variable fonts keep production builds independent of Google Fonts.
const display = localFont({
  src: [
    { path: './fonts/lora-variable.ttf', weight: '400 700', style: 'normal' },
    { path: './fonts/lora-italic-variable.ttf', weight: '400 700', style: 'italic' },
  ],
  variable: '--font-mumix-display',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
});
const body = localFont({
  src: './fonts/dm-sans-variable.ttf',
  weight: '100 1000',
  style: 'normal',
  variable: '--font-mumix-body',
  display: 'swap',
});

export const storefrontFontClasses = `${display.variable} ${body.variable}`;

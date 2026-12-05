import 'react';
declare module 'react' {
  interface CSSProperties {
    '--booking-tenant-accent'?: string;
    '--booking-consent-accent'?: string;
  }
}
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => {
      detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
    };
  }
}
export {};

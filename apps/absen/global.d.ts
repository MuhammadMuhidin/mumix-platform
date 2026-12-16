// Global type declarations for Booking
declare global {
  interface Window {
    BarcodeDetector: typeof BarcodeDetector;
  }
  interface FormDataEntryValue {
    trim(): string;
    type?: string;
  }
  interface Error {
    status?: number;
  }
  interface ObjectConstructor {
    groupBy<T, K>(items: Iterable<T>, keySelector: (item: T) => K): Map<K, T[]>;
  }
  interface HTMLElement {
    closest(selector: string): Element | null;
  }
  // Fix FormDataEntryValue union with File - use intersection to add methods
  interface FormDataEntryValue {
    trim(): string;
    type?: string;
  }
  // Fix cookie sameSite type
  interface ResponseCookie {
    sameSite?: boolean | 'none' | 'lax' | 'strict';
  }
  // Fix CSS custom properties
  interface CSSStyleDeclaration {
    getPropertyValue(property: `--${string}`): string;
    setProperty(property: `--${string}`, value: string, priority?: string): void;
  }
  // Fix EventTarget closest
  interface EventTarget {
    closest(selector: string): Element | null;
  }
}

export {};
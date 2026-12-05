export {};
declare global {
  interface Window {
    __rejectCopy?: boolean;
    __copiedValue?: string;
    __bookingHidden?: boolean;
  }
}

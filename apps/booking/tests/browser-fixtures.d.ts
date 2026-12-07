// Globals installed only by Playwright's isolated browser fixtures.
interface Window {
  __rejectCopy?: boolean;
  __copiedValue?: string;
  __bookingHidden?: boolean;
}

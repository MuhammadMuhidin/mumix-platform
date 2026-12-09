// Canonical: design-system/copyright-year.mjs.
const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric' });

/** @param {Date} [date] */
export function copyrightYear(date = new Date()) {
  return formatter.format(date);
}

/**
 * Refresh at minute boundaries (including midnight WIB), and immediately
 * when a suspended/background page is restored. No timer runs on the server.
 * @param {() => void} callback
 * @param {Window} [win]
 * @param {Document} [doc]
 * @param {() => number} [now]
 */
export function subscribeCopyrightYear(callback, win = window, doc = document, now = () => Date.now()) {
  let timer = 0;
  function schedule() {
    win.clearTimeout(timer);
    timer = win.setTimeout(refresh, 60000 - (now() % 60000));
  }
  function refresh() {
    callback();
    schedule();
  }
  win.addEventListener('focus', refresh);
  win.addEventListener('pageshow', refresh);
  doc.addEventListener('visibilitychange', refresh);
  schedule();
  return () => {
    win.clearTimeout(timer);
    win.removeEventListener('focus', refresh);
    win.removeEventListener('pageshow', refresh);
    doc.removeEventListener('visibilitychange', refresh);
  };
}

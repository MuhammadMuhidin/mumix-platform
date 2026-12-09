import { copyrightYear, subscribeCopyrightYear } from './copyright-year.js';

export function initLandingCopyright(doc = document, win = window) {
  const update = () => {
    for (const element of doc.querySelectorAll('[data-mumix-copyright-year]')) {
      const year = copyrightYear();
      if (element.textContent !== year) element.textContent = year;
    }
  };
  update();
  return subscribeCopyrightYear(update, win, doc);
}

if (typeof document !== 'undefined') initLandingCopyright();

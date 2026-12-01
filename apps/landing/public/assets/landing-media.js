// Images may finish before this module executes (especially on warm cache).
export function initLandingMedia(doc) {
  for (const image of doc.querySelectorAll('img[data-mumix-media]')) {
    const finish = () => {
      image.removeAttribute('data-mumix-media-state');
      image.removeEventListener('load', finish);
      image.removeEventListener('error', finish);
    };
    if (image.complete) continue;
    image.addEventListener('load', finish);
    image.addEventListener('error', finish);
    image.setAttribute('data-mumix-media-state', 'loading');
    // Recheck after registering both listeners.
    if (image.complete) finish();
  }
}
if (typeof document !== 'undefined') initLandingMedia(document);

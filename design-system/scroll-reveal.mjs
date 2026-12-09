// Canonical viewport reveal. Content is visible until observation is available.
export function initScrollReveal(container) {
  const view = container?.ownerDocument.defaultView;
  if (!view || !('IntersectionObserver' in view) ||
      view.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  const targets = Array.from(container.querySelectorAll('[data-reveal], [data-reveal-group] > *'));
  const pending = new Set();
  const observer = new view.IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) reveal(entry.target);
    }
  }, { rootMargin: '0px 0px -48px 0px', threshold: 0.08 });

  function reveal(target) {
    if (!pending.delete(target)) return;
    target.classList.add('is-revealed');
    observer.unobserve(target);
  }

  function onFocus(event) {
    // Keyboard navigation must never leave a focused control invisible.
    for (const target of pending) {
      if (target.contains(event.target)) reveal(target);
    }
  }

  for (const target of targets) {
    // Preserve already visible content, including restored scroll positions.
    if (target.getBoundingClientRect().top < view.innerHeight * 0.9) continue;
    pending.add(target);
    target.classList.add('will-reveal');
    observer.observe(target);
  }
  container.addEventListener('focusin', onFocus);

  return () => {
    observer.disconnect();
    container.removeEventListener('focusin', onFocus);
    for (const target of targets) target.classList.remove('will-reveal', 'is-revealed');
    pending.clear();
  };
}

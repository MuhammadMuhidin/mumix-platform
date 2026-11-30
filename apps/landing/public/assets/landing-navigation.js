// Resolve the visible section independently of the last clicked URL hash.
export function selectSection(sections, {scrollY, maxScroll, activationY}) {
  if (scrollY <= 1) return sections[0].id;
  if (maxScroll > 2 && scrollY >= maxScroll - 2) return sections.at(-1).id;
  let active = sections[0].id;
  for (const section of sections) {
    if (section.top <= activationY) active = section.id;
  }
  return active;
}

export function initLandingNavigation(doc = document, win = window) {
  const nav = doc.querySelector('.mumix-product-nav');
  const header = doc.querySelector('.mumix-unified-header');
  if (!nav || !header) return;
  const entries = Array.from(nav.querySelectorAll('a[href^="#"]')).map(link => ({
    id: link.getAttribute('href').slice(1),
    link,
    section: doc.getElementById(link.getAttribute('href').slice(1)),
  }));
  if (entries.length !== 3 || entries.some(entry => !entry.section)) return;
  let active, pending, frame = 0, settleTimer;
  function show(id) {
    if (active === id) return;
    active = id;
    for (const entry of entries) {
      const selected = entry.id === id;
      if (selected) entry.link.setAttribute('aria-current', id === 'beranda' ? 'page' : 'location');
      else entry.link.removeAttribute('aria-current');
      entry.link.querySelector('svg')?.setAttribute('stroke-width', selected ? '2.8' : '1.5');
    }
  }
  function sync() {
    const root = doc.scrollingElement || doc.documentElement;
    const height = root.clientHeight;
    const headerBottom = Math.max(0, header.getBoundingClientRect().bottom);
    const dockHeight = win.getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().height : 0;
    // Switch when a section reaches the middle of the usable viewport, not its top quarter.
    const activationY = headerBottom + Math.max(0, height - headerBottom - dockHeight) * 0.5;
    show(selectSection(entries.map(({id, section}) => ({id, top: section.getBoundingClientRect().top})), {
      scrollY: root.scrollTop, maxScroll: Math.max(0, root.scrollHeight - height), activationY,
    }));
  }
  function schedule() {
    if (frame) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      if (!pending) sync();
    });
  }
  function release() {
    win.clearTimeout(settleTimer);
    pending = undefined;
    schedule();
  }
  function waitForScroll() {
    win.clearTimeout(settleTimer);
    settleTimer = win.setTimeout(release, 160);
  }
  function selectTarget(id) {
    pending = id;
    show(id);
    waitForScroll();
  }
  function onLocation() {
    const id = win.location.hash.slice(1);
    if (entries.some(entry => entry.id === id)) selectTarget(id);
    else release();
  }
  for (const {id, link} of entries) {
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      // Keep native anchor navigation, history and reduced-motion behavior.
      selectTarget(id);
    });
  }
  win.addEventListener('scroll', () => {
    if (pending) waitForScroll();
    else schedule();
  }, {passive: true});
  win.addEventListener('scrollend', release);
  win.addEventListener('wheel', release, {passive: true});
  win.addEventListener('touchstart', release, {passive: true});
  win.addEventListener('pointerdown', event => { if (!nav.contains(event.target)) release(); }, {passive: true});
  win.addEventListener('keydown', event => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) release();
  });
  win.addEventListener('hashchange', onLocation);
  win.addEventListener('popstate', onLocation);
  win.addEventListener('resize', release);
  win.addEventListener('pageshow', schedule);
  win.addEventListener('load', schedule);
  // Deep links and restored scroll positions are reconciled after layout.
  onLocation();
  if (!pending) sync();
}

if (typeof document !== 'undefined') initLandingNavigation();

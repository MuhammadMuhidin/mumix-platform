import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectSection, initLandingNavigation } from '../public/assets/landing-navigation.js';

const ids = ['beranda', 'produk', 'tentang'];
const select = (scrollY, tops, maxScroll = 2400) => selectSection(
  tops.map((top, i) => ({id: ids[i], top})), {scrollY, maxScroll, activationY: 200}
);
test('scrollspy follows sections in either direction and handles short final section', () => {
  assert.equal(select(0, [60,600,2300]), 'beranda');
  assert.equal(select(480, [-420,120,1820]), 'produk');
  assert.equal(select(2000, [-1940,-1400,300]), 'produk');
  assert.equal(select(2150, [-2090,-1550,150]), 'tentang');
  assert.equal(select(2400, [-2340,-1800,300]), 'tentang');
  assert.equal(select(480, [-420,120,1820]), 'produk');
  assert.equal(select(0, [60,600,2300]), 'beranda');
  assert.equal(select(0, [60,100,150], 0), 'beranda');
});

test('click stays selected during smooth scroll; scrolling and interruption reconcile selection', () => {
  const handlers = new Map(), frames = new Map(), timers = new Map();
  let seq = 0;
  const root = {clientHeight: 800, scrollHeight: 3200, scrollTop: 0};
  const links = ids.map(id => {
    const attrs = new Map([['href', '#' + id]]);
    const listeners = new Map();
    return {getAttribute: key => attrs.get(key), setAttribute: (k,v) => attrs.set(k,v),
      removeAttribute: k => attrs.delete(k), querySelector: () => null,
      addEventListener: (k,v) => listeners.set(k,v), click: () => listeners.get('click')({button:0})};
  });
  const nav = {querySelectorAll: () => links, getBoundingClientRect: () => ({height: 60}), contains: () => false};
  const doc = {scrollingElement: root, querySelector: s => s.includes('product-nav') ? nav : {getBoundingClientRect: () => ({bottom:60})},
    getElementById: id => ({getBoundingClientRect: () => ({top:[60,600,2700][ids.indexOf(id)] - root.scrollTop})})};
  const win = {location:{hash:''}, getComputedStyle: () => ({position:'fixed'}),
    addEventListener: (k,v) => handlers.set(k,v), requestAnimationFrame: cb => {frames.set(++seq,cb);return seq;},
    setTimeout: cb => {timers.set(++seq,cb);return seq;}, clearTimeout: id => timers.delete(id)};
  const flush = () => {for (const [id,cb] of frames) {frames.delete(id);cb();}};
  const current = () => links.filter(l => l.getAttribute('aria-current')).map(l => l.getAttribute('href'));
  initLandingNavigation(doc,win); flush();
  assert.deepEqual(current(), ['#beranda']);
  links[2].click(); assert.deepEqual(current(), ['#tentang']);
  root.scrollTop=600; handlers.get('scroll')(); flush();
  assert.deepEqual(current(), ['#tentang']);
  root.scrollTop=2400; handlers.get('scrollend')(); flush();
  assert.deepEqual(current(), ['#tentang']);
  root.scrollTop=600; handlers.get('scroll')(); flush();
  assert.deepEqual(current(), ['#produk']);
  // Tentang is already visible at the midpoint, before reaching the page bottom.
  root.scrollTop=2301; handlers.get('scroll')(); flush();
  assert.deepEqual(current(), ['#tentang']);
  root.scrollTop=2299; handlers.get('scroll')(); flush();
  assert.deepEqual(current(), ['#produk']);
  root.scrollTop=600; handlers.get('scroll')(); flush();
  links[0].click(); assert.deepEqual(current(), ['#beranda']);
  handlers.get('touchstart')(); flush();
  assert.deepEqual(current(), ['#produk']);
  win.location.hash='#tentang'; handlers.get('hashchange')();
  assert.deepEqual(current(), ['#tentang']);
  root.scrollTop=2400;
  for (const [id,cb] of [...timers]) {timers.delete(id);cb();}
  flush(); assert.deepEqual(current(), ['#tentang']);
});

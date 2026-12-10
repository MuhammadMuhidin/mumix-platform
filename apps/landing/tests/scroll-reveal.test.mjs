import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initScrollReveal } from '../public/assets/scroll-reveal.js';

function fixture({ reduced = false, supported = true } = {}) {
  const observers = [];
  const listeners = new Map();
  const target = (top) => {
    const classes = new Set();
    return { classes, classList: { add: (name) => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name)) },
      getBoundingClientRect: () => ({ top }), contains: (node) => node === 'control' };
  };
  const visible = target(100);
  const below = target(1100);
  const view = { innerHeight: 900, matchMedia: () => ({ matches: reduced }) };
  if (supported) view.IntersectionObserver = class {
    constructor(callback, options) { this.callback = callback; this.options = options; this.observed = new Set(); observers.push(this); }
    observe(element) { this.observed.add(element); }
    unobserve(element) { this.observed.delete(element); }
    disconnect() { this.observed.clear(); }
  };
  const root = {
    ownerDocument: { defaultView: view },
    querySelectorAll: () => [visible, below],
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: (name) => listeners.delete(name),
  };
  return { root, visible, below, observers, listeners };
}

test('scroll reveal observes only offscreen content and reveals once', () => {
  const { root, visible, below, observers, listeners } = fixture();
  const dispose = initScrollReveal(root);
  const observer = observers[0];
  assert.equal(visible.classes.size, 0);
  assert.deepEqual([...observer.observed], [below]);
  assert.ok(below.classes.has('will-reveal'));
  observer.callback([{ target: below, isIntersecting: false }]);
  assert.ok(!below.classes.has('is-revealed'));
  observer.callback([{ target: below, isIntersecting: true }]);
  assert.ok(below.classes.has('is-revealed'));
  assert.equal(observer.observed.size, 0);
  dispose();
  assert.equal(below.classes.size, 0);
  assert.equal(listeners.size, 0);
});

test('focused content reveals without waiting for scroll', () => {
  const { root, below, observers, listeners } = fixture();
  const dispose = initScrollReveal(root);
  listeners.get('focusin')({ target: 'control' });
  assert.ok(below.classes.has('is-revealed'));
  assert.equal(observers[0].observed.size, 0);
  dispose();
});

test('reduced motion and unsupported observers leave content visible', () => {
  for (const options of [{ reduced: true }, { supported: false }]) {
    const { root, below, observers, listeners } = fixture(options);
    initScrollReveal(root)();
    assert.equal(below.classes.size, 0);
    assert.equal(observers.length, 0);
    assert.equal(listeners.size, 0);
  }
  initScrollReveal(null)();
});

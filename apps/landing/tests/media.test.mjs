import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initLandingMedia } from '../public/assets/landing-media.js';
function fixture(complete = false) {
  const listeners = new Map(), attrs = new Map();
  return { complete, attrs, listeners,
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name, handler) => { if (listeners.get(name) === handler) listeners.delete(name); },
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: name => attrs.delete(name)
  };
}
const init = (...images) => initLandingMedia({ querySelectorAll: selector => {
  assert.equal(selector, 'img[data-mumix-media]');
  return images;
}});
test('skeleton appears only on pending images and clears on load or error independently', () => {
  const pending = fixture(), broken = fixture(), cached = fixture(true);
  init(pending, broken, cached);
  assert.equal(pending.attrs.get('data-mumix-media-state'), 'loading');
  assert.equal(broken.attrs.get('data-mumix-media-state'), 'loading');
  assert.equal(cached.attrs.size, 0);
  assert.equal(cached.listeners.size, 0);
  pending.listeners.get('load')();
  assert.equal(pending.attrs.size, 0);
  assert.equal(pending.listeners.size, 0);
  assert.equal(broken.attrs.get('data-mumix-media-state'), 'loading');
  broken.listeners.get('error')();
  assert.equal(broken.attrs.size, 0);
  assert.equal(broken.listeners.size, 0);
});
test('completion between initial check and listener registration cannot leave skeleton stuck', () => {
  const image = fixture();
  const add = image.addEventListener;
  image.addEventListener = (name, handler) => { add(name, handler); image.complete = true; };
  init(image);
  assert.equal(image.attrs.size, 0);
  assert.equal(image.listeners.size, 0);
});

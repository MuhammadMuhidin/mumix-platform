import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyrightYear, subscribeCopyrightYear } from '../public/assets/copyright-year.js';
import { initLandingCopyright } from '../public/assets/landing-copyright.js';

test('copyright year follows midnight Jakarta, not UTC or the device timezone', () => {
  assert.equal(copyrightYear(new Date('2026-12-31T16:59:59.999Z')), '2026');
  assert.equal(copyrightYear(new Date('2026-12-31T17:00:00.000Z')), '2027');
  assert.equal(copyrightYear(new Date('2027-12-31T17:00:00.000Z')), '2028');
});

test('year refresh aligns with midnight and resumes after background suspension', () => {
  let now=Date.parse('2026-12-31T16:59:59.900Z'), id=0, delay=0, year=copyrightYear(new Date(now));
  const timers=new Map(), listeners=new Map();
  const win={
    setTimeout(fn,ms){delay=ms;timers.set(++id,fn);return id;},
    clearTimeout(key){timers.delete(key);},
    addEventListener(name,fn){listeners.set(name,fn);},
    removeEventListener(name){listeners.delete(name);}
  };
  const doc={addEventListener:win.addEventListener,removeEventListener:win.removeEventListener};
  const stop=subscribeCopyrightYear(()=>{year=copyrightYear(new Date(now));},win,doc,()=>now);
  assert.equal(delay,100);
  now+=100;
  timers.get(id)();
  assert.equal(year,'2027');
  assert.equal(delay,60000);
  now=Date.parse('2027-12-31T17:00:01Z');
  listeners.get('pageshow')();
  assert.equal(year,'2028');
  stop();
  assert.equal(timers.size,0);
  assert.equal(listeners.size,0);
});

test('static landing replaces a stale build year immediately', () => {
  const element={textContent:'1999'};
  const doc={querySelectorAll:()=>[element],addEventListener(){},removeEventListener(){}};
  const win={setTimeout(){return 1;},clearTimeout(){},addEventListener(){},removeEventListener(){}};
  const stop=initLandingCopyright(doc,win);
  assert.equal(element.textContent,copyrightYear());
  stop();
});

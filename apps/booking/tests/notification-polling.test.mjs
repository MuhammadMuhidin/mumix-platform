import test from 'node:test';
import assert from 'node:assert/strict';
import {visiblePolling,beginRead,cancelRead,currentRead,finishRead,friendlyError,mutationError,responseJson} from '../src/domain/visible-polling.mjs';
function fixture(){
 const doc=new EventTarget();
 // @ts-expect-error - test fixture extends EventTarget with visibilityState
 doc.visibilityState='visible';
 const win=new EventTarget();
 // @ts-expect-error - test fixture extends EventTarget with navigator/setInterval/clearInterval
 win.navigator={onLine:true};
 let timer;
 // @ts-expect-error - test fixture extends EventTarget with setInterval/clearInterval
 win.setInterval=fn=>{timer=fn;return 1;};
 // @ts-expect-error - test fixture extends EventTarget with setInterval/clearInterval
 win.clearInterval=()=>{timer=null;};
 return {doc,win,tick:()=>timer?.()};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('polling pauses hidden/offline, resumes immediately, does not overlap and removes listeners',async()=>{
 const {doc,win,tick}=fixture();let calls=0,cancels=0,resolve;
 const stop=visiblePolling({document:doc,window:win,run:()=>{calls++;return new Promise(r=>{resolve=r;});},cancel:()=>{cancels++;resolve?.();}});
 assert.equal(calls,1);tick();tick();assert.equal(calls,1);
 doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));await settle();tick();assert.equal(calls,1);
 doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));assert.equal(calls,2);
 win.navigator.onLine=false;win.dispatchEvent(new Event('offline'));await settle();tick();assert.equal(calls,2);
 win.navigator.onLine=true;win.dispatchEvent(new Event('online'));assert.equal(calls,3);
 stop();await settle();win.dispatchEvent(new Event('pageshow'));tick();assert.equal(calls,3);assert.equal(cancels,3);
});
test('a forced read invalidates the old response and cleanup never clears the replacement',()=>{
 const ref={current:null},a=beginRead(ref);assert.equal(beginRead(ref),null);
 const b=beginRead(ref,true);assert.equal(a.signal.aborted,true);assert.equal(currentRead(ref,a),false);finishRead(ref,a);assert.equal(currentRead(ref,b),true);cancelRead(ref);assert.equal(currentRead(ref,b),false);
});
test('read errors are friendly and uncertain mutation results are never described as failed',async()=>{
 assert.match(friendlyError(new TypeError('fetch failed')),/Koneksi terganggu/);
 assert.match(mutationError(new TypeError('Failed to fetch')),/belum dapat dipastikan/);
 await assert.rejects(responseJson(new Response(JSON.stringify({error:'Jadwal tidak tersedia'}),{status:409})),e=>e.status===409&&mutationError(e)==='Jadwal tidak tersedia');
 await assert.rejects(responseJson(new Response('bad gateway',{status:502})),e=>e.status===502&&/belum dapat dipastikan/.test(mutationError(e)));
});

test('pagehide pauses even when visibility is still visible; pageshow resumes',async()=>{
 const {doc,win,tick}=fixture();let calls=0;
 const stop=visiblePolling({document:doc,window:win,run:async()=>{calls++;}});
 await settle();win.dispatchEvent(new Event('pagehide'));tick();await settle();assert.equal(calls,1);
 win.dispatchEvent(new Event('pageshow'));await settle();assert.equal(calls,2);stop();
});

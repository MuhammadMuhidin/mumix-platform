import {test} from "node:test";
import assert from "node:assert/strict";
import {ALERT_RATE,ALERT_SECONDS,ALERT_PULSES,cashierAlertSamples} from "../../src/modules/order/cashier-alert.ts";

test("Cashier Alert has the selected five pulses and silent gaps",()=>{
 const samples=cashierAlertSamples();
 assert.equal(samples.length,Math.round(ALERT_RATE*ALERT_SECONDS));
 assert.deepEqual(ALERT_PULSES.map(p=>p.hz),[1120,1120,1520,1120,1520]);
 let peak=0;
 for(const value of samples){assert.ok(Number.isFinite(value));peak=Math.max(peak,Math.abs(value));}
 assert.ok(peak>=.7&&peak<=.781);
 for(const pulse of ALERT_PULSES){
  const start=Math.round(pulse.start*ALERT_RATE),end=Math.round((pulse.start+pulse.duration)*ALERT_RATE);
  assert.ok(samples.slice(start,end).some(v=>Math.abs(v)>.7));
 }
 for(const time of [.22,.47,.8,1.12,1.45])assert.equal(samples[Math.round(time*ALERT_RATE)],0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionPreview,formatSubscriptionDate} from '../src/domain/subscription-preview.mjs';
const now=Date.parse('2026-12-01T14:47:00Z');
test('active monthly subscription preserves remaining time and adds exactly 30 days',()=>{
 const result=subscriptionPreview('2026-12-31T06:21:25Z',30,now);
 assert.equal(result.active,true);
 assert.equal(result.status,'Aktif');
 assert.equal(new Date(result.end).toISOString(),'2027-01-30T06:21:25.000Z');
 assert.equal(formatSubscriptionDate(result.end),'30 Jan 2027, 13:21 WIB');
});
test('expired, missing and exactly expired subscriptions start from activation time',()=>{
 for(const [expiry,status] of [[null,'Belum aktif'],['2026-11-30T06:00:00Z','Kedaluwarsa'],[new Date(now).toISOString(),'Kedaluwarsa']]){
  const result=subscriptionPreview(expiry,30,now);
  assert.equal(result.active,false);
  assert.equal(result.status,status);
  assert.equal(result.end,now+30*86400000);
 }
});
test('preview accepts database duration strings and formats WIB independently of browser zone',()=>{
 assert.equal(subscriptionPreview(null,'365',now).end,now+365*86400000);
 assert.equal(formatSubscriptionDate('2026-12-31T17:05:00Z'),'1 Jan 2027, 00:05 WIB');
 assert.equal(formatSubscriptionDate(null),'Belum aktif');
});

test('transaction type distinguishes first activation, renewal and reactivation',()=>{
 assert.equal(subscriptionPreview(null,30,now,0).transactionType,'Aktivasi pertama');
 assert.equal(subscriptionPreview(null,30,now,1).transactionType,'Aktivasi kembali');
 assert.equal(subscriptionPreview('2026-11-30T06:00:00Z',30,now,1).transactionType,'Aktivasi kembali');
 assert.equal(subscriptionPreview('2026-12-31T06:21:25Z',30,now,1).transactionType,'Perpanjangan');
});

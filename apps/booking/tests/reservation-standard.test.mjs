import test from 'node:test';
import assert from 'node:assert/strict';
import {reservationServiceError,reservationResourceError} from '../src/domain/reservation-standard.mjs';

const simple=()=>({durationMin:30,durationMax:30,durationStep:30,minParticipants:1,maxParticipants:1,groups:[{selection:'manual',resources:['a','b']}],config:{pricing:'session',perParticipant:false,rates:[],depositKind:'percent',settleBefore:'checkin',autoComplete:true,operatorOnlyReschedule:true,reschedule:{confirmation:'manual'},refundRules:[],noShowRefundPercent:null,fields:[]}});
test('one fixed exclusive allocation may be chosen from several resources',()=>{assert.equal(reservationServiceError(simple()),'');assert.equal(reservationResourceError({kind:'exclusive',capacity:1}),'');});
for(const [name,mutate] of [
 ['flexible duration',v=>{v.durationMax=60;}],
 ['duration step',v=>{v.durationStep=15;}],
 ['participants',v=>{v.maxParticipants=2;}],
 ['multi-resource',v=>{v.groups.push({selection:'manual',resources:['c']});}],
 ['auto allocation',v=>{v.groups[0].selection='either';}],
 ['hourly price',v=>{v.config.pricing='hour';}],
 ['participant price',v=>{v.config.perParticipant=true;}],
 ['time rates',v=>{v.config.rates=[{}];}],
 ['fixed deposit',v=>{v.config.depositKind='fixed';}],
 ['late settlement',v=>{v.config.settleBefore='complete';}],
 ['manual completion mode',v=>{v.config.autoComplete=false;}],
 ['public reschedule',v=>{v.config.operatorOnlyReschedule=false;}],
 ['automatic reschedule',v=>{v.config.reschedule.confirmation='auto';}],
 ['tiered refund',v=>{v.config.refundRules=[{minMinutes:30},{minMinutes:0}];}],
 ['no-show override',v=>{v.config.noShowRefundPercent=20;}],
 ['extra fields',v=>{v.config.fields=[{}];}],
])test('reject '+name,()=>{const v=simple();mutate(v);assert.notEqual(reservationServiceError(v),'');});
test('reject shared resource and capacity greater than one',()=>{assert.notEqual(reservationResourceError({kind:'shared',capacity:5}),'');assert.notEqual(reservationResourceError({kind:'exclusive',capacity:2}),'');});

import {cancellationActions} from '../src/domain/private-status.mjs';
import {policyView,reservationTerms} from '../src/domain/reservation-policy.mjs';
test('new policy allows changes through operator only; legacy guest requests remain valid',()=>{
 const now=Date.now(),data={status:'confirmed',start:new Date(now+3600000).toISOString(),reschedule:{enabled:true,maxChanges:1,cutoffMinutes:0,confirmation:'manual'},operatorOnlyReschedule:true};
 assert.equal(cancellationActions(data,{now}).canChange,false);
 assert.equal(cancellationActions(data,{now,operator:true}).canChange,true);
 assert.equal(cancellationActions({...data,operatorOnlyReschedule:undefined},{now}).canChange,true);
 assert.equal(policyView(data).operatorOnlyReschedule,true);
 assert.match(reservationTerms(data,0).find(x=>x[0]==='Ubah jadwal')[1],/Hubungi pengelola/);
});

import {businessPolicyFields,withBusinessReservationPolicy} from '../src/domain/reservation-standard.mjs';
import {businessReservationPolicy} from '../src/domain/config.mjs';
test('business policy is canonical and does not mutate snapshots or pricing',()=>{
 const original={...simple().config,depositValue:30,refundRules:[{minMinutes:60,percent:20}]};
 const policy={cancellationEnabled:true,refundPercent:75,rescheduleEnabled:true,cutoffMinutes:60,maxChanges:2};
 assert.ok(businessReservationPolicy.safeParse(policy).success);
 const result=withBusinessReservationPolicy(original,policy);
 assert.deepEqual(result.refundRules,[{minMinutes:0,percent:75}]);
 assert.equal(result.depositValue,30);assert.equal(result.reschedule.confirmation,'manual');
 assert.equal(original.refundRules[0].percent,20);
 assert.equal(businessPolicyFields().reschedule.enabled,false);
 assert.equal(businessReservationPolicy.safeParse({...policy,cancellationEnabled:false}).success,false);
 assert.equal(businessReservationPolicy.safeParse({...policy,maxChanges:0}).success,false);
});

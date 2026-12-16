import test from 'node:test';
import assert from 'node:assert/strict';
import {reservationServiceError,reservationResourceError} from '../src/domain/reservation-standard.mjs';

const simple=()=>({durationMin:30,durationMax:30,durationStep:30,minParticipants:1,maxParticipants:1,groups:[{selection:'manual',resources:['a','b']}],config:{pricing:'session',perParticipant:false,rates:[],depositKind:'percent',settleBefore:'checkin',autoComplete:true,reschedule:{confirmation:'manual'},refundRules:[],noShowRefundPercent:null,fields:[]}});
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
 ['automatic reschedule',v=>{v.config.reschedule.confirmation='auto';}],
 ['tiered refund',v=>{v.config.refundRules=[{minMinutes:30},{minMinutes:0}];}],
 ['no-show override',v=>{v.config.noShowRefundPercent=20;}],
 ['extra fields',v=>{v.config.fields=[{}];}],
])test('reject '+name,()=>{const v=simple();mutate(v);assert.notEqual(reservationServiceError(v),'');});
test('reject shared resource and capacity greater than one',()=>{assert.notEqual(reservationResourceError({kind:'shared',capacity:5}),'');assert.notEqual(reservationResourceError({kind:'exclusive',capacity:2}),'');});

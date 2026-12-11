import test from "node:test";
import assert from "node:assert/strict";
import { paymentFixture } from "../payment-fixture";
import { label, uid } from "../fixtures";
import { changePortal, portalSettings } from "@/modules/tenant/service";
import { publicPortal } from "@/modules/transparency/service";
import { listFinance, cashSummary } from "@/modules/finance/queries";

test("booking tidak menambah saldo, status mengikuti pembayaran dan pembatalan",async()=>{
 const {a,send,ids,pay,snapshot}=await paymentFixture();
 const key=uid(), input={action:"BOOK",id:ids[1],key};
 const booked=await send(input);
 assert.deepEqual(await send(input),booked);
 await assert.rejects(send({...input,key:uid()}),{status:409});
 assert.equal((await snapshot()).payments,0);
 assert.equal((await cashSummary(a.token)).balance,"0");
 assert.equal((await listFinance(a.token,{view:"bookings"})).rows[0].status,"BOOKED");
 await send({action:"CANCEL_BOOKING",id:booked.id});
 assert.equal((await listFinance(a.token,{view:"bookings"})).rows[0].status,"VOID");
 const again=await send({action:"BOOK",id:ids[1]});
 const paid=await send({...pay,invoiceIds:[ids[1]]});
 assert.equal((await listFinance(a.token,{view:"bookings"})).rows.find(r=>r.id===again.id)?.status,"PAID");
 assert.equal((await cashSummary(a.token)).balance,"500");
 await send({action:"REVERSE_PAYMENT",id:paid.id,date:pay.date,note:"Koreksi"});
 assert.equal((await listFinance(a.token,{view:"bookings"})).rows.find(r=>r.id===again.id)?.status,"BOOKED");
});

test("keterangan publik harus diisi terpisah dan tidak membocorkan catatan privat",async()=>{
 const {a,send}=await paymentFixture();
 const slug="description-"+label();
 const profile=await changePortal(a.token,{action:"SAVE",name:"Kas uji",slug},uid());
 await changePortal(a.token,{action:"PUBLISH",profileId:profile.id},uid());
 await changePortal(a.token,{action:"VISIBILITY",profileId:profile.id,expectedVisibility:(await portalSettings(a.token))!.visibilityVersion,
 visibility:{show_balance:false,show_movements:false,show_transactions:true,show_contributions:false,show_payment_status:false,show_reports:false,allow_proofs:false}},uid());
 const today=(await listFinance(a.token,{view:"ledger"})).today;
 const entry=await send({action:"OPENING",date:today,amount:"100",note:"CATATAN-PRIVAT"});
 await changePortal(a.token,{action:"PUBLIC_ENTRY",entryId:entry.id,visible:true,description:"Donasi"},uid());
 const snapshot=async()=>publicPortal(slug,label());
 const data=(await snapshot()).data?.transactions;
 assert.ok(data?.some(r=>r.description==="Donasi"));
 assert.ok(!JSON.stringify(data).includes("CATATAN-PRIVAT"));
 await changePortal(a.token,{action:"PUBLIC_ENTRY",entryId:entry.id,visible:true,description:""},uid());
 assert.ok((await snapshot()).data?.transactions?.every(r=>r.description===undefined));
});

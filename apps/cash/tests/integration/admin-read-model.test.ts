import test from "node:test";
import assert from "node:assert/strict";
import { foundation, uid, operator } from "../fixtures";
import { adminCustomers, adminMetrics, adminPlans, subscriptionChoices, adminHistory, adminAudit } from "../../src/modules/customer-admin/read-model";
import { changeAccount } from "../../src/modules/customer-admin/service";
import { changeSubscription } from "../../src/modules/subscription/service";

test("administrator read models preserve role isolation and distinguish account from subscription", async () => {
  const f=await foundation(), c=await f.customer(false);
  const filter={page:1,query:c.email};
  const pending=await adminCustomers(f.admin,{...filter,subscription:"PENDING"});
  assert.equal(pending.rows.length,1);
  assert.equal(pending.rows[0].id,c.id);
  assert.equal(pending.hasNext,false);
  assert.equal((await adminCustomers(f.admin,{...filter,subscription:"ACTIVE"})).rows.length,0);
  await changeSubscription(f.admin,{customerId:c.id,planId:f.plan,action:"ACTIVATE"},uid());
  const active=await adminCustomers(f.admin,{...filter,subscription:"ACTIVE"});
  assert.equal(active.rows[0].entitlement,"ACTIVE");
  assert.equal(active.rows[0].ending,true);
  assert.equal((await adminCustomers(f.admin,{...filter,subscription:"ENDING"})).rows.length,1);
  assert((await adminMetrics(f.admin)).active>=1);
  const history=await adminHistory(f.admin,c.id,1);
  assert.equal(history.customer?.email,c.email);
  assert.equal(history.rows[0].action,"ACTIVATE");
  assert.equal(history.rows[0].price,"100");
  const audit=await adminAudit(f.admin,{page:1,query:c.email,category:"SUBSCRIPTION",from:"",to:""});
  assert(audit.rows.some(row=>row.action==="SUBSCRIPTION_ACTIVATE"&&row.resource===c.email));
  assert(!JSON.stringify(audit).includes(c.credential));
  assert.equal((await adminCustomers(f.admin,{...filter,query:"' OR 1=1 --"})).rows.length,0);
  const choices=await subscriptionChoices(f.admin);
  assert(choices.every((p,i)=>p.available&&(i===0||BigInt(choices[i-1].price)<=BigInt(p.price))));
  await assert.rejects(adminCustomers(c.token,filter),{status:403});
  await assert.rejects(adminMetrics(c.token),{status:403});
  await assert.rejects(adminPlans(c.token,1),{status:403});
  await assert.rejects(subscriptionChoices(c.token),{status:403});
  await assert.rejects(adminHistory(c.token,c.id,1),{status:403});
  await assert.rejects(adminAudit(c.token,{page:1,query:"",category:"",from:"",to:""}),{status:403});
  await changeAccount(f.admin,{customerId:c.id,action:"SUSPEND"},uid());
  assert.equal((await adminCustomers(f.admin,{...filter,account:"SUSPENDED"})).rows[0].entitlement,"ACTIVE");
  assert.equal((await adminCustomers(f.admin,{...filter,account:"SUSPENDED",subscription:"ACTIVE"})).rows.length,1);
  await changeAccount(f.admin,{customerId:c.id,action:"RESTORE"},uid());
  const pool=operator();
  try {
    await pool.query("UPDATE subscriptions SET starts_at=now()-interval '8 days',ends_at=now()-interval '1 second' WHERE tenant_id=$1",[c.tenant]);
    assert.equal((await adminCustomers(f.admin,{...filter,subscription:"EXPIRED"})).rows.length,1);
  } finally {await pool.end();}
});

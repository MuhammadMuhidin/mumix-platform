import {test} from "node:test";
import assert from "node:assert/strict";
import {findSnapshot,sameSelection} from "../../src/modules/order/snapshot.ts";
const old={lineId:"line-1",menuId:"m",variantId:"v",additionIds:["a","b"],unitPrice:10000};
test("snapshot follows line identity and matching selection, not the first matching menu",()=>{
 const second={...old,lineId:"line-2",unitPrice:12000};
 assert.equal(findSnapshot({...old,lineId:"line-2",additionIds:["b","a"]},[old,second])?.unitPrice,12000);
 assert.equal(findSnapshot({menuId:"m",variantId:"v",additionIds:["a","b"]},[old]),undefined);
 assert.equal(findSnapshot({...old,variantId:"changed"},[old]),undefined);
 assert.throws(()=>findSnapshot({...old,lineId:"other-order-line"},[old]));
 assert.equal(sameSelection(old,{...old,additionIds:["a"]}),false);
});

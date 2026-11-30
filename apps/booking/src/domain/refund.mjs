export function refundAmount(rules,startsAt,now,net,alreadyDue=0){
 if(!Number.isSafeInteger(net)||net<0||!Number.isSafeInteger(alreadyDue)||alreadyDue<0||alreadyDue>net)throw new Error('Invalid balance');
 const remaining=Math.floor((startsAt-now)/60000);
 const rule=[...rules].sort((a,b)=>b.minMinutes-a.minMinutes).find(r=>remaining>=r.minMinutes);
 // A zero-minute rule also covers cancellations at/after start, including no-show.
 const pct=rule?.percent??rules.find(r=>r.minMinutes===0)?.percent??0;
 const amount=Number((BigInt(net)*BigInt(pct)+50n)/100n);
 return Math.min(net-alreadyDue,amount);
}

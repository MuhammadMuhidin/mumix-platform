// Keep monetary differences and percentage rounding in integer arithmetic.
export function revenueChange(current:bigint,previous:bigint){
 const delta=current-previous;
 const amount=delta<0n?-delta:delta;
 if(previous===0n)return {kind:"unavailable" as const,amount,percent:null};
 if(delta===0n)return {kind:"same" as const,amount,percent:null};
 const tenths=(amount*1000n+previous/2n)/previous;
 const percent=tenths===0n?"<0,1%":(tenths/10n).toLocaleString("id-ID")+(tenths%10n?","+String(tenths%10n):"")+"%";
 return {kind:delta>0n?"up" as const:"down" as const,amount,percent};
}

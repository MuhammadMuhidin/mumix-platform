/** UI percentage <-> persisted integer basis points. No floating-point rounding. */
export function formatPercentage(bps:number):string{
 if(!Number.isInteger(bps)||bps<0||bps>10000)throw new RangeError("Invalid basis points");
 const whole=Math.floor(bps/100),fraction=String(bps%100).padStart(2,"0").replace(/0+$/,"");
 return fraction?whole+"."+fraction:String(whole);
}
export function percentageToBps(value:unknown):number{
 if(typeof value!=="string")throw new RangeError("Invalid percentage");
 const match=/^([0-9]{1,3})(?:[.,]([0-9]{1,2}))?$/.exec(value.trim());
 if(!match)throw new RangeError("Invalid percentage");
 const bps=Number(match[1])*100+Number((match[2]??"").padEnd(2,"0"));
 if(bps>10000)throw new RangeError("Invalid percentage");
 return bps;
}

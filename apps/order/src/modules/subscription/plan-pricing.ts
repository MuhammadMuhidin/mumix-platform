// Subscription presentation only; charges always use the stored sale price.
export function savingsTenths(price:bigint, regular:bigint|null):number|null {
 if(regular===null||price<0n||regular<=price)return null;
 const rounded=Number(((regular-price)*1000n+regular/2n)/regular);
 // Do not advertise 100% savings when a positive amount is still payable.
 return price>0n?Math.min(999,rounded):rounded;
}
export function monthlyEquivalent(price:bigint,days:number):bigint|null {
 if(!Number.isInteger(days)||days<=30||price<0n)return null;
 const divisor=days===365?12n:BigInt(days);
 const numerator=days===365?price:price*30n;
 return (numerator+divisor/2n)/divisor;
}

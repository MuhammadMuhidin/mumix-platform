// Presentation only: subscription activation continues using packages.price.
export function savingsTenths(price,regular){
 const p=BigInt(price);if(regular==null)return null;
 const r=BigInt(regular);if(p<0n||r<=p)return null;
 const rounded=Number(((r-p)*1000n+r/2n)/r);
 return p>0n?Math.min(999,rounded):rounded;
}
export function monthlyEquivalent(price,days){
 const p=BigInt(price);if(!Number.isInteger(days)||days<=30||p<0n)return null;
 const divisor=days===365?12n:BigInt(days),numerator=days===365?p:p*30n;
 return (numerator+divisor/2n)/divisor;
}

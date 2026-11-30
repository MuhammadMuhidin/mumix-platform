export type Selection={menuId:string;variantId:string|null;additionIds:readonly string[]};
export type Snapshot=Selection&{lineId:string;unitPrice:number};
export function sameSelection(a:Selection,b:Selection){
 if(a.menuId!==b.menuId||a.variantId!==b.variantId||a.additionIds.length!==b.additionIds.length)return false;
 const left=[...a.additionIds].sort(),right=[...b.additionIds].sort();
 return left.every((id,i)=>id===right[i]);
}
// An existing line may preserve its issued price only once, and only for its original selection.
export function findSnapshot<T extends Snapshot>(line:Selection&{lineId?:string},snapshots:readonly T[]):T|undefined{
 if(!line.lineId)return undefined;
 const old=snapshots.find(s=>s.lineId===line.lineId);
 if(!old)throw new Error("Baris pesanan tidak valid.");
 return sameSelection(line,old)?old:undefined;
}

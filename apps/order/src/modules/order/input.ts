import {z} from "zod";
export const orderInput=z.strictObject({
 requestKey:z.uuid(),receiptToken:z.string().regex(/^[a-f0-9]{64}$/),
 guestName:z.string().trim().max(100),
 expectedTotal:z.number().int().min(0).max(1_000_000_000_000),
 lines:z.array(z.strictObject({lineId:z.uuid().optional(),menuId:z.uuid(),variantId:z.uuid().nullable(),additionIds:z.array(z.uuid()).max(50).refine(v=>new Set(v).size===v.length),quantity:z.number().int().min(1).max(100),note:z.string().trim().max(500)})).min(1).max(100).refine(lines=>{const ids=lines.flatMap(l=>l.lineId?[l.lineId]:[]);return new Set(ids).size===ids.length;}),
});
export type OrderInput=z.infer<typeof orderInput>;
export type CartLine=OrderInput["lines"][number];
export type CatalogOption={id:string;name:string;kind:"VARIANT"|"ADDITION";price:number;available:boolean};
export type CatalogItem={id:string;name:string;category:string;description:string;hasPhoto:boolean;price:number;available:boolean;options:CatalogOption[]};
export type Catalog={name:string;tableName:string;open:boolean;items:CatalogItem[];policy:{serviceBps:number;taxBps:number;taxBase:"SUBTOTAL"|"SUBTOTAL_WITH_SERVICE"}};

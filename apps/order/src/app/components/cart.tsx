"use client";
import {useRef,useState,useSyncExternalStore} from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
import type {Catalog,CartLine,CatalogItem} from "@/modules/order/input";
import {orderInput} from "@/modules/order/input";
import {calculateTotals} from "@/modules/order/pricing";
type Draft={lines:CartLine[];guestName:string;requestKey:string;receiptToken:string;updatedAt:number};
type Mode={mode:"QR";slug:string;token:string}|{mode:"CASHIER";tables:{id:string;name:string}[]}|{mode:"EDIT";orderId:string;version:number;initial:CartLine[];guestName:string;snapshots:{menuId:string;variantId:string|null;additionIds:string[];unitPrice:number}[]};
const empty="";
function subscribe(cb:()=>void){window.addEventListener("storage",cb);window.addEventListener("order-cart",cb);return()=>{window.removeEventListener("storage",cb);window.removeEventListener("order-cart",cb);};}
function load(key:string){try{return localStorage.getItem(key)??empty;}catch{return empty;}}
function save(key:string,value:string){try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);window.dispatchEvent(new Event("order-cart"));}catch{/* browser storage unavailable */}}
function fresh(lines:CartLine[]=[],guestName=""):Draft{return {lines,guestName,requestKey:crypto.randomUUID(),receiptToken:Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join(""),updatedAt:Date.now()};}
function parse(raw:string):Draft|null{try{const v=JSON.parse(raw) as Draft;const age=Date.now()-v.updatedAt;if(!Number.isFinite(age)||age<0||age>=86400000||!Array.isArray(v.lines))return null;const parsed=orderInput.safeParse({requestKey:v.requestKey,receiptToken:v.receiptToken,guestName:v.guestName,expectedTotal:0,lines:v.lines});return parsed.success?v:null;}catch{return null;}}
const rupiah=(n:number)=>"Rp"+n.toLocaleString("id-ID");
function Item({item,add,photoUrl}:{item:CatalogItem;add:(line:CartLine)=>void;photoUrl:string}){
 const [variant,setVariant]=useState("");
 const [extras,setExtras]=useState<string[]>([]);
 const [note,setNote]=useState("");
 const variants=item.options.filter(o=>o.kind==="VARIANT");
 const additions=item.options.filter(o=>o.kind==="ADDITION");
 const available=item.available&&(!variants.length||variants.some(v=>v.id===variant&&v.available));
 return <article className="panel stack">{item.hasPhoto?<Image unoptimized src={photoUrl} width={360} height={220} alt={item.name} style={{width:"100%",height:180,objectFit:"cover",borderRadius:8}}/>:null}<div className="summary"><strong>{item.name}</strong><span>{rupiah(item.price)}</span></div>{item.description?<p className="muted">{item.description}</p>:null}{variants.length?<label className="label">Variasi<select value={variant} onChange={e=>setVariant(e.target.value)}><option value="">Pilih variasi</option>{variants.map(v=><option key={v.id} value={v.id} disabled={!v.available}>{v.name} · {rupiah(v.price)}{v.available?"":" · Habis"}</option>)}</select></label>:null}{additions.map(o=><label key={o.id}><input type="checkbox" style={{width:"auto",minHeight:0}} disabled={!o.available} checked={extras.includes(o.id)} onChange={e=>setExtras(old=>e.target.checked?[...old,o.id]:old.filter(id=>id!==o.id))}/> {o.name} (+{rupiah(o.price)})</label>)}<label className="label">Catatan<input value={note} onChange={e=>setNote(e.target.value)} maxLength={500}/></label><button disabled={!available} onClick={()=>{add({menuId:item.id,variantId:variant||null,additionIds:extras,quantity:1,note});setNote("");}}>{item.available?"Tambah":"Habis"}</button></article>;
}
export default function Cart({catalog,mode}:{catalog:Catalog;mode:Mode}){
 const router=useRouter();
 const key=mode.mode==="QR"?"mumix-order:cart:"+mode.slug+":"+mode.token:"";
 const stored=useSyncExternalStore(subscribe,()=>key?load(key):empty,()=>empty);
 const [local,setLocal]=useState<Draft|null>(null);
 const [table,setTable]=useState("");
 const [query,setQuery]=useState("");
 const [busy,setBusy]=useState(false);
 const submission=useRef(false);
 const [error,setError]=useState("");
 const draft=local??parse(stored);
 const lines=draft?.lines??(mode.mode==="EDIT"?mode.initial:[]);
 const guestName=draft?.guestName??(mode.mode==="EDIT"?mode.guestName:"");
 function update(next:CartLine[],name=guestName){
  const value=fresh(next,name);
  setLocal(value);if(key)save(key,JSON.stringify(value));
 }
 const prices=lines.map(line=>{
  const m=catalog.items.find(x=>x.id===line.menuId);
  const variant=m?.options.find(x=>x.id===line.variantId&&x.kind==="VARIANT");
  const additions=line.additionIds.map(id=>m?.options.find(x=>x.id===id&&x.kind==="ADDITION"));
  const valid=Boolean(m?.available)&&(!line.variantId||Boolean(variant?.available))&&(!m?.options.some(o=>o.kind==="VARIANT")||Boolean(variant))&&additions.every(a=>a?.available);
  const snapshot=mode.mode==="EDIT"?mode.snapshots.find(x=>x.menuId===line.menuId&&x.variantId===line.variantId&&[...x.additionIds].sort().join()===[...line.additionIds].sort().join()):undefined;
  return {valid,name:m?.name??"Menu tidak tersedia",variant:variant?.name,quantity:line.quantity,unitPrice:snapshot?.unitPrice??variant?.price??m?.price??0,additions:snapshot?[]:additions.map(a=>a?.price??0)};
 });
 let total:ReturnType<typeof calculateTotals>|null=null;
 try{if(prices.length&&prices.every(p=>p.valid))total=calculateTotals(prices,catalog.policy);}catch{}
 async function submit(){
  if(!total||submission.current)return;
  submission.current=true;setBusy(true);setError("");
  const current=draft??fresh(lines,guestName);
  setLocal(current);if(key)save(key,JSON.stringify(current));
  try{
   const order={requestKey:current.requestKey,receiptToken:current.receiptToken,guestName,expectedTotal:total.total,lines};
   const payload=mode.mode==="QR"?{...mode,order}:mode.mode==="CASHIER"?{mode:"CASHIER",tableId:table||null,order}:{mode:"EDIT",orderId:mode.orderId,version:mode.version,order};
   const response=await fetch("/api/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const result=await response.json() as {id?:string;error?:string};
   if(!response.ok||!result.id)throw Error(result.error??"Gagal menyimpan.");
   if(key){save(key,"");save(key+":last",current.receiptToken);}
   setLocal(null);
   router.push(mode.mode==="QR"?"/receipt/"+current.receiptToken:"/dashboard/orders/"+result.id);
  }catch(e){setError(e instanceof Error?e.message:"Koneksi terputus. Coba lagi tanpa mengubah pesanan.");}finally{submission.current=false;setBusy(false);}
 }
 return <><p className="muted">{catalog.tableName}</p><h1>{catalog.name}</h1>{!catalog.open&&mode.mode!=="EDIT"?<p role="status">Pemesanan sedang ditutup.</p>:null}{mode.mode==="CASHIER"?<label className="label">Meja<select value={table} onChange={e=>setTable(e.target.value)}><option value="">Bawa pulang</option>{mode.tables.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>:null}<label className="label">Cari menu<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nama menu atau kategori"/></label>
 <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="grid">{catalog.items.filter(m=>(m.name+" "+m.category).toLowerCase().includes(query.toLowerCase())).map(item=><Item key={item.id} item={item} photoUrl={"/api/menu-photo/"+item.id+(mode.mode==="QR"?"?"+new URLSearchParams({slug:mode.slug,token:mode.token}).toString():"")} add={l=>update([...lines,l])}/>)}</div>
 <section className="panel stack"><h2>Keranjang ({lines.length})</h2>{lines.map((line,i)=><div className="panel" key={i}><strong>{prices[i]?.name}</strong><p className="muted">{prices[i]?.variant} {line.note}</p>{!prices[i]?.valid?<p className="error">Pilihan tidak tersedia. Hapus dan pilih ulang.</p>:null}<label className="label">Jumlah<input type="number" min={1} max={100} value={line.quantity} onChange={e=>{const quantity=Number(e.target.value);if(Number.isInteger(quantity)&&quantity>=1&&quantity<=100)update(lines.map((l,j)=>i===j?{...l,quantity}:l));}}/></label><button className="secondary" onClick={()=>update(lines.filter((_,j)=>i!==j))}>Hapus</button></div>)}<label className="label">Nama panggilan (opsional)<input value={guestName} maxLength={100} onChange={e=>update(lines,e.target.value)}/></label>{total?<><p>Subtotal {rupiah(total.subtotal)} · Layanan {rupiah(total.serviceFee)} · Pajak {rupiah(total.tax)}</p><h2>Total {rupiah(total.total)}</h2></>:null}{error?<p role="alert" className="error">{error}</p>:null}<button onClick={submit} disabled={!total||(!catalog.open&&mode.mode!=="EDIT")||busy}>{busy?"Menyimpan...":mode.mode==="EDIT"?"Simpan perubahan":"Buat pesanan"}</button></section></fieldset>{key?<button className="secondary" onClick={()=>{const last=load(key+":last");if(/^[a-f0-9]{64}$/.test(last))router.push("/receipt/"+last);else setError("Belum ada pesanan terakhir.");}}>Lihat pesanan terakhir</button>:null}</>;
}

"use client";
import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
import {Icon} from "./icons";
import type {Catalog,CartLine,CatalogItem} from "@/modules/order/input";
import {orderInput} from "@/modules/order/input";
import {calculateTotals} from "@/modules/order/pricing";
import {findSnapshot,type Snapshot} from "@/modules/order/snapshot";
type Draft={lines:CartLine[];guestName:string;requestKey:string;receiptToken:string;updatedAt:number};
type Mode={mode:"QR";slug:string;token:string}|{mode:"CASHIER";tables:{id:string;name:string}[]}|{mode:"EDIT";orderId:string;version:number;initial:CartLine[];guestName:string;snapshots:Snapshot[]};
const empty="";
function subscribe(cb:()=>void){window.addEventListener("storage",cb);window.addEventListener("order-cart",cb);return()=>{window.removeEventListener("storage",cb);window.removeEventListener("order-cart",cb);};}
function load(key:string){try{return localStorage.getItem(key)??empty;}catch{return empty;}}
function save(key:string,value:string){try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);window.dispatchEvent(new Event("order-cart"));return true;}catch{return false;}}
function fresh(lines:CartLine[]=[],guestName=""):Draft{return {lines,guestName,requestKey:crypto.randomUUID(),receiptToken:Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join(""),updatedAt:Date.now()};}
function parse(raw:string):Draft|null{try{const v=JSON.parse(raw) as Draft;const age=Date.now()-v.updatedAt;if(!Number.isFinite(age)||age<0||age>=86400000||!Array.isArray(v.lines))return null;const parsed=orderInput.safeParse({requestKey:v.requestKey,receiptToken:v.receiptToken,guestName:v.guestName,expectedTotal:0,lines:v.lines.length?v.lines:[{menuId:"00000000-0000-4000-8000-000000000000",variantId:null,additionIds:[],quantity:1,note:""}]});return parsed.success?v:null;}catch{return null;}}
const rupiah=(n:number)=>"Rp"+n.toLocaleString("id-ID");
function Item({item,add,photoUrl}:{item:CatalogItem;add:(line:CartLine)=>void;photoUrl:string}){
 const [variant,setVariant]=useState("");
 const [extras,setExtras]=useState<string[]>([]);
 const [note,setNote]=useState("");
 const variants=item.options.filter(o=>o.kind==="VARIANT");
 const additions=item.options.filter(o=>o.kind==="ADDITION");
 const available=item.available&&(!variants.length||variants.some(v=>v.id===variant&&v.available));
 return <article className="panel menu-card">{item.hasPhoto?<Image unoptimized src={photoUrl} width={360} height={220} alt={item.name} className="menu-image"/>:null}<div className="summary"><h3>{item.name}</h3>{!item.available?<span className="badge danger">Habis</span>:null}</div><span className="menu-price">{variants.length?"Mulai dari ":""}{rupiah(variants.length?Math.min(...variants.map(v=>v.price)):item.price)}</span>{item.description?<p className="menu-description">{item.description}</p>:null}{variants.length?<label className="label">Variasi<select value={variant} onChange={e=>setVariant(e.target.value)}><option value="">Pilih variasi</option>{variants.map(v=><option key={v.id} value={v.id} disabled={!v.available}>{v.name} · {rupiah(v.price)}{v.available?"":" · Habis"}</option>)}</select></label>:null}{additions.length>0?<details><summary>Tambahan ({extras.length})</summary><div className="stack">{additions.map(o=><label key={o.id}><input type="checkbox" disabled={!o.available} checked={extras.includes(o.id)} onChange={e=>setExtras(old=>e.target.checked?[...old,o.id]:old.filter(id=>id!==o.id))}/> {o.name} (+{rupiah(o.price)})</label>)}</div></details>:null}<details><summary>Catatan pesanan {note?"· Terisi":""}</summary><label className="label">Catatan<input value={note} onChange={e=>setNote(e.target.value)} maxLength={500} placeholder="Contoh: tidak pedas"/></label></details><button disabled={!available||extras.some(id=>!additions.some(o=>o.id===id&&o.available))} onClick={()=>{add({menuId:item.id,variantId:variant||null,additionIds:extras,quantity:1,note});setNote("");}}><Icon name="plus" size={16}/>{item.available?"Tambah":"Habis"}</button></article>;
}
export default function Cart({catalog,mode}:{catalog:Catalog;mode:Mode}){
 const router=useRouter();
 const key=mode.mode==="QR"?"mumix-order:cart:"+mode.slug+":"+mode.token:"";
 // Remove obsolete receipt shortcuts from earlier releases, without touching active drafts.
 useEffect(()=>{
  if(!key)return;
  try{
   for(let i=localStorage.length-1;i>=0;i--){
    const entry=localStorage.key(i);
    if(entry?.startsWith("mumix-order:cart:")&&entry.endsWith(":last"))localStorage.removeItem(entry);
   }
  }catch{/* Storage may be disabled. */}
 },[key]);
 const stored=useSyncExternalStore(subscribe,()=>key?load(key):empty,()=>empty);
 const [local,setLocal]=useState<Draft|null>(null);
 const [table,setTable]=useState("");
 const [query,setQuery]=useState("");
 const [category,setCategory]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const submission=useRef(false);
 const dockRef=useRef<HTMLAnchorElement>(null);
 const [error,setError]=useState("");
 const draft=local??parse(stored);
 const lines=draft?.lines??(mode.mode==="EDIT"?mode.initial:[]);
 const guestName=draft?.guestName??(mode.mode==="EDIT"?mode.guestName:"");
 const hasItems=lines.length>0;
 useEffect(()=>{
  const dock=dockRef.current;
  const cart=dock?.parentElement;
  if(!hasItems||!dock||!cart)return;
  const measure=()=>cart.style.setProperty("--cart-dock-height",dock.getBoundingClientRect().height+"px");
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(dock);
  return()=>{observer.disconnect();cart.style.removeProperty("--cart-dock-height");};
 },[hasItems]);
 function update(next:CartLine[],name=guestName){
  if(next.length>100){setError("Maksimal 100 baris pesanan.");return;}
  const value=fresh(next,name);
  setLocal(key&&save(key,JSON.stringify(value))?null:value);
 }
 const prices=lines.map(line=>{
  const m=catalog.items.find(x=>x.id===line.menuId);
  const variant=m?.options.find(x=>x.id===line.variantId&&x.kind==="VARIANT");
  const additions=line.additionIds.map(id=>m?.options.find(x=>x.id===id&&x.kind==="ADDITION"));
  const valid=Boolean(m?.available)&&(!line.variantId||Boolean(variant?.available))&&(!m?.options.some(o=>o.kind==="VARIANT")||Boolean(variant))&&additions.every(a=>a?.available);
  const snapshot=mode.mode==="EDIT"?findSnapshot(line,mode.snapshots):undefined;
  return {valid,name:m?.name??"Menu tidak tersedia",variant:variant?.name,extras:additions.flatMap(a=>a?[a.name]:[]),quantity:line.quantity,unitPrice:snapshot?.unitPrice??variant?.price??m?.price??0,additions:snapshot?[]:additions.map(a=>a?.price??0)};
 });
 let total:ReturnType<typeof calculateTotals>|null=null;
 try{if(prices.length&&prices.every(p=>p.valid))total=calculateTotals(prices,catalog.policy);}catch{}
 async function submit(){
  if(!total||submission.current)return;
  submission.current=true;setBusy(true);setError("");
  const current=draft??fresh(lines,guestName);
  if(key&&local===null&&parse(load(key))?.requestKey!==current.requestKey){
   submission.current=false;setBusy(false);setError("Keranjang berubah di tab lain. Periksa kembali pesanan.");return;
  }
  try{
   const order={requestKey:current.requestKey,receiptToken:current.receiptToken,guestName,expectedTotal:total.total,lines};
   const payload=mode.mode==="QR"?{...mode,order}:mode.mode==="CASHIER"?{mode:"CASHIER",tableId:table||null,order}:{mode:"EDIT",orderId:mode.orderId,version:mode.version,order};
   const response=await fetch("/api/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const result=await response.json() as {id?:string;error?:string};
   if(!response.ok||!result.id)throw Error(result.error??"Gagal menyimpan.");
   if(key&&parse(load(key))?.requestKey===current.requestKey)save(key,"");
   // Keep the synchronous submission guard until navigation unmounts this cart.
   router.push(mode.mode==="QR"?"/receipt/"+current.receiptToken:"/dashboard/orders/"+result.id);
  }catch(e){setError(e instanceof Error?e.message:"Koneksi terputus. Coba lagi tanpa mengubah pesanan.");submission.current=false;setBusy(false);}
 }
 const categories=[...new Set(catalog.items.map(m=>m.category))];
 const visible=catalog.items.filter(m=>(!category||m.category===category)&&(m.name+" "+m.category).toLowerCase().includes(query.toLowerCase()));
 const quantity=lines.reduce((n,l)=>n+l.quantity,0);
 function setQuantity(index:number,value:number){if(Number.isInteger(value)&&value>=1&&value<=100)update(lines.map((l,i)=>i===index?{...l,quantity:value}:l));}
 return <div className="cart-page"><div className="cart-heading"><div className="summary"><div className="stack"><p className="eyebrow">{mode.mode==="EDIT"?"Ubah pesanan":mode.mode==="CASHIER"?"Pesanan kasir":"Menu digital"}</p><h1>{catalog.name}</h1></div><span className="badge"><Icon name="qr" size={16}/>{catalog.tableName}</span></div>{!catalog.open&&mode.mode!=="EDIT"?<p role="status" className="notice">Pemesanan sedang ditutup. Menu tetap dapat dilihat.</p>:<p className="muted">{mode.mode==="QR"?"Pilih menu, periksa keranjang, lalu tunjukkan nomor pesanan kepada kasir.":"Pilih menu dan pastikan rincian pesanan sesuai permintaan pengunjung."}</p>}{mode.mode==="CASHIER"?<label className="label">Meja<select disabled={busy} value={table} onChange={e=>setTable(e.target.value)}><option value="">Bawa pulang</option>{mode.tables.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>:null}</div>
 <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="cart-layout"><div className="stack"><label className="label">Cari menu<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nama menu atau kategori"/></label><div className="category-tabs" role="group" aria-label="Kategori menu"><button type="button" aria-pressed={category===null} onClick={()=>setCategory(null)}>Semua</button>{categories.map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div><p className="small">{visible.length} menu</p>{visible.length?<div className="menu-grid">{visible.map(item=><Item key={item.id} item={item} photoUrl={"/api/menu-photo/"+item.id+(mode.mode==="QR"?"?"+new URLSearchParams({slug:mode.slug,token:mode.token}).toString():"")} add={l=>update([...lines,l])}/>)}</div>:<div className="empty-state"><Icon name="search" size={28}/><strong>Menu tidak ditemukan</strong><p>Coba nama atau kategori lain.</p></div>}</div>
 <section className="panel cart-summary" id="keranjang" aria-labelledby="cart-title"><div className="summary"><h2 id="cart-title">Keranjang ({lines.length})</h2><span className="badge">{quantity} item</span></div>{!lines.length?<div className="empty-state"><Icon name="bag" size={28}/><strong>Keranjang masih kosong</strong><p>Tambahkan menu pilihan Anda.</p></div>:null}{lines.map((line,i)=><div className="cart-line" key={i}><div className="summary"><strong>{prices[i]?.name}</strong><strong>{rupiah((prices[i].unitPrice+prices[i].additions.reduce((n,v)=>n+v,0))*line.quantity)}</strong></div>{prices[i]?.variant?<p className="small">{prices[i].variant}</p>:null}{prices[i]?.extras.length?<p className="small">+ {prices[i].extras.join(", ")}</p>:null}{line.note?<p className="small">Catatan: {line.note}</p>:null}{!prices[i]?.valid?<p className="error">Pilihan tidak tersedia. Hapus dan pilih ulang.</p>:null}<div className="summary"><div className="quantity"><button type="button" aria-label={"Kurangi "+prices[i]?.name} disabled={line.quantity<=1} onClick={()=>setQuantity(i,line.quantity-1)}><Icon name="minus" size={16}/></button><input type="number" aria-label={"Jumlah "+prices[i]?.name} min={1} max={100} value={line.quantity} onChange={e=>setQuantity(i,Number(e.target.value))}/><button type="button" aria-label={"Tambah jumlah "+prices[i]?.name} disabled={line.quantity>=100} onClick={()=>setQuantity(i,line.quantity+1)}><Icon name="plus" size={16}/></button></div><button type="button" className="text-button" onClick={()=>update(lines.filter((_,j)=>i!==j))}>Hapus</button></div></div>)}<label className="label">Nama panggilan (opsional)<input value={guestName} maxLength={100} onChange={e=>update(lines,e.target.value)} placeholder="Nama untuk memudahkan kasir"/></label>{total?<div className="totals"><div className="summary"><span>Subtotal</span><strong>{rupiah(total.subtotal)}</strong></div><div className="summary"><span>Biaya layanan</span><strong>{rupiah(total.serviceFee)}</strong></div><div className="summary"><span>Pajak</span><strong>{rupiah(total.tax)}</strong></div><h2 className="grand-total">Total {rupiah(total.total)}</h2></div>:lines.length?<p className="notice">Periksa kembali menu dan jumlah pesanan.</p>:null}{error?<p role="alert" className="error">{error}</p>:null}<button onClick={submit} disabled={!total||(!catalog.open&&mode.mode!=="EDIT")||busy}>{busy?"Menyimpan...":mode.mode==="EDIT"?"Simpan perubahan":"Buat pesanan"}<Icon name="arrow" size={16}/></button>{mode.mode==="QR"?<p className="small">Pembayaran dilakukan di kasir setelah pesanan dikonfirmasi.</p>:null}</section></div></fieldset>
 {hasItems?<a ref={dockRef} className="cart-jump no-print" href="#keranjang"><span><Icon name="bag" size={18}/> {quantity} item · Lihat keranjang</span><strong>{total?rupiah(total.total):"Periksa"}</strong></a>:null}</div>;
}

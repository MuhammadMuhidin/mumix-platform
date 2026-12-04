import Link from "next/link";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {defaultReportDates,report,reportTotal} from "@/modules/report/service";
import {elapsedComparison,reportPresets,resolveReportPeriod} from "@/modules/report/period";
import {revenueChange} from "@/modules/report/revenue-change";
const rp=(v:bigint)=>"Rp"+v.toLocaleString("id-ID");
function Bars({title,rows,money=true}:{title:string;rows:{name:string;value:bigint}[];money?:boolean}){
 const max=rows.reduce((m,r)=>r.value>m?r.value:m,1n);
 return <section className="panel"><h2>{title}</h2>{rows.length?rows.map(r=><div key={r.name} style={{margin:".6rem 0"}}><div className="summary"><span>{r.name}</span><strong>{money?rp(r.value):r.value.toLocaleString("id-ID")}</strong></div><div style={{height:8,background:"#e7efe9",borderRadius:8}}><div style={{height:8,width:Number(r.value*10000n/max)/100+"%",background:"#215b41",borderRadius:8}}/></div></div>):<p>Belum ada data.</p>}</section>;
}
function PaymentMix({rows}:{rows:{name:string;value:bigint}[]}){
 const total=rows.reduce((sum,r)=>sum+r.value,0n),colors=["#14654c","#74aa91","#bd9a5b","#7291bb","#ab81b5"];
 const segments=total>0n?rows.reduce<{color:string;start:number;end:number}[]>((result,row,index)=>{
  const start=result.at(-1)?.end??0;
  result.push({color:colors[index%colors.length],start,end:start+Number(row.value*10000n/total)/100});
  return result;
 },[]):[];
 const gradient=segments.map((s,i)=>s.color+" "+s.start+"% "+(i===segments.length-1?100:s.end)+"%").join(",");
 return <section className="panel stack"><h2>Metode pembayaran</h2>{total>0n?<div className="owner-payment-mix"><div className="owner-donut" aria-hidden="true" style={{background:"conic-gradient("+gradient+")"}}/><div className="stack">{rows.map((r,i)=><div key={r.name} className="summary"><span><span className="owner-dot" style={{background:colors[i%colors.length]}}/>{r.name}</span><strong>{rp(r.value)} · {Number(r.value*1000n/total)/10}%</strong></div>)}</div></div>:<p>Belum ada data.</p>}</section>;
}
function RevenueComparison({total,prior,range,todayPreset}:{total:bigint;prior:bigint|null;range:{from:string;to:string}|null;todayPreset:boolean}){
 if(prior===null||!range)return <div className="owner-revenue-comparison"><p className="small">Belum ada pembanding</p></div>;
 const change=revenueChange(total,prior);
 const format=(date:string)=>new Date(date+"T00:00:00Z").toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
 const dates=range.from===range.to?format(range.from):format(range.from)+" – "+format(range.to);
 return <div className="owner-revenue-comparison">
  <p className="small">{todayPreset?"Dibandingkan kemarin":"Periode sebelumnya"} ({dates})</p>
  <strong className="owner-revenue-prior">{rp(prior)}</strong>
  <div className={"owner-revenue-change "+change.kind}>
   {change.kind==="up"||change.kind==="down"?<><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{change.kind==="up"?<path d="m3 17 6-6 4 4 8-8m-6 0h6v6"/>:<path d="m3 7 6 6 4-4 8 8m-6 0h6v-6"/>}</svg><span>{change.kind==="up"?"Naik":"Turun"} {change.percent} ({rp(change.amount)})</span></>:<span>{change.kind==="same"?"Tidak berubah":"Belum ada pembanding"}</span>}
  </div>
 </div>;
}
export default async function Reports({searchParams}:{searchParams:Promise<{from?:string;to?:string;cashier?:string;method?:string;period?:string}>}){
 await requirePage("OWNER");const token=await sessionToken(),defaults=await defaultReportDates(token),raw=await searchParams;
 const selected=resolveReportPeriod(defaults,raw);
 const filter={from:selected.from,to:selected.to,cashier:raw.cashier,method:raw.method};
 const data=await report(token,filter).catch(()=>null);
 const comparison=data?elapsedComparison(filter.from,filter.to,defaults.to):null;
 const prior=comparison?await reportTotal(token,{...filter,...comparison}).catch(()=>null):null;
 const presets=reportPresets(defaults);
 const query=new URLSearchParams({from:filter.from,to:filter.to,...(filter.cashier?{cashier:filter.cashier}:{}),...(filter.method?{method:filter.method}:{})});
 return <div className="order-owner stack"><div className="page-heading"><p className="eyebrow">Analitik outlet</p><h1>Laporan penjualan</h1><p>Ringkasan berdasarkan transaksi yang sudah lunas.</p></div><nav className="owner-tabs owner-report-presets" aria-label="Periode cepat">{presets.map(({id,label,from,to})=><Link key={id} aria-current={id===selected.period?"page":undefined} href={"/dashboard/reports?"+new URLSearchParams({...Object.fromEntries(query),from,to,period:id})}>{label}</Link>)}</nav><form key={JSON.stringify([selected.period,filter.from,filter.to,filter.cashier,filter.method])} className="panel owner-filter"><input type="hidden" name="period" value="custom"/><label className="label">Dari<input type="date" name="from" defaultValue={filter.from} required/></label><label className="label">Sampai<input type="date" name="to" defaultValue={filter.to} required/></label><label className="label">Kasir<select name="cashier" defaultValue={filter.cashier??""}><option value="">Semua</option>{data?.filterCashiers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="label">Metode<select name="method" defaultValue={filter.method??""}><option value="">Semua</option>{data?.filterMethods.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label><button>Terapkan filter</button>{data?<a className="cta" href={"/api/reports/export?"+query.toString()}>Ekspor Excel</a>:null}</form>{!data?<p className="error">Rentang atau filter tidak valid. Gunakan maksimal 366 hari.</p>:<><section className="dashboard-hero"><p>Total pembayaran</p><strong className="owner-hero-value">{rp(data.summary.total)}</strong><RevenueComparison total={data.summary.total} prior={prior} range={comparison} todayPreset={selected.period==="today"}/>{comparison&&filter.to>defaults.to?<p className="small" style={{color:"inherit"}}>Perbandingan hanya sampai tanggal berjalan ({defaults.to}), bukan sampai akhir bulan.</p>:null}</section><div className="owner-kpis">{[["Transaksi lunas",data.summary.count.toLocaleString("id-ID")],["Subtotal menu",rp(data.summary.subtotal)],["Pajak",rp(data.summary.tax)],["Biaya layanan",rp(data.summary.service)],["Rata-rata transaksi",rp(data.summary.count?data.summary.total/data.summary.count:0n)]].map(([name,value])=><section className="panel owner-kpi" key={name}><p>{name}</p><strong>{value}</strong></section>)}</div><Bars title="Tren harian" rows={data.trend}/><div className="grid"><Bars title="Menu terlaris" rows={data.items} money={false}/><PaymentMix rows={data.methods}/><Bars title="Penjualan per kasir" rows={data.cashiers}/><Bars title="Jam teramai (jumlah transaksi)" rows={data.hours} money={false}/></div></>}</div>;
}

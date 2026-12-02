import PDFDocument from 'pdfkit';
import path from 'node:path';
const ink='#182333',muted='#526071',accent='#6542a6',line='#dce1e7',soft='#f5f3f9';
const fonts=path.join(process.cwd(),'node_modules/@fontsource/noto-sans/files');
export function printable(value){return String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,1500);}
export function documentFilename(doc){
 const names={booking:'bukti-reservasi',receipt:'kuitansi-pembayaran',refund:'kuitansi-pengembalian-dana'};
 return names[doc.documentKind]||({'Laporan operasional':'laporan-operasional','Laporan keuangan':'laporan-keuangan','Riwayat pelanggan':'riwayat-pelanggan'}[doc.title])||'mumix-booking';
}
export function formatDocumentValue(label,value){
 const v=printable(value);
 if(/\(Rp\)$/.test(label)&&/^-?\d+$/.test(v))return 'Rp '+BigInt(v).toLocaleString('id-ID');
 return v||'—';
}
export function columnWidths(columns,total){
 const weights=columns.map(c=>c==='Status'?1.75:c==='WhatsApp'?1.35:/^(Nomor|Reservasi)$/.test(c)?1.55:/Jadwal|Waktu|Sumber daya|Referensi|Nama|Pengunjung|Layanan/.test(c)?1.3:/Peserta|Selesai|Tidak hadir|Sumber$/.test(c)?.65:/Rupiah/i.test(c)?1.2:1);
 const sum=weights.reduce((a,b)=>a+b,0)||1;
 return weights.map(w=>total*w/sum);
}
export async function renderBookingPdf(doc){
 const receipt=Boolean(doc.documentKind),margin=42;
 const p=new PDFDocument({size:'A4',layout:receipt?'portrait':'landscape',margin,bufferPages:true,font:path.join(fonts,'noto-sans-latin-400-normal.woff'),info:{Title:printable(doc.title),Author:printable(doc.tenant),Creator:'Mumix Booking'}});
 p.registerFont('regular',path.join(fonts,'noto-sans-latin-400-normal.woff'));
 p.registerFont('bold',path.join(fonts,'noto-sans-latin-700-normal.woff'));
 const bytes=new Promise((resolve,reject)=>{const chunks=[];p.on('data',x=>chunks.push(x));p.on('error',reject);p.on('end',()=>resolve(Buffer.concat(chunks)));});
 const width=()=>p.page.width-2*margin,bottom=()=>p.page.height-margin-30;
 let y=margin,tableHeader=false;
 function style(size=10,bold=false,color=ink){p.font(bold?'bold':'regular').fontSize(size).fillColor(color);}
 function measure(text,w,size=10,bold=false){style(size,bold);return p.heightOfString(text||'—',{width:w,lineGap:2});}
 function write(text,x,top,w,size=10,bold=false,color=ink,align='left'){style(size,bold,color);p.text(text||'—',x,top,{width:w,lineGap:2,align});}
 function rule(top){p.moveTo(margin,top).lineTo(margin+width(),top).lineWidth(.6).strokeColor(line).stroke();}
 function header(continued=false){
  const w=width();p.rect(margin,margin,w,3).fill(accent);
  y=margin+14;
  const tenant=printable(doc.tenant);
  write(tenant,margin,y,w,11,true,accent);y+=measure(tenant,w,11,true)+6;
  const title=printable(doc.title)+(continued?' (lanjutan)':'');
  write(title,margin,y,w,receipt?23:20,true);y+=measure(title,w,receipt?23:20,true)+7;
  const date=receipt?'Zona waktu: '+printable(doc.timezone):'Periode: '+printable(doc.from)+' – '+printable(doc.to)+' · '+printable(doc.timezone);
  write(date,margin,y,w,9,false,muted);y+=measure(date,w,9)+12;rule(y);y+=14;
 }
 function newPage(){p.addPage();header(true);if(tableHeader)drawTableHeader();}
 function ensure(h){if(y+h>bottom())newPage();}
 // Split long values by measured height rather than truncate or overlap the footer.
 function fitting(text,w,h,size,bold=false){
  if(!text)return ['',''];
  const chars=Array.from(text);
  if(measure(text,w,size,bold)<=h)return [text,''];
  let lo=1,hi=chars.length;
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(measure(chars.slice(0,mid).join(''),w,size,bold)<=h)lo=mid;else hi=mid-1;}
  return [chars.slice(0,lo).join(''),chars.slice(lo).join('')];
 }
 function section(title){ensure(75);write(title,margin,y,width(),11,true,accent);y+=measure(title,width(),11,true)+9;}
 function field(label,value,{highlight=false}={}){
  const text=formatDocumentValue(label,value),w=width(),left=receipt?135:Math.min(270,w*.38),right=w-left-24;
  let rest=text,first=true;
  do{
   ensure(42);
   const size=highlight?15:10,bold=highlight;
   const display=first?printable(label):'Lanjutan';
   const lh=measure(display,left-10,9,true);
   const max=bottom()-y-22;
   if(lh>max){newPage();continue;}
   const [part,tail]=fitting(rest,right,max,size,bold);
   const h=Math.max(lh,measure(part,right,size,bold))+18;
   if(highlight)p.roundedRect(margin,y,w,h,6).fill(soft);
   write(display,margin+10,y+8,left-10,9,true,muted);
   write(part,margin+left+12,y+8,right,size,bold,highlight?accent:ink);
   y+=h;if(!highlight)rule(y);y+=4;
   first=false;rest=tail;if(rest)newPage();
  }while(rest);
 }
 const columns=doc.columns||[],widths=columnWidths(columns,width());
 function summaryGrid(entries){
  const gutter=16,w=(width()-gutter)/2,labelWidth=w*.57,valueWidth=w-labelWidth-16;
  for(let i=0;i<entries.length;i+=2){
   const pair=entries.slice(i,i+2);
   const row=pair.map(([k,v])=>[printable(k),formatDocumentValue(k,v)]);
   const h=Math.max(28,...row.map(([k,v])=>Math.max(measure(k,labelWidth-8,9,true),measure(v,valueWidth,9))+14));
   // Extremely long custom labels or values use the existing paginated field layout.
   if(h>120){for(const [k,v] of pair)field(k,v);continue;}
   ensure(h+5);
   row.forEach(([k,v],j)=>{const x=margin+j*(w+gutter);write(k,x+4,y+7,labelWidth-8,9,true,muted);write(v,x+labelWidth+4,y+7,valueWidth,9);p.moveTo(x,y+h).lineTo(x+w,y+h).lineWidth(.6).strokeColor(line).stroke();});
   y+=h+3;
  }
 }
 function rowFont(value,column,w){
  if(!['Status','WhatsApp'].includes(column))return 8;
  // Keep individual status words and phone numbers on one line, without clipping.
  style(8);const longest=Math.max(0,...value.split(/\s+/).map(word=>p.widthOfString(word)));
  return longest>w?Math.max(6,Math.floor(8*w/longest*10)/10):8;
 }
 function drawTableHeader(){
  const size=8, h=Math.max(22,...columns.map((c,i)=>measure(printable(c),widths[i]-12,size,true)+12));
  p.rect(margin,y,width(),h).fill(accent);
  let x=margin;columns.forEach((c,i)=>{write(printable(c),x+6,y+6,widths[i]-12,size,true,'#ffffff');x+=widths[i];});y+=h;
 }
 function drawRow(row,index){
  let remaining=columns.map((_,i)=>printable(row[i])||'—');
  do{
   ensure(38);
   const max=bottom()-y-12;
   const sizes=remaining.map((v,i)=>rowFont(v,columns[i],widths[i]-10));
   const parts=remaining.map((v,i)=>fitting(v,widths[i]-10,max,sizes[i]));
   const h=Math.max(23,...parts.map(([v],i)=>measure(v,widths[i]-10,sizes[i])+12));
   if(index%2===0)p.rect(margin,y,width(),h).fill('#f5f6f8');
   let x=margin;parts.forEach(([v],i)=>{if(v)write(v,x+5,y+6,widths[i]-10,sizes[i]);x+=widths[i];});
   y+=h;rule(y);remaining=parts.map(([,tail])=>tail);
   if(remaining.some(Boolean))newPage();
  }while(remaining.some(Boolean));
 }
 header();
 const data=doc.summary||[];
 if(receipt){
  const booking=doc.documentKind==='booking';
  const mainAmount=booking?'Total reservasi (Rp)':'Nominal (Rp)';
  const amount=data.find(([k])=>k===mainAmount);
  const status=data.find(([k])=>k==='Status');
  if(status)field(...status,{highlight:true});
  if(amount)field(...amount,{highlight:true});
  y+=8;section('Detail reservasi');
  const transactionLabels=new Set(['Nomor kuitansi','Waktu transaksi','Metode','Referensi']);
  for(const [k,v] of data)if(k!==mainAmount&&k!=='Status'&&!transactionLabels.has(k))field(k,v);
  if(!booking){y+=8;section('Detail transaksi');for(const [k,v] of data)if(transactionLabels.has(k))field(k,v);}
  y+=12;
  const note=booking?'Dokumen ini memuat informasi reservasi pada saat diterbitkan. Bukti reservasi bukan bukti pelunasan.':doc.documentKind==='refund'?'Kuitansi ini mencatat pengembalian dana sesuai transaksi yang tercatat.':'Kuitansi ini mencatat pembayaran sesuai transaksi yang tercatat, bukan otomatis pelunasan seluruh reservasi.';
  const h=measure(note,width(),9);ensure(h+10);write(note,margin,y,width(),9,false,muted);y+=h;
 }else{
  section('Ringkasan laporan');summaryGrid(data);
  y+=12;section('Rincian data');
  if(!doc.rows.length){write('Tidak ada data pada periode ini.',margin,y,width(),10,false,muted);}
  else if(columns.length){ensure(55);tableHeader=true;drawTableHeader();doc.rows.forEach(drawRow);}
 }
 const printed=new Date(doc.asOf).toLocaleString('id-ID',{timeZone:doc.timezone,dateStyle:'medium',timeStyle:'short'});
 const pages=p.bufferedPageRange();
 for(let i=pages.start;i<pages.start+pages.count;i++){
  p.switchToPage(i);const footer=p.page.height-margin-18;
  rule(footer-8);write('MUMIX BOOKING  ·  Diterbitkan '+printed,margin,footer,width()-90,8,false,muted);
  write((i-pages.start+1)+' / '+pages.count,margin+width()-82,footer,82,8,false,muted,'right');
 }
 p.end();return bytes;
}

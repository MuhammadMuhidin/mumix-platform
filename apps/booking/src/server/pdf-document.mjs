import PDFDocument from 'pdfkit';
import path from 'node:path';
const ink='#182333',muted='#526071',accent='#6542a6',line='#dce1e7',soft='#f5f3f9';
const fonts=path.join(process.cwd(),'node_modules/@fontsource/noto-sans/files');
export function printable(value){return String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,1500);}
export function documentFilename(doc){
 const names={booking:'bukti-reservasi',receipt:'kuitansi-pembayaran',additional:'bukti-penerimaan-dana-tambahan',refund:'kuitansi-pengembalian-dana'};
 return names[doc.documentKind]||({'Laporan operasional':'laporan-operasional','Laporan keuangan':'laporan-keuangan','Laporan pembayaran':'laporan-pembayaran','Riwayat pelanggan':'riwayat-pelanggan'}[doc.title])||'mumix-booking';
}
const currencyLabel=label=>/rupiah|\(Rp\)/i.test(label);
const financeSummary=new Set(['Penerimaan bruto','Refund dibayar','Penerimaan bersih (bukan laba)','Sisa tagihan reservasi aktif (jadwal dalam periode)']);
// Monetary values align with the beginning of their value column, just like other details.
export function tableCellAlignment(label,value){return ['Peserta','Selesai','Tidak hadir','Reservasi'].includes(label)&&/^\d+$/.test(String(value))?'right':'left';}
export function formatDocumentValue(label,value){
 const v=printable(value);
 if(currencyLabel(label)||financeSummary.has(label)){
  if(/^-?\d+$/.test(v))return 'Rp '+BigInt(v).toLocaleString('id-ID');
  if(/^-?\d{1,3}(?:\.\d{3})+$/.test(v))return 'Rp '+v;
 }
 if(label==='Sumber')return ({public:'Publik',manual:'Internal'})[v]||v||'—';
 return v||'—';
}
export function columnWidths(columns,total,rows=[],measureWidth=null){
 const weights=columns.map(c=>c==='Status'?1.75:c==='WhatsApp'?1.35:/^(Nomor|Reservasi)$/.test(c)?1.55:/Jadwal|Waktu|Sumber daya|Referensi|Nama|Pengunjung|Layanan/.test(c)?1.3:/Peserta|Selesai|Tidak hadir|Sumber$/.test(c)?.65:/Rupiah/i.test(c)?1.2:1);
 const sum=weights.reduce((a,b)=>a+b,0)||1,base=weights.map(w=>total*w/sum);
 if(!measureWidth||!rows.length)return base;
 const needs=columns.map((c,i)=>{
  const priority=c==='Status'||c==='WhatsApp'||currencyLabel(c);
  let needed=measureWidth(c,8,true)+12;
  for(const row of rows){
   const v=formatDocumentValue(c,row[i]);
   const tokens=c==='WhatsApp'||currencyLabel(c)?[v]:v.split(/[\s-]+/);
   for(const word of tokens)needed=Math.max(needed,measureWidth(word,8,false)+12);
  }
  return Math.max(base[i]*(priority ? .92 : .72),Math.min(needed,base[i]*(priority ? 1.65 : 1.25)));
 });
 const allocated=needs.reduce((a,b)=>a+b,0);
 if(allocated>=total)return needs.map(v=>v*total/allocated);
 const extra=total-allocated;
 return needs.map((v,i)=>v+extra*weights[i]/sum);
}
export function singleLineSize(value,width,measureWidth,preferred=8,minimum=7){
 const measured=measureWidth(value,preferred,false);
 if(measured<=width||measured===0)return preferred;
 return Math.max(minimum,Math.floor(preferred*width/measured*10)/10);
}
// Wrap on spaces and existing hyphens first. Only an individually oversized token
// needs character-level wrapping; no content is ellipsized or replaced.
export function wrapPdfText(value,width,measureWidth){
 const text=printable(value)||'—',lines=[];
 let current='';
 for(const word of text.trim().split(/\s+/)){
  const combined=current?current+' '+word:word;
  if(measureWidth(combined)<=width){current=combined;continue;}
  if(current){lines.push(current);current='';}
  if(measureWidth(word)<=width){current=word;continue;}
  let rest=Array.from(word);
  while(rest.length){
   if(measureWidth(rest.join(''))<=width){current=rest.join('');break;}
   let count=1;
   while(count<rest.length&&measureWidth(rest.slice(0,count+1).join(''))<=width)count++;
   const hyphen=rest.slice(0,count).lastIndexOf('-');
   if(hyphen>0)count=hyphen+1;
   lines.push(rest.slice(0,count).join(''));rest=rest.slice(count);
  }
 }
 if(current)lines.push(current);
 return lines.length?lines:['—'];
}
export async function renderBookingPdf(doc){
 const receipt=Boolean(doc.documentKind),margin=42;
 const p=new PDFDocument({size:'A4',layout:receipt?'portrait':'landscape',margin,bufferPages:true,font:path.join(fonts,'noto-sans-latin-400-normal.woff'),info:{Title:printable(doc.title),Author:printable(doc.tenant),Creator:'Mumix Reservasi'}});
 p.registerFont('regular',path.join(fonts,'noto-sans-latin-400-normal.woff'));
 p.registerFont('bold',path.join(fonts,'noto-sans-latin-700-normal.woff'));
 const bytes=new Promise((resolve,reject)=>{const chunks=[];p.on('data',x=>chunks.push(x));p.on('error',reject);p.on('end',()=>resolve(Buffer.concat(chunks)));});
 const width=()=>p.page.width-2*margin,bottom=()=>p.page.height-margin-30;
 let y=margin,tableHeader=false,headerEnd=margin,tableHeaderHeight=0;
 function style(size=10,bold=false,color=ink){p.font(bold?'bold':'regular').fontSize(size).fillColor(color);}
 function textWidth(text,size=8,bold=false){style(size,bold);return p.widthOfString(text);}
 function measure(text,w,size=10,bold=false){style(size,bold);return p.heightOfString(text||'—',{width:w,lineGap:2});}
 /** @param {'left'|'right'|'center'|'justify'} [align] */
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
  write(date,margin,y,w,9,false,muted);y+=measure(date,w,9)+12;rule(y);y+=14;headerEnd=y;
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
  const prefix=chars.slice(0,lo).join(''),boundary=Math.max(prefix.lastIndexOf(' '),prefix.lastIndexOf('-')+1);
  if(boundary>prefix.length*.55)lo=Array.from(prefix.slice(0,boundary)).length;
  return [chars.slice(0,lo).join(''),chars.slice(lo).join('').trimStart()];
 }
 function section(title){ensure(75);write(title,margin,y,width(),11,true,accent);y+=measure(title,width(),11,true)+9;}
 function field(label,value,{highlight=false}={}){
  const text=formatDocumentValue(label,value),w=width(),left=receipt?135:Math.min(270,w*.38),right=w-left-24;
  let rest=text,first=true;
  do{
   ensure(35);
   const size=highlight?15:10,bold=highlight;
   const display=first?printable(label):'Lanjutan';
   const lh=measure(display,left-10,9,true);
   const whole=Math.max(lh,measure(rest,right,size,bold))+14;
   if(whole<=bottom()-margin-170&&y+whole>bottom())newPage();
   const max=bottom()-y-18;
   if(lh>max){newPage();continue;}
   const [part,tail]=fitting(rest,right,max,size,bold);
   const h=Math.max(lh,measure(part,right,size,bold))+14;
   if(highlight)p.roundedRect(margin,y,w,h,6).fill(soft);
   write(display,margin+10,y+6,left-10,9,true,muted);
   write(part,margin+left+12,y+6,right,size,bold,highlight?accent:ink);
   y+=h;if(!highlight)rule(y);y+=4;
   first=false;rest=tail;if(rest)newPage();
  }while(rest);
 }
 const columns=doc.columns||[],widths=columnWidths(columns,width(),doc.rows||[],textWidth);
 function summaryGrid(entries){
  const gutter=16,w=(width()-gutter)/2,labelWidth=w*.57,valueWidth=w-labelWidth-16;
  for(let i=0;i<entries.length;i+=2){
   const pair=entries.slice(i,i+2);
   const row=pair.map(([k,v])=>[printable(k),formatDocumentValue(k,v)]);
   const h=Math.max(28,...row.map(([k,v])=>Math.max(measure(k,labelWidth-8,9,true),measure(v,valueWidth,9))+14));
   // Extremely long custom labels or values use the existing paginated field layout.
   if(h>120){for(const [k,v] of pair)field(k,v);continue;}
   ensure(h+5);
   row.forEach(([k,v],j)=>{const x=margin+j*(w+gutter);write(k,x+4,y+7,labelWidth-8,9,true,muted);write(v,x+labelWidth+4,y+7,valueWidth,9,false,ink);p.moveTo(x,y+h).lineTo(x+w,y+h).lineWidth(.6).strokeColor(line).stroke();});
   y+=h+3;
  }
 }
 function rowFont(value,column,w){
  if(column==='WhatsApp'||currencyLabel(column))return singleLineSize(value,w,textWidth);
  if(column==='Status'){
   return Math.min(8,...value.split(/\s+/).map(word=>singleLineSize(word,w,textWidth)));
  }
  return 8;
 }
 function lineHeight(size,bold=false){style(size,bold);return p.currentLineHeight(true)+2;}
 function writeLine(text,x,top,w,size,bold=false,color=ink,align='left'){
  const measured=textWidth(text,size,bold);
  style(size,bold,color);
  p.text(text,x+(align==='right'?Math.max(0,w-measured):0),top,{lineBreak:false});
 }
 function drawTableHeader(){
  const size=8,lh=lineHeight(size,true);
  const cells=columns.map((c,i)=>wrapPdfText(c,widths[i]-12,v=>textWidth(v,size,true)));
  const h=Math.max(22,...cells.map(lines=>lines.length*lh+12));tableHeaderHeight=h;
  p.rect(margin,y,width(),h).fill(accent);
  let x=margin;cells.forEach((lines,i)=>{lines.forEach((v,j)=>writeLine(v,x+6,y+6+j*lh,widths[i]-12,size,true,'#ffffff'));x+=widths[i];});y+=h;
 }
 function drawRow(row,index){
  const values=columns.map((c,i)=>formatDocumentValue(c,row[i]));
  const sizes=values.map((v,i)=>rowFont(v,columns[i],widths[i]-12));
  const heights=sizes.map(size=>lineHeight(size));
  let remaining=values.map((v,i)=>wrapPdfText(v,widths[i]-12,t=>textWidth(t,sizes[i])));
  const rowHeight=()=>Math.max(23,...remaining.map((lines,i)=>lines.length*heights[i]+12));
  // Normal transactions remain intact. Only a row taller than a fresh page is split.
  if(y+rowHeight()>bottom()&&rowHeight()<=bottom()-headerEnd-tableHeaderHeight)newPage();
  do{
   if(bottom()-y<Math.max(...heights)+12)newPage();
   const space=bottom()-y-12;
   const parts=remaining.map((lines,i)=>lines.slice(0,Math.max(1,Math.floor(space/heights[i]))));
   const h=Math.max(23,...parts.map((lines,i)=>lines.length*heights[i]+12));
   if(index%2===0)p.rect(margin,y,width(),h).fill('#f5f6f8');
   let x=margin;
   parts.forEach((lines,i)=>{
    const align=tableCellAlignment(columns[i],values[i]);
    lines.forEach((v,j)=>writeLine(v,x+6,y+6+j*heights[i],widths[i]-12,sizes[i],false,ink,align));x+=widths[i];
   });
   y+=h;rule(y);remaining=remaining.map((lines,i)=>lines.slice(parts[i].length));
   if(remaining.some(lines=>lines.length))newPage();
  }while(remaining.some(lines=>lines.length));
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
  const note=booking?'Dokumen ini memuat informasi reservasi pada saat diterbitkan. Bukti reservasi bukan bukti pelunasan.':doc.documentKind==='additional'?'Dana tambahan ini tidak mengaktifkan kembali reservasi dan dicatat sebagai kewajiban pengembalian dana.':doc.documentKind==='refund'?'Kuitansi ini mencatat pengembalian dana sesuai transaksi yang tercatat.':'Kuitansi ini mencatat pembayaran sesuai transaksi yang tercatat, bukan otomatis pelunasan seluruh reservasi.';
  const h=measure(note,width(),9);ensure(h+10);write(note,margin,y,width(),9,false,muted);y+=h;
 }else{
  section('Ringkasan laporan');summaryGrid(data);
  y+=12;section('Rincian data');
  if(!doc.rows.length){write('Tidak ada data pada periode ini.',margin,y,width(),10,false,muted);}
  else if(columns.length){ensure(90);tableHeader=true;drawTableHeader();doc.rows.forEach(drawRow);}
 }
 const printed=new Date(doc.asOf).toLocaleString('id-ID',{timeZone:doc.timezone,dateStyle:'medium',timeStyle:'short'});
 const pages=p.bufferedPageRange();
 for(let i=pages.start;i<pages.start+pages.count;i++){
  p.switchToPage(i);const footer=p.page.height-margin-18;
  rule(footer-8);write('MUMIX RESERVASI  ·  Diterbitkan '+printed,margin,footer,width()-90,8,false,muted);
  write((i-pages.start+1)+' / '+pages.count,margin+width()-82,footer,82,8,false,muted,'right');
 }
 p.end();return bytes;
}

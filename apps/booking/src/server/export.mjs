import PDFDocument from 'pdfkit';
import path from 'node:path';
import {workbook} from './xlsx.mjs';
import {HttpError} from './db.mjs';
function printable(v){return String(v??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,1500);}
async function pdf(doc){
 if(doc.rows.length>300)throw new HttpError(422,'PDF maksimal 300 baris; perkecil periode atau gunakan Excel');
 const p=new PDFDocument({size:'A4',margin:42,font:path.join(process.cwd(),'node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff'),info:{Title:doc.title}});
 const bytes=new Promise((resolve,reject)=>{const chunks=[];p.on('data',x=>chunks.push(x));p.on('error',reject);p.on('end',()=>resolve(Buffer.concat(chunks)));});
 p.fontSize(22).fillColor('#14544b').text(printable(doc.tenant));p.fontSize(16).text(doc.title);p.moveDown().fontSize(9).fillColor('#324942').text(doc.from+' – '+doc.to+' · '+doc.timezone).text('Snapshot '+doc.asOf).moveDown();
 function row(values){const text=values.map(([a,b])=>printable(a)+' : '+printable(b)).join('\n');if(p.y+p.heightOfString(text)>p.page.height-p.page.margins.bottom-10)p.addPage();p.fontSize(10).text(text).moveDown(.6);}
 row(doc.summary);
 for(const r of doc.rows)row(r.map((v,i)=>[doc.columns[i],v]));
 p.end();return bytes;
}
export async function exportResponse(doc,format){
 if(!['xlsx','pdf'].includes(format))throw new HttpError(400,'Format tidak didukung');
 const data=format==='xlsx'?workbook([[doc.tenant],[doc.title],['Periode',doc.from,doc.to,doc.timezone],['Snapshot',doc.asOf],...doc.summary,[],doc.columns,...doc.rows]):await pdf(doc);
 return new Response(new Uint8Array(data),{headers:{'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf','Content-Disposition':'attachment; filename="mumix-booking.'+format+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}

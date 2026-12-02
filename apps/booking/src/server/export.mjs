import {workbook} from './xlsx.mjs';
import {HttpError} from './db.mjs';
import {renderBookingPdf,documentFilename} from './pdf-document.mjs';
export async function exportResponse(doc,format){
 if(!['xlsx','pdf'].includes(format))throw new HttpError(400,'Format tidak didukung');
 if(format==='pdf'&&doc.rows.length>300)throw new HttpError(422,'PDF maksimal 300 baris; perkecil periode atau gunakan Excel');
 const data=format==='xlsx'?workbook([[doc.tenant],[doc.title],['Periode',doc.from,doc.to,doc.timezone],['Snapshot',doc.asOf],...doc.summary,[],doc.columns,...doc.rows]):await renderBookingPdf(doc);
 const filename=format==='pdf'?documentFilename(doc):'mumix-booking';
 return new Response(new Uint8Array(data),{headers:{'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf','Content-Disposition':'attachment; filename="'+filename+'.'+format+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}

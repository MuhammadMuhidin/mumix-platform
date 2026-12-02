import test from 'node:test';
import assert from 'node:assert/strict';
import {columnWidths,documentFilename,formatDocumentValue,renderBookingPdf,wrapPdfText,singleLineSize,tableCellAlignment} from '../src/server/pdf-document.mjs';
const base={tenant:'Studio Contoh',timezone:'Asia/Jakarta',from:'2 Des 2026, 10.00',to:'2 Des 2026, 11.00',asOf:'2026-12-02T03:00:00.000Z'};
const booking={...base,title:'Bukti reservasi',documentKind:'booking',summary:[['Nomor reservasi','123e4567-e89b-12d3-a456-426614174000'],['Pengunjung','Nama Pengunjung'],['Layanan','Full Service'],['Sumber daya','Room VIP 1'],['Jadwal',base.from+' – '+base.to],['Durasi','1 jam'],['Peserta',2],['Total reservasi (Rp)','150000'],['Status','Terkonfirmasi']],columns:[],rows:[]};
test('document names are specific and currency remains exact',()=>{
 assert.equal(documentFilename(booking),'bukti-reservasi');
 assert.equal(documentFilename({documentKind:'refund'}),'kuitansi-pengembalian-dana');
 assert.equal(documentFilename({title:'Laporan keuangan'}),'laporan-keuangan');
 assert.equal(formatDocumentValue('Nominal (Rp)','150000'),'Rp 150.000');
 assert.equal(formatDocumentValue('Nominal (Rp)','9007199254740993'),'Rp 9.007.199.254.740.993');
});
test('table column widths add up to printable width',()=>{
 const widths=columnWidths(['Nomor','Jadwal mulai','Peserta','Status'],750);
 assert.ok(Math.abs(widths.reduce((a,b)=>a+b,0)-750)<.001);
 assert.ok(widths[0]>widths[2]);
});
function assertPdf(bytes){assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok(bytes.length>1000);assert.match(bytes.toString('latin1'),/%%EOF/);}
test('render reservation, payment and refund PDFs',async()=>{
 assertPdf(await renderBookingPdf(booking));
 for(const documentKind of ['receipt','refund','additional'])assertPdf(await renderBookingPdf({...booking,documentKind,title:documentKind==='refund'?'Kuitansi pengembalian dana':'Kuitansi pembayaran',summary:[...booking.summary.filter(([k])=>k!=='Status'),['Nomor kuitansi','k-123'],['Nominal (Rp)',50000],['Referensi','TRX123']]}));
});
test('long reports paginate without losing valid PDF structure',async()=>{
 const bytes=await renderBookingPdf({...base,title:'Laporan operasional',summary:[['Total reservasi',60]],columns:['Nomor','Jadwal mulai','Layanan','Sumber daya','Peserta','Status'],rows:Array.from({length:60},(_,i)=>[String(i),base.from,'Layanan '.repeat(25),'Ruangan '.repeat(80),2,'Terkonfirmasi'])});
 assertPdf(bytes);
 assert.ok((bytes.toString('latin1').match(/\/Type \/Page\b/g)||[]).length>1);
});

test('operational report reserves space for complete status and phone values',()=>{
 const columns=['Nomor','Jadwal mulai','Jadwal selesai','Pengunjung','WhatsApp','Layanan','Sumber daya','Peserta','Status','Sumber'];
 const widths=columnWidths(columns,841.89-84);
 assert.ok(widths[8]>=90);
 assert.ok(widths[4]>=70);
 assert.ok(Math.abs(widths.reduce((a,b)=>a+b,0)-(841.89-84))<.001);
});
test('short operational report keeps summary and details on one page',async()=>{
 const columns=['Nomor','Jadwal mulai','Jadwal selesai','Pengunjung','WhatsApp','Layanan','Sumber daya','Peserta','Status','Sumber'];
 const summary=[['Total reservasi',2],['Selesai',0],['Hadir',0],['Tidak hadir',0],['Dibatalkan',0],['Layanan: Full Service',1],['Penggunaan: Room VIP 1','1 reservasi · 30 menit-reservasi']];
 const row=['123e4567-e89b-12d3-a456-426614174000',base.from,base.to,'Pengunjung','+62812345678901','Full Service','Room VIP 1',1,'Terkonfirmasi','manual'];
 const bytes=await renderBookingPdf({...base,title:'Laporan operasional',summary,columns,rows:[row,[...row.slice(0,8),'Kedaluwarsa','public']]});
 assertPdf(bytes);
 assert.equal((bytes.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,1);
});

test('long labels wrap at words and UUIDs prefer existing hyphens',()=>{
 const measure=v=>v.length;
 assert.deepEqual(wrapPdfText('Nama layanan panjang',12,measure),['Nama layanan','panjang']);
 assert.deepEqual(wrapPdfText('Terkonfirmasi',13,measure),['Terkonfirmasi']);
 const id='123e4567-e89b-12d3-a456-426614174000';
 const lines=wrapPdfText(id,15,measure);
 assert.equal(lines.join(''),id);
 assert.ok(lines.slice(0,-1).every(v=>v.endsWith('-')));
 assert.ok(lines.every(v=>v.length<=15));
 assert.equal(wrapPdfText('a'.repeat(150),12,measure).join(''),'a'.repeat(150));
});
test('adaptive column widths use data and preserve printable page width',()=>{
 const columns=['Nama terakhir','WhatsApp','Reservasi','Selesai','Tidak hadir','Jadwal terakhir','Pembayaran bersih (rupiah)'];
 const rows=[['Nama Pelanggan Sangat Panjang','+628123456789012',50,12,0,'2 Des 2026, 10.00','9007199254740993']];
 const measure=(v,size)=>v.length*size*.55;
 const widths=columnWidths(columns,757.89,rows,measure);
 assert.ok(Math.abs(widths.reduce((a,b)=>a+b,0)-757.89)<.001);
 for(const i of [1,6]){
  const v=formatDocumentValue(columns[i],rows[0][i]),w=widths[i]-12;
  const size=singleLineSize(v,w,measure);
  assert.ok(measure(v,size)<=w);
 }
 assert.equal(formatDocumentValue('Sumber','public'),'Publik');
 assert.equal(formatDocumentValue('Sumber','manual'),'Internal');
 assert.equal(formatDocumentValue('Penerimaan bersih (bukan laba)','-1.500.000'),'Rp -1.500.000');
 assert.equal(formatDocumentValue('Rupiah',150000),'Rp 150.000');
});
test('financial and customer reports handle long references, names and large amounts',async()=>{
 const finance={...base,title:'Laporan keuangan',summary:[['Penerimaan bruto','1.000.000.000.000'],['Refund dibayar','0'],['Penerimaan bersih (bukan laba)','1.000.000.000.000']],columns:['Waktu transaksi','Reservasi','Layanan','Jenis','Metode','Referensi','Rupiah'],rows:[[base.from,'123e4567-e89b-12d3-a456-426614174000','Layanan '.repeat(12),'Penerimaan','Transfer bank','REF-'.repeat(36),1000000000000]]};
 const customer={...base,title:'Riwayat pelanggan',summary:[['Pelanggan unik',1]],columns:['Nama terakhir','WhatsApp','Reservasi','Selesai','Tidak hadir','Jadwal terakhir','Pembayaran bersih (rupiah)'],rows:[['Nama '.repeat(28),'+628123456789012',12,10,0,base.from,'1000000000000']]};
 for(const doc of [finance,customer])assertPdf(await renderBookingPdf(doc));
});
test('all receipt types handle long legitimate detail values',async()=>{
 for(const documentKind of ['booking','receipt','refund']){
  const summary=booking.summary.map(([k,v])=>[k,k==='Layanan'||k==='Sumber daya'?'Nama layanan panjang '.repeat(7):v]);
  if(documentKind!=='booking')summary.push(['Nomor kuitansi','123e4567-e89b-12d3-a456-426614174001'],['Nominal (Rp)','1000000000000'],['Referensi','REF-'.repeat(36)]);
  assertPdf(await renderBookingPdf({...booking,documentKind,summary}));
 }
});

test('monetary table values are left aligned while numeric counts retain their alignment',()=>{
 for(const label of ['Rupiah','Nominal (Rp)','Total reservasi (Rp)','Pembayaran bersih (rupiah)'])assert.equal(tableCellAlignment(label,'Rp 12.500'),'left');
 assert.equal(tableCellAlignment('Peserta','2'),'right');
 assert.equal(tableCellAlignment('Reservasi','123e4567-e89b-12d3-a456-426614174000'),'left');
});

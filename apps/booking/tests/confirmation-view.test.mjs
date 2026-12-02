import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmationView} from '../src/app/dashboard/confirmation-view.mjs';
const intent={title:'Nonaktifkan Room VIP 1?',label:'Nonaktifkan sumber daya',subject:'Room VIP 1',rows:[['Sumber daya','Room VIP 1'],['Status saat ini','Aktif'],['Status baru','Nonaktif']],impact:{endpoint:'/api/catalog',body:{action:'master_state',data:{kind:'resource',operation:'deactivate'}}}};
const facts=[{label:'Reservasi aktif',count:0},{label:'Sesi aktif',count:0},{label:'Layanan kehilangan sumber daya wajib',count:1,names:['Full Service']},{label:'Layanan dengan alternatif',count:0}];
test('blocked resource: actionable reason, affected service, no zero facts or duplicate statuses',()=>{
 const v=confirmationView(intent,{decision:'BLOCK',facts,blocks:['Layanan tanpa pengganti: Full Service. Atur sumber daya pengganti terlebih dahulu.'],warnings:[]});
 assert.equal(v.title,'Tidak bisa dinonaktifkan');assert.equal(v.target,'Room VIP 1');assert.equal(v.blocked,true);
 assert.deepEqual(v.primaryFacts,[{label:'Layanan tanpa pengganti',count:1,names:['Full Service']}]);assert.deepEqual(v.detailFacts,[]);
 assert.deepEqual(v.rows,[]);assert.deepEqual(v.links,[{href:'/dashboard?bagian=layanan',label:'Kelola layanan'}]);assert.match(v.blocks[0],/pengganti/);
});
test('warn and allow keep original action and preserve warnings',()=>{
 const warn=confirmationView(intent,{decision:'WARN',facts:[{label:'Layanan dengan alternatif',count:2,names:['A','B']}],blocks:[],warnings:['Pilihan sumber daya berkurang untuk 2 layanan.']});
 assert.equal(warn.blocked,false);assert.equal(warn.title,intent.title);assert.equal(warn.warnings.length,1);assert.equal(warn.detailFacts[0].count,2);
 const allow=confirmationView(intent,{decision:'ALLOW',facts:[{label:'Reservasi aktif',count:0}],blocks:[],warnings:[]});
 assert.deepEqual(allow.detailFacts,[]);assert.deepEqual(allow.links,[]);assert.equal(allow.blocked,false);
});
test('admin block keeps positive obligations and never links to owner-only panels',()=>{
 const v=confirmationView({title:'Blokir pelanggan?',label:'Blokir pelanggan',rows:[['Pelanggan','Usaha A'],['Status baru','Diblokir']],impact:{endpoint:'/api/admin',body:{action:'suspend'}}},{decision:'BLOCK',facts:[{label:'Reservasi aktif',count:0},{label:'Refund belum selesai',count:1}],blocks:['Masih ada 0 reservasi aktif, 0 bukti menunggu, 1 refund dan 0 transaksi belum lunas. Gunakan status Terbatas hingga kewajiban selesai.'],warnings:[]});
 assert.equal(v.primaryFacts.length,1);assert.equal(v.primaryFacts[0].count,1);assert.deepEqual(v.links,[]);assert.match(v.blocks[0],/status Terbatas/);assert.doesNotMatch(v.blocks[0],/0 reservasi/);
});
test('meaningful zero context remains in server warnings and non-master status stays visible',()=>{
 const v=confirmationView({title:'Batasi pelanggan?',label:'Batasi',rows:[['Status saat ini','Aktif'],['Status baru','Terbatas']],impact:{endpoint:'/api/admin',body:{action:'suspend'}}},{decision:'WARN',facts:[{label:'Paket aktif lain',count:0}],blocks:[],warnings:['Tidak ada paket aktif lain; pembelian paket baru tidak tersedia.']});
 assert.equal(v.rows.length,2);assert.equal(v.warnings.length,1);assert.deepEqual(v.detailFacts,[]);
});
test('unrecognized server block remains intact and does not invent a solution',()=>{
 const v=confirmationView(intent,{decision:'BLOCK',facts:[],blocks:['Data memiliki histori atau masih digunakan. Gunakan penonaktifan, bukan penghapusan.'],warnings:[]});
 assert.equal(v.blocks[0],'Data memiliki histori atau masih digunakan. Gunakan penonaktifan, bukan penghapusan.');assert.deepEqual(v.links,[]);
});

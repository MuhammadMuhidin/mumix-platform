import test from 'node:test';
import assert from 'node:assert/strict';
import {exportResponse} from '../src/server/export.mjs';
test('Excel export does not display snapshot metadata',async()=>{
 const response=await exportResponse({tenant:'Studio Contoh',title:'Laporan operasional',from:'2 Des 2026',to:'3 Des 2026',timezone:'Asia/Jakarta',asOf:'2026-12-02T03:00:00.000Z',summary:[['Total reservasi',2]],columns:['Status'],rows:[['Terkonfirmasi']]},'xlsx');
 const content=Buffer.from(await response.arrayBuffer()).toString('utf8');
 assert.doesNotMatch(content,/Snapshot|2026-12-02T03:00:00.000Z/);
 assert.match(content,/Periode/);
 assert.match(content,/Terkonfirmasi/);
});

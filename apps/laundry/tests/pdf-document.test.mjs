import test from 'node:test';
import assert from 'node:assert/strict';
import {renderProductPdf,formatDocumentValue,wrapPdfText} from '../src/server/pdf-document.mjs';
import {workbook} from '../src/server/xlsx.mjs';
const doc={tenant:'Usaha Contoh',title:'Laporan operasional',timezone:'Asia/Jakarta',from:'2026-12-01',to:'2026-12-17',asOf:'2026-12-17T00:00:00Z',summary:[['Jumlah data',2]],columns:['Nama','Nominal (Rp)'],rows:[['Contoh','100000'],['Data panjang '.repeat(20),'25000']]};
test('PDF production renderer preserves values and valid file structure',async()=>{const b=await renderProductPdf(doc);assert.equal(b.subarray(0,5).toString(),'%PDF-');assert.match(b.toString('latin1'),/%%EOF/);assert.equal(formatDocumentValue('Nominal (Rp)','9007199254740993'),'Rp 9.007.199.254.740.993');assert.equal(wrapPdfText('a'.repeat(150),12,s=>s.length).join(''),'a'.repeat(150));});
test('XLSX uses inline strings, not formulas',()=>{const b=workbook([['=1+2','<test>'],[100,200]]);assert.equal(b.readUInt32LE(0),0x04034b50);assert.match(b.toString('utf8'),/t="inlineStr"/);assert.doesNotMatch(b.toString('utf8'),/<f>/);assert.match(b.toString('utf8'),/&lt;test&gt;/);});

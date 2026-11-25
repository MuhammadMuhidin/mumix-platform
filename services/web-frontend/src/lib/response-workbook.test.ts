import { inflateRawSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { buildResponseWorkbook } from './response-workbook';

function unzip(buffer: Buffer) {
  const parts = new Map<string, string>();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const size = buffer.readUInt32LE(offset + 18);
    const nameSize = buffer.readUInt16LE(offset + 26);
    const start = offset + 30 + nameSize + buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameSize).toString();
    parts.set(name, inflateRawSync(buffer.subarray(start, start + size)).toString());
    offset = start + size;
  }
  expect(buffer.readUInt32LE(offset)).toBe(0x02014b50);
  return parts;
}

test('creates three XLSX sheets with accurate counts, WIB dates and literal guest text', () => {
  const createdAt = '2026-11-25T20:10:00.000Z';
  const parts = unzip(buildResponseWorkbook({
    couple: 'Aisyah & Ahmad', themeName: 'Nocturne', publishedAt: createdAt, expiredAt: createdAt,
  }, {
    rsvps: [
      { id: '1', name: 'Tamu 1', attendance: 'HADIR', guestCount: 3, createdAt },
      { id: '2', name: 'Tamu 2', attendance: 'TIDAK_HADIR', guestCount: 0, createdAt },
    ],
    wishes: [{ id: '3', name: '=1+1', message: '<Selamat> & bahagia', createdAt }],
  }));
  expect(parts.get('xl/workbook.xml')).toContain('name="Ringkasan"');
  expect(parts.get('xl/workbook.xml')).toContain('name="Kehadiran"');
  expect(parts.get('xl/workbook.xml')).toContain('name="Ucapan"');
  expect(parts.get('xl/worksheets/sheet1.xml')).toContain('Aisyah &amp; Ahmad');
  expect(parts.get('xl/worksheets/sheet1.xml')).toContain('<c r="B9"><v>3</v></c>');
  expect(parts.get('xl/worksheets/sheet2.xml')).toContain('03:10:00 WIB');
  expect(parts.get('xl/worksheets/sheet2.xml')).toContain('Tidak hadir');
  expect(parts.get('xl/worksheets/sheet3.xml')).toContain('=1+1');
  expect(parts.get('xl/worksheets/sheet3.xml')).not.toContain('<f>');
  expect(parts.get('xl/worksheets/sheet3.xml')).toContain('&lt;Selamat&gt; &amp; bahagia');
});

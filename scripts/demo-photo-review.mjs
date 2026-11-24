import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'services/web-frontend/public/storefront');
const manifest = join(root, 'docs/demo-photo-review.json');
const themes = {
  botanical: 'Berhijab',
  nocturne: 'Berhijab',
  'velvet-rose': 'Berhijab',
  'puspa-jawa': 'Berhijab',
  'ivory-studio': 'Berhijab',
  azura: 'Berhijab',
};
const roles = ['cover', 'bride', 'groom', 'gallery', 'gallery-02', 'gallery-03', 'gallery-04', 'gallery-05', 'gallery-06'];
const filename = (theme, role) => 'demo-id-2026-' + theme + '-' + role + '.webp';

const minimumLongEdge = 1536;
const minimumShortEdge = 900;
const isHD = (width, height) => Math.max(width, height) >= minimumLongEdge && Math.min(width, height) >= minimumShortEdge;

function webpDimensions(bytes) {
  if (bytes.length < 12 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Invalid WebP signature');
  const end = 8 + bytes.readUInt32LE(4);
  if (end !== bytes.length) throw new Error('Invalid WebP RIFF length');
  for (let offset = 12; offset + 8 <= end;) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (size > end - start) throw new Error('Truncated WebP chunk');
    if (type === 'VP8X' && size >= 10) {
      return { width: bytes.readUIntLE(start + 4, 3) + 1, height: bytes.readUIntLE(start + 7, 3) + 1 };
    }
    if (type === 'VP8 ' && size >= 10 && (bytes[start] & 1) === 0 &&
        bytes[start + 3] === 0x9d && bytes[start + 4] === 0x01 && bytes[start + 5] === 0x2a) {
      return { width: bytes.readUInt16LE(start + 6) & 0x3fff, height: bytes.readUInt16LE(start + 8) & 0x3fff };
    }
    if (type === 'VP8L' && size >= 5 && bytes[start] === 0x2f) {
      const bits = bytes.readUInt32LE(start + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    offset = start + size + (size & 1);
  }
  throw new Error('WebP dimensions unavailable');
}

async function load(directory, requireHD = false) {
  const photos = [];
  const hashes = new Set();
  for (const [theme, hijab] of Object.entries(themes)) {
    for (const role of roles) {
      const name = filename(theme, role);
      const bytes = await readFile(join(directory, name));
      if (bytes.length <= 4000 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
          bytes.toString('ascii', 8, 12) !== 'WEBP') {
        throw new Error('WebP tidak valid: ' + name);
      }
      const { width, height } = webpDimensions(bytes);
      if (!width || !height) throw new Error('Invalid dimensions: ' + name);
      if (requireHD && !isHD(width, height)) {
        throw new Error('Foto belum HD: ' + name + ' (' + width + '×' + height + ')');
      }
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (hashes.has(hash)) throw new Error('Foto berulang: ' + name);
      hashes.add(hash);
      photos.push({ theme, hijab, role, name, bytes, hash, width, height });
    }
  }
  return photos;
}

function reviewRecord(photos) {
  return {
    requirements: themes,
    minimumLongEdge,
    minimumShortEdge,
    sha256: Object.fromEntries(photos.map(photo => [photo.name, photo.hash])),
  };
}

async function preview(directory) {
  const photos = await load(directory);
  const rows = Object.entries(themes).map(([theme, hijab]) => {
    const cells = photos.filter(photo => photo.theme === theme).map(photo =>
      '<figure><img src="data:image/webp;base64,' + photo.bytes.toString('base64') +
      '" alt="' + photo.role + '"><figcaption>' + photo.role + ' — ' + photo.width + '×' + photo.height + (!isHD(photo.width, photo.height) ? ' (belum HD)' : '') + '</figcaption></figure>').join('');
    return '<section><h2>' + theme + ' — ' + hijab + '</h2><div>' + cells + '</div></section>';
  }).join('');
  const html = '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Review karakter DEMO</title><style>body{font:16px system-ui;background:#fff;color:#222;margin:24px}section{border-top:1px solid #ccc}section div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}figure{margin:0}img{width:100%;height:320px;object-fit:contain;background:#eee}figcaption{text-align:center}@media(max-width:720px){section div{grid-template-columns:repeat(2,minmax(0,1fr))}img{height:240px}}</style>' +
    '<h1>Review 54 foto DEMO</h1><p>Periksa pasangan yang sama, hijab konsisten, pose berbeda, dan tidak ada foto ulang. Format dan hash bukan bukti konsistensi wajah.</p>' + rows + '</html>';
  const output = join(await mkdtemp(join(tmpdir(), 'demo-photo-review-')), 'index.html');
  await writeFile(output, html);
  console.log('Buka di browser: ' + output);
}

async function main() {
  const [command = 'preview', input, flag] = process.argv.slice(2);
  if (command === 'preview') {
    if (flag) throw new Error('Penggunaan: preview [direktori]');
    await preview(input ? resolve(input) : target);
  } else if (command === 'install') {
    if (!input || flag !== '--visually-reviewed') {
      throw new Error('Penggunaan: install <direktori> --visually-reviewed (hanya setelah review manusia)');
    }
    const photos = await load(resolve(input), true);
    // Semua berkas divalidasi sebelum ada penulisan.
    await mkdir(target, { recursive: true });
    for (const photo of photos) await writeFile(join(target, photo.name), photo.bytes);
    await mkdir(dirname(manifest), { recursive: true });
    await writeFile(manifest, JSON.stringify(reviewRecord(photos), null, 2) + '\n');
    console.log('54 aset DEMO terpasang. Periksa git diff dan jalankan pengujian.');
  } else if (command === 'validate') {
    if (flag) throw new Error('Penggunaan: validate [direktori]');
    await load(input ? resolve(input) : target, true);
    console.log('54 WebP unik memenuhi dimensi HD minimum.');
  } else if (command === 'check') {
    if (input) throw new Error('Penggunaan: check');
    const photos = await load(target, true);
    const saved = JSON.parse(await readFile(manifest, 'utf8'));
    if (JSON.stringify(saved) !== JSON.stringify(reviewRecord(photos))) {
      throw new Error('Aset berubah setelah review; lakukan review ulang.');
    }
    console.log('54 hash aset cocok dengan catatan review manual.');
  } else {
    throw new Error('Perintah: preview [direktori], validate [direktori], install <direktori> --visually-reviewed, check');
  }
}
main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(new URL('../../apps/kos/package.json', import.meta.url));
const sharp = require('sharp');
const fontkit = require('fontkit');
const fontDirectory = `${root}apps/kos/node_modules/@fontsource/noto-sans/files`;
const boldFont = fontkit.openSync(`${fontDirectory}/noto-sans-latin-700-normal.woff`);
const regularFont = fontkit.openSync(`${fontDirectory}/noto-sans-latin-400-normal.woff`);

const products = {
  landing: {
    glyph: '<path d="M256 88 96 172l160 84 160-84zM96 256l160 84 160-84M96 340l160 84 160-84" fill="none" stroke="#fff" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>',
    tagline: 'Satu rumah untuk solusi digital Anda.',
  },
  laundry: {
    glyph: '<rect x="146" y="104" width="220" height="300" rx="30" fill="none" stroke="#fff" stroke-width="24"/><path d="M146 170h220" stroke="#fff" stroke-width="24"/><circle cx="256" cy="274" r="66" fill="none" stroke="#fff" stroke-width="24"/><path d="M194 232c28 36 28 56 0 84M318 232c-28 36-28 56 0 84" fill="none" stroke="#fff" stroke-width="15" stroke-linecap="round"/>',
    tagline: 'Terima cucian. Pantau proses. Kirim nota.',
  },
  booking: {
    glyph: '<rect x="112" y="132" width="288" height="272" rx="30" fill="none" stroke="#fff" stroke-width="24"/><path d="M112 210h288M186 94v78m140-78v78" stroke="#fff" stroke-width="24" stroke-linecap="round"/><path d="m200 304 40 40 78-88" fill="none" stroke="#fff" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>',
    tagline: 'Atur jadwal. Terima reservasi.',
  },
  order: {
    glyph: '<rect x="112" y="112" width="124" height="124" rx="18" fill="none" stroke="#fff" stroke-width="22"/><rect x="276" y="112" width="124" height="124" rx="18" fill="none" stroke="#fff" stroke-width="22"/><rect x="112" y="276" width="124" height="124" rx="18" fill="none" stroke="#fff" stroke-width="22"/><path d="M276 288h124M338 288v112M288 350h100" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round"/>',
    tagline: 'Pesan dari meja. Bayar di kasir.',
  },
  kos: {
    glyph: '<path d="M256 92 100 216v198h312V216z" fill="none" stroke="#fff" stroke-width="24" stroke-linejoin="round"/><path d="M214 414V290h84v124M344 242v-70h38v100" fill="none" stroke="#fff" stroke-width="24" stroke-linejoin="round"/>',
    tagline: 'Kelola kamar. Catat sewa.',
  },
  cash: {
    glyph: '<rect x="92" y="148" width="328" height="232" rx="30" fill="none" stroke="#fff" stroke-width="24"/><path d="M92 214h328M310 278h110" stroke="#fff" stroke-width="24" stroke-linecap="round"/><path d="M168 284v58M216 284v58" stroke="#fff" stroke-width="20" stroke-linecap="round"/>',
    tagline: 'Kas rapi. Laporan transparan.',
  },
  absen: {
    glyph: '<rect x="132" y="112" width="248" height="304" rx="28" fill="none" stroke="#fff" stroke-width="24"/><path d="M206 112V76h100v36M132 188h248" stroke="#fff" stroke-width="24" stroke-linecap="round"/><path d="m198 294 46 46 78-92" fill="none" stroke="#fff" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>',
    tagline: 'Atur shift. Catat kehadiran.',
  },
};

function iconSvg(color, glyph, pad = 0) {
  const scale = pad ? 0.72 : 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" fill="${color}"/>
    <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${glyph}</g>
  </svg>`;
}

function textPath(text, x, y, size, font, fill) {
  const scale = size / font.unitsPerEm;
  const run = font.layout(text);
  let cursor = x;
  const outlines = [];
  for (let index = 0; index < run.glyphs.length; index += 1) {
    const glyph = run.glyphs[index];
    const position = run.positions[index];
    const path = glyph.path
      .scale(scale, -scale)
      .translate(cursor + position.xOffset * scale, y - position.yOffset * scale)
      .toSVG();
    if (path) outlines.push(path);
    cursor += position.xAdvance * scale;
  }
  return `<path d="${outlines.join(' ')}" fill="${fill}"/>`;
}

function socialSvg(color, name, tagline, glyph) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#f5f7fa"/>
    <rect width="1200" height="14" fill="${color}"/>
    <g transform="translate(84 110) scale(.34)"><rect width="512" height="512" fill="${color}"/><g>${glyph}</g></g>
    ${textPath('MUMIX', 300, 268, 26, boldFont, color)}
    ${textPath(name, 300, 356, 58, boldFont, '#172b24')}
    ${textPath(tagline, 300, 424, 26, regularFont, '#52675d')}
    ${textPath('www.mumix.biz.id', 84, 566, 24, regularFont, '#52675d')}
  </svg>`;
}

function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const entries = Buffer.alloc(16 * pngs.length);
  let offset = header.length + entries.length;
  pngs.forEach(({ size, data }, index) => {
    const at = index * 16;
    entries.writeUInt8(size >= 256 ? 0 : size, at);
    entries.writeUInt8(size >= 256 ? 0 : size, at + 1);
    entries.writeUInt8(0, at + 2);
    entries.writeUInt8(0, at + 3);
    entries.writeUInt16LE(1, at + 4);
    entries.writeUInt16LE(32, at + 6);
    entries.writeUInt32LE(data.length, at + 8);
    entries.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, entries, ...pngs.map(({ data }) => data)]);
}

for (const [id, extra] of Object.entries(products)) {
  const app = id === 'landing' ? 'landing' : id === 'order' ? 'order' : id === 'cash' ? 'cash' : id;
  const publicDir = `${root}apps/${app}/public`;
  const { site } = await import(`${root}apps/${app}/src/seo/site.mjs`);
  const color = site.themeColor;
  const source = iconSvg(color, extra.glyph);
  await mkdir(`${publicDir}/icons`, { recursive: true });
  await mkdir(`${publicDir}/og`, { recursive: true });

  const png = {};
  for (const size of [16, 32, 48, 96, 144, 180, 192, 512]) {
    png[size] = await sharp(Buffer.from(size === 16 || size === 32 ? iconSvg(color, extra.glyph, 1) : source))
      .resize(size, size)
      .png()
      .toBuffer();
  }
  await writeFile(`${publicDir}/favicon.ico`, ico([16, 32, 48].map((size) => ({ size, data: png[size] }))));
  for (const size of [48, 96, 144, 192, 512]) {
    await writeFile(`${publicDir}/icons/icon-${size}.png`, png[size]);
  }
  await writeFile(`${publicDir}/icons/icon-maskable-512.png`, await sharp(Buffer.from(iconSvg(color, extra.glyph, 1))).resize(512, 512).png().toBuffer());
  await writeFile(`${publicDir}/apple-touch-icon.png`, png[180]);
  await writeFile(`${publicDir}/og/${id}.png`, await sharp(Buffer.from(socialSvg(color, site.name, extra.tagline, extra.glyph))).png().toBuffer());
  await writeFile(`${publicDir}/manifest.webmanifest`, `${JSON.stringify({
    id: '/',
    name: site.name,
    short_name: site.name,
    description: site.description,
    lang: 'id',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: site.backgroundColor ?? '#f5f7fa',
    theme_color: site.themeColor,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2)}\n`);
  console.log(`icons and manifest: ${id}`);
}

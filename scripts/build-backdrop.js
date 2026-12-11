// Build the /support backdrop and the mascot set from the approved GPT Image art.
//
//   node scripts/build-backdrop.js [dir with bg-sky-wide.png, bg-sky-tall.png, mascot-*.png]
//
// Needs `sharp` (npm i sharp) and writes into public/assets/support/. The page needs no build
// step: this only regenerates the pictures the page already references, so run it when the art
// changes and commit the result. It prints the trimmed mascot sizes, which are the aspect ratio
// the reserved box in support.css is built on (--mascot-ar).
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2] || 'D:/Workspace/sc117-assets/sponsor-2026-12/gpt/bg2';
const OUT = path.resolve(__dirname, '../public/assets/support');

const SKIES = [
  { name: 'sky-wide', file: 'bg-sky-wide.png', w: 2172, h: 724, widths: [640, 960, 1280, 1600, 1920, 2172], fallback: 1600 },
  { name: 'sky-tall', file: 'bg-sky-tall.png', w: 941, h: 1672, widths: [480, 720, 941], fallback: 941 },
];
const MASCOTS = [
  { key: 'a', file: 'mascot-a-cloud-sit.png' },
  { key: 'b', file: 'mascot-b-star.png' },
  { key: 'c', file: 'mascot-c-welcome.png' },
];
const MASCOT_WIDTHS = [240, 480, 640, 760, 900, 1100];
const MASCOT_FALLBACK = 640;
const PAD = 8; // transparent border kept around a trimmed mascot, so no edge is ever cut

const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1) + ' KB';

async function alphaBox(file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * ch + ch - 1] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error('no opaque pixel in ' + file);
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1, full: `${info.width}x${info.height}` };
}

(async () => {
  for (const sky of SKIES) {
    const src = path.join(SRC, sky.file);
    const meta = await sharp(src).metadata();
    if (meta.width !== sky.w || meta.height !== sky.h) throw new Error(`${sky.file} is ${meta.width}x${meta.height}, expected ${sky.w}x${sky.h}`);
    const base = sharp(src);
    for (const w of sky.widths) {
      await base.clone().resize(w).avif({ quality: 52, effort: 4 }).toFile(path.join(OUT, `${sky.name}-${w}.avif`));
      await base.clone().resize(w).webp({ quality: 74, effort: 5 }).toFile(path.join(OUT, `${sky.name}-${w}.webp`));
    }
    await base.clone().resize(sky.fallback).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(OUT, `${sky.name}-${sky.fallback}.jpg`));
    console.log(sky.name, sky.widths.map((w) => `${w}: ${kb(path.join(OUT, `${sky.name}-${w}.avif`))} avif / ${kb(path.join(OUT, `${sky.name}-${w}.webp`))} webp`).join('  '));
    console.log(' ', `${sky.name}-${sky.fallback}.jpg`, kb(path.join(OUT, `${sky.name}-${sky.fallback}.jpg`)));
  }

  for (const m of MASCOTS) {
    const src = path.join(SRC, m.file);
    const box = await alphaBox(src);
    const trimmed = sharp(src)
      .extract({ left: box.left, top: box.top, width: box.width, height: box.height })
      .extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, background: { r: 0, g: 0, b: 0, alpha: 0 } });
    const out = await trimmed.clone().png().toBuffer({ resolveWithObject: true });
    const w = out.info.width, h = out.info.height;
    for (const width of MASCOT_WIDTHS) {
      await sharp(out.data).resize(width).avif({ quality: 46, effort: 6 }).toFile(path.join(OUT, `mascot-${m.key}-${width}.avif`));
      await sharp(out.data).resize(width).webp({ quality: 74, effort: 6 }).toFile(path.join(OUT, `mascot-${m.key}-${width}.webp`));
    }
    await sharp(out.data).resize(MASCOT_FALLBACK).png({ palette: true, quality: 88, effort: 9 }).toFile(path.join(OUT, `mascot-${m.key}-${MASCOT_FALLBACK}.png`));
    console.log(`mascot-${m.key}`, `${box.full} → ${w}x${h} (ar ${(w / h).toFixed(4)})`, MASCOT_WIDTHS.map((x) => `${x}: ${kb(path.join(OUT, `mascot-${m.key}-${x}.avif`))}/${kb(path.join(OUT, `mascot-${m.key}-${x}.webp`))}`).join('  '), `png ${kb(path.join(OUT, `mascot-${m.key}-${MASCOT_FALLBACK}.png`))}`);
  }
})();

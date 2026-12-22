// One row per signal: 12 photos spread evenly over everything the head fires on (scores from folds that did not see
// the photo). Green bar = the photo carries the label. For checking by eye that a head learned the signal itself.
// usage: node fired.mjs <key> <out.jpg> <signal> <signal> ...
import fs from 'node:fs';
import sharp from 'sharp';
const [key, out, ...sigs] = process.argv.slice(2);
const oof = JSON.parse(fs.readFileSync(`out/${key}.oof.json`, 'utf8'));
const acc = JSON.parse(fs.readFileSync(process.env.ACC, 'utf8'));
const per = 12, cell = 100;
const comp = [];
for (const [row, sig] of sigs.entries()) {
  const o = oof[sig];
  const thr = Number(process.env['THR_' + sig] ?? acc.shipped[sig]?.threshold);
  const fired = o.oof.map((_, i) => i).filter((i) => o.oof[i] >= thr).sort((a, b) => o.oof[b] - o.oof[a]);
  const pick = Array.from({ length: Math.min(per, fired.length) }, (_, k) => fired[Math.floor((k * fired.length) / Math.min(per, fired.length))]);
  console.log(sig.padEnd(12), 'thr', thr, 'fired', fired.length, 'labelled among fired', fired.filter((i) => o.y[i]).length, '| shown labelled', pick.filter((i) => o.y[i]).length, '/', pick.length);
  for (const [n, i] of pick.entries()) {
    const id = o.ids[i];
    const file = fs.existsSync(`data/img/${id}.jpg`) ? `data/img/${id}.jpg` : `neg/img/${id}.jpg`;
    comp.push({ input: await sharp(file).resize(cell, cell, { fit: 'cover' }).toBuffer(), left: n * cell, top: row * cell });
    if (o.y[i]) comp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="5"><rect width="${cell}" height="5" fill="#18a34a"/></svg>`), left: n * cell, top: row * cell });
  }
}
await sharp({ create: { width: per * cell, height: sigs.length * cell, channels: 3, background: '#222' } }).composite(comp).jpeg({ quality: 70 }).toFile(out);

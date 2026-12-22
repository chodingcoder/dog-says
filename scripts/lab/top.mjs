// Contact sheet of the photos a head scores highest (scores from folds that did not see the photo).
// Labelled photos get a green bar; the others are the ones to judge by eye.
// usage: node top.mjs <key> <signal> <count> <out.jpg> [skip]
import fs from 'node:fs';
import sharp from 'sharp';
const [key, sig, countArg, out, skipArg] = process.argv.slice(2);
const o = JSON.parse(fs.readFileSync(`out/${key}.oof.json`, 'utf8'))[sig];
const order = o.oof.map((_, i) => i).sort((a, b) => o.oof[b] - o.oof[a]).slice(Number(skipArg || 0), Number(skipArg || 0) + Number(countArg));
const cols = 8, cell = 150, rows = Math.ceil(order.length / cols);
const comp = [];
for (const [n, i] of order.entries()) {
  const id = o.ids[i];
  const file = fs.existsSync(`data/img/${id}.jpg`) ? `data/img/${id}.jpg` : `neg/img/${id}.jpg`;
  const x = (n % cols) * cell, y = Math.floor(n / cols) * cell;
  comp.push({ input: await sharp(file).resize(cell, cell, { fit: 'cover' }).toBuffer(), left: x, top: y });
  const colour = o.y[i] ? '#18a34a' : '#000a';
  comp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="20"><rect width="${o.y[i] ? cell : 30}" height="${o.y[i] ? 6 : 20}" fill="${colour}"/><rect width="30" height="20" fill="${colour}"/><text x="15" y="15" font-family="Arial" font-size="13" font-weight="bold" fill="#fff" text-anchor="middle">${n + 1 + Number(skipArg || 0)}</text></svg>`), left: x, top: y });
}
await sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: '#222' } }).composite(comp).jpeg({ quality: 72 }).toFile(out);
console.log(sig, 'labelled in this sheet:', order.filter((i) => o.y[i]).length, '/', order.length, ' score range', o.oof[order[0]].toFixed(2), '..', o.oof[order[order.length - 1]].toFixed(2));
fs.writeFileSync(out.replace(/\.jpg$/, '.json'), JSON.stringify(order.map((i) => ({ id: o.ids[i], y: o.y[i], z: o.oof[i] }))));

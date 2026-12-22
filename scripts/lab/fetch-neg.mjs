// Photos that are NOT dogs, for teaching the "is there a dog at all?" gate. Listed by search on Wikimedia Commons.
// Output: neg/index.json and neg/img/<id>.jpg (500px thumbnails). Safe to run again.
import fs from 'node:fs';
import path from 'node:path';
const UA = 'dog-signal-eval/0.1 (local research script)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUERIES = {
  cat: ['cat sitting', 'kitten', 'cat face', 'cat lying sofa'],
  person: ['portrait woman', 'portrait man', 'selfie', 'children playing', 'baby'],
  animal: ['wolf', 'red fox', 'rabbit pet', 'horse', 'cow', 'bear', 'hamster', 'bird on branch', 'sheep'],
  toy: ['teddy bear', 'plush toy', 'stuffed animal toy'],
  scene: ['living room interior', 'kitchen interior', 'street city', 'mountain landscape', 'beach', 'forest path'],
  thing: ['plate of food', 'car parked', 'flower closeup', 'shoes', 'book page text', 'laptop desk', 'sofa furniture'],
};
fs.mkdirSync('neg/img', { recursive: true });
const indexFile = 'neg/index.json';
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {};
async function api(params) {
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status === 429) { await sleep(5000 * (attempt + 1)); continue; }
    return r.json();
  }
  return {};
}
for (const [group, queries] of Object.entries(QUERIES)) {
  for (const q of queries) {
    if (Object.values(index).some((m) => m.query === q)) continue;
    const j = await api({ action: 'query', generator: 'search', gsrsearch: `filetype:bitmap ${q} -dog -dogs -puppy`, gsrnamespace: '6', gsrlimit: '26', prop: 'imageinfo', iiprop: 'url|size|mime', iiurlwidth: '500' });
    let n = 0;
    for (const page of (j.query && j.query.pages) || []) {
      const info = page.imageinfo && page.imageinfo[0];
      if (!info || !/jpeg/.test(info.mime || '') || !info.thumburl || !/\/thumb\//.test(info.thumburl)) continue;
      if (/dog|puppy|hund|chien|perro/i.test(page.title)) continue;
      index['n' + page.pageid] = { title: page.title, group, query: q, thumb: info.thumburl };
      n++;
    }
    console.log(`${group} / ${q}: ${n}`);
    fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
    await sleep(1200);
  }
}
let ok = 0, skip = 0;
for (const [id, meta] of Object.entries(index)) {
  const file = path.join('neg/img', id + '.jpg');
  if (fs.existsSync(file)) continue;
  try {
    const r = await fetch(meta.thumb, { headers: { 'User-Agent': UA } });
    if (!r.ok) { skip++; await r.arrayBuffer(); if (r.status === 429) await sleep(5000); continue; }
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    ok++;
  } catch { skip++; }
  await sleep(700);
}
console.log(`finished: ${ok} downloaded, ${skip} skipped, ${Object.keys(index).length} listed`);

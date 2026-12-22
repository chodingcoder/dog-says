// Fetch weakly labelled dog photos (500px thumbnails) from Wikimedia Commons categories.
// Output: data/img/<pageid>.jpg and data/index.json  { pageid: {title, cats[], license, artist, w, h} }
// Polite: one API call per second, downloads two at a time with a gap, backs off on 429.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('data');
const IMG = path.join(OUT, 'img');
fs.mkdirSync(IMG, { recursive: true });
const UA = 'dog-signal-eval/0.1 (local research script)';

/** category -> max files */
const CATS = {
  // mouth
  'Yawning dogs': 200, 'Dogs sticking out the tongue': 200, 'Dogs panting': 200, 'Dogs licking lips': 200,
  'Dogs snarling': 200, 'Aggression in dogs': 200, 'Dogs barking': 150, 'Dogs howling': 50, 'Dogs biting': 80,
  // eyes / face
  'Dogs showing side-eye': 200, 'Happy-looking dogs': 200, 'Sad-looking dogs': 200, 'Dogs tilting head': 200,
  'Attentive dogs': 150, 'Curious dogs': 100, 'Dogs looking at viewer': 150, 'Dogs looking up': 100,
  'Dogs looking back': 80, 'Dogs turning away': 50, 'Calming signals (dog behavior)': 100,
  // posture
  'Dogs bowing to initiate play': 200, 'Supine dogs': 150, 'Sleeping dogs': 150, 'Curled up dogs': 80,
  'Prone dogs (head on ground)': 120, 'Sphinxing dogs': 80, 'Lying dogs (sideways)': 100, 'Dogs cowering': 50,
  'Crouching dogs': 50, 'Hiding dogs': 50, 'Stretching dogs': 50, 'Dogs rolling': 50,
  'Sitting dogs': 100, 'Standing dogs': 100, 'Running dogs': 100, 'Jumping dogs': 100,
  'Dogs standing on rear legs': 100, 'Dogs jumping up on people': 80, 'Begging dogs': 50, 'Dogs sitting pretty': 50,
  'Dog handshakes': 50, 'Dogs wagging tail': 50, 'Dogs waiting': 80, 'Dogs pulling on leash': 50,
  // play / objects / scene
  'Playing dogs': 110, 'Dogs carrying toys': 50, 'Dogs with balls': 110, 'Dogs fetching': 100, 'Dogs chewing': 60,
  'Dogs wearing clothes': 100, 'Dogs eating': 100, 'Dogs sniffing': 80, 'Dogs licking people': 50,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params) {
  const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    const text = await r.text();
    if (r.ok && text.startsWith('{')) { await sleep(1100); return JSON.parse(text); }
    const wait = 5000 * (attempt + 1);
    console.log(`  api busy (${r.status}), waiting ${wait / 1000}s`);
    await sleep(wait);
  }
  throw new Error('api failed: ' + u);
}

const indexFile = path.join(OUT, 'index.json');
/** @type {Record<string, any>} */
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {};
const SKIP = /painting|drawing|statue|sculpture|engraving|illustration|logo|cartoon|comic|stamp|coat of arms|mosaic|relief|fresco|sketch|lithograph|etching|woodcut|\(art\)|museum/i;
const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);

for (const [cat, max] of Object.entries(CATS)) {
  let got = 0;
  let cont = {};
  while (got < max) {
    const j = await api({
      action: 'query', generator: 'categorymembers', gcmtitle: 'Category:' + cat, gcmtype: 'file', gcmlimit: '50',
      prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '500',
      iiextmetadatafilter: 'LicenseShortName|Artist', ...cont,
    });
    const pages = (j.query && j.query.pages) || [];
    for (const p of pages) {
      const ii = p.imageinfo && p.imageinfo[0];
      if (!ii || !/^image\/(jpeg|png)$/.test(ii.mime) || !ii.thumburl) continue;
      if (ii.width < 300 || ii.height < 300) continue;
      if (SKIP.test(p.title)) continue;
      if (got >= max) break;
      const id = String(p.pageid);
      if (!index[id]) {
        index[id] = {
          title: p.title, cats: [], thumb: ii.thumburl, w: ii.thumbwidth, h: ii.thumbheight,
          license: strip(ii.extmetadata && ii.extmetadata.LicenseShortName && ii.extmetadata.LicenseShortName.value),
          artist: strip(ii.extmetadata && ii.extmetadata.Artist && ii.extmetadata.Artist.value),
          page: ii.descriptionurl,
        };
      }
      if (!index[id].cats.includes(cat)) index[id].cats.push(cat);
      got++;
    }
    if (!j.continue) break;
    cont = j.continue;
  }
  console.log(String(got).padStart(4), cat);
  fs.writeFileSync(indexFile, JSON.stringify(index));
}

// downloads
const todo = Object.entries(index).filter(([id]) => !fs.existsSync(path.join(IMG, id + '.jpg')));
console.log(`images to download: ${todo.length} of ${Object.keys(index).length}`);
let done = 0, failed = 0;
async function worker() {
  for (;;) {
    const item = todo.shift();
    if (!item) return;
    const [id, meta] = item;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const r = await fetch(meta.thumb, { headers: { 'User-Agent': UA } });
        if (r.status === 429 || r.status >= 500) { await sleep(8000 * (attempt + 1)); continue; }
        if (!r.ok) { failed++; break; }
        fs.writeFileSync(path.join(IMG, id + '.jpg'), Buffer.from(await r.arrayBuffer()));
        done++;
        break;
      } catch { await sleep(3000); }
    }
    if ((done + failed) % 100 === 0) console.log(`  ${done} ok, ${failed} failed, ${todo.length} left`);
    await sleep(350);
  }
}
await Promise.all([worker(), worker()]);
console.log(`finished: ${done} downloaded, ${failed} failed`);

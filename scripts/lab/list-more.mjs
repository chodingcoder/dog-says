// Fetch weakly labelled dog photos (500px thumbnails) from Wikimedia Commons categories.
// Output: data/img/<pageid>.jpg and data/index.json  { pageid: {title, cats[], license, artist, w, h} }
// Polite: one API call per second, downloads two at a time with a gap, backs off on 429.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('data');
const IMG = path.join(OUT, 'img');
fs.mkdirSync(IMG, { recursive: true });
const UA = 'dog-signal-eval/0.1 (local research script)';

const CATS = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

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

console.log('listed; index now has', Object.keys(index).length);

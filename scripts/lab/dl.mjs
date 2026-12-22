// Download thumbnails that are listed in data/index.json but not on disk yet. Safe to run again.
// A photo that answers 429 or an error is skipped for this run (run again later to retry).
import fs from 'node:fs';
import path from 'node:path';
const UA = 'dog-signal-eval/0.1 (local research script)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IMG = path.resolve('data/img');
fs.mkdirSync(IMG, { recursive: true });
const index = JSON.parse(fs.readFileSync('data/index.json', 'utf8'));
// only real thumbnails: an "original file" address is throttled hard and can be huge
const todo = Object.entries(index).filter(([id, m]) => !fs.existsSync(path.join(IMG, id + '.jpg')) && /\/thumb\//.test(m.thumb));
console.log(`${todo.length} to download of ${Object.keys(index).length}`);
let done = 0, skipped = 0, pause = 0;
async function worker() {
  for (;;) {
    const item = todo.shift();
    if (!item) return;
    const [id, meta] = item;
    if (pause) await sleep(pause);
    try {
      const r = await fetch(meta.thumb, { headers: { 'User-Agent': UA } });
      if (r.status === 429) { skipped++; pause = 4000; setTimeout(() => { pause = 0; }, 4000); await r.arrayBuffer(); continue; }
      if (!r.ok) { skipped++; await r.arrayBuffer(); continue; }
      fs.writeFileSync(path.join(IMG, id + '.jpg'), Buffer.from(await r.arrayBuffer()));
      done++;
    } catch { skipped++; }
    if ((done + skipped) % 200 === 0) console.log(`  ${done} ok, ${skipped} skipped, ${todo.length} left`);
    await sleep(250);
  }
}
await Promise.all([worker(), worker(), worker()]);
console.log(`finished: ${done} downloaded, ${skipped} skipped`);

#!/usr/bin/env node
// Runs the real app in a hidden Chrome or Edge on this computer and checks the whole chain:
// the model downloads in pieces and starts, photos are read, the screens work, nothing is asked of another
// website, and the app still works after the server is gone (offline).
//
//   node scripts/browser-check.mjs            check, print what was measured
//   node scripts/browser-check.mjs --shots    also write docs/hero.png and docs/hero.ko.png
//
// No window appears. Needs Chrome or Edge (set CHROME_PATH if it is somewhere unusual). No dependencies.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './lib/chrome.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots');
const PHONE = { width: 390, height: 844, scale: 2, mobile: true };

const results = [];
function ok(what, detail = '') { results.push(what); console.log(`  ok  ${what}${detail ? `  (${detail})` : ''}`); }
function must(condition, what, detail = '') {
  if (!condition) throw new Error(`FAILED: ${what}${detail ? `  (${detail})` : ''}`);
  ok(what, detail);
}

const freePort = () => new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = /** @type {net.AddressInfo} */ (s.address()); s.close(() => resolve(port)); });
});

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('running at')) resolve(null); });
    child.on('exit', () => reject(new Error('the server stopped')));
  });
  let stopping = null;
  const stop = () => (stopping ??= new Promise((r) => { if (child.exitCode !== null) return r(null); child.on('exit', () => r(null)); child.kill(); }));
  return { base: `http://localhost:${port}`, stop };
}

const READY = 'window.dogSays && window.dogSays.state.model.phase === "ready"';
const text = (id) => `document.getElementById(${JSON.stringify(id)}).textContent.trim()`;

const server = await startServer();
const browser = await launchBrowser();
const shots = {};
try {
  /* 1. first visit: the model arrives in pieces, is checked and starts */
  let page = await browser.newPage(PHONE);
  let t0 = Date.now();
  await page.goto(`${server.base}/?debug&nosw&lang=en`);
  await page.waitFor(READY, 180_000);
  const first = await page.eval('({ ms: window.dogSays.state.model.startMs, phase: window.dogSays.state.model.phase })');
  const parts = page.requests.filter((u) => /\/model\/.+\.part\d+$/.test(u)).length;
  must(parts >= 2, 'the model was downloaded in pieces and passed its checksum', `${parts} pieces, ready ${((Date.now() - t0) / 1000).toFixed(1)}s after opening the page`);

  /* 2. the browser sees what the lab saw */
  const cosines = await page.eval(`(async () => {
    const lab = await fetch('test/fixtures/embeddings.json').then((r) => r.json());
    const out = {};
    for (const name of Object.keys(lab)) {
      const blob = await fetch('test/fixtures/' + name + '.jpg').then((r) => r.blob());
      const t = performance.now();
      const seen = await window.dogSays.reader.look(blob);
      let dot = 0;
      for (let i = 0; i < lab[name].length; i++) dot += seen.vector[i] * lab[name][i];
      out[name] = { cos: dot, ms: Math.round(performance.now() - t), signals: Object.keys(seen.signals), dog: seen.gates.dog ? seen.gates.dog.pass : null };
    }
    return out;
  })()`);
  const lowest = Math.min(...Object.values(cosines).map((c) => c.cos));
  const times = Object.values(cosines).map((c) => c.ms).sort((a, b) => a - b);
  must(lowest > 0.99, 'photo fingerprints match the lab\'s (same code, same model, same runtime)', `lowest agreement ${lowest.toFixed(4)} over ${times.length} photos`);
  ok('reading one photo', `median ${times[times.length >> 1]} ms on this computer`);
  must(Object.values(cosines).every((c) => c.dog !== false), 'every test photo of a dog is accepted as a dog');
  for (const [name, c] of Object.entries(cosines)) console.log(`        ${name.padEnd(10)} ${c.signals.join(', ') || '(no signal sure enough)'}`);

  /* 3. not a dog */
  const scene = await page.eval(`(async () => {
    const c = new OffscreenCanvas(400, 300);
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 300);
    sky.addColorStop(0, '#6fb1e8'); sky.addColorStop(0.6, '#dff0fb'); sky.addColorStop(0.6, '#4d8a3c'); sky.addColorStop(1, '#2f5d26');
    g.fillStyle = sky; g.fillRect(0, 0, 400, 300);
    g.fillStyle = '#fff6c9'; g.beginPath(); g.arc(320, 60, 28, 0, 7); g.fill();
    const seen = await window.dogSays.reader.look(await c.convertToBlob({ type: 'image/png' }));
    return seen.gates.dog ? seen.gates.dog.pass : null;
  })()`);
  must(scene === false, 'a picture with no dog in it is turned away');
  await page.close();

  /* 4. the screens, in Korean then English */
  for (const lang of ['ko', 'en']) {
    page = await browser.newPage(PHONE);
    await page.goto(`${server.base}/?debug&nosw&lang=${lang}`);
    await page.waitFor(READY, 60_000);
    shots[`${lang}-1`] = await page.screenshot();
    await page.goto(`${server.base}/?debug&nosw&lang=${lang}&sample=yawn`);
    await page.waitFor('window.dogSays && window.dogSays.state.seen && window.dogSays.state.screen === "context"', 60_000);
    shots[`${lang}-2`] = await page.screenshot();
    await page.eval('document.querySelector(\'.chip[data-context="vet"]\').click()');
    await page.waitFor('window.dogSays.state.screen === "result"');
    shots[`${lang}-3`] = await page.screenshot();
    const line = await page.eval(text('result-line'));
    const mood = await page.eval(text('result-state'));
    must(line.length > 5 && mood.length > 1, `${lang}: photo → situation → reading`, `"${line}" · ${mood}`);
    must((await page.eval('document.querySelectorAll("#result-evidence .clue").length')) >= 1, `${lang}: the reading shows what it saw in the photo`);
    must((await page.eval(text('wrong-note'))).length > 5, `${lang}: the "this can be wrong" note is on the screen`);
    // the same yawn in another situation reads differently
    await page.eval('document.getElementById("change-context").click()');
    await page.eval('document.querySelector(\'.chip[data-context="rest"]\').click()');
    await page.waitFor('window.dogSays.state.screen === "result"');
    const restMood = await page.eval(text('result-state'));
    must(restMood !== mood, `${lang}: the same photo reads differently in another situation`, `${mood} → ${restMood}`);
    // an answer from the owner changes the reading at once
    const before = await page.eval('document.getElementById("result-evidence").textContent + document.getElementById("result-line").textContent');
    await page.eval('document.querySelector(\'.opt[data-option="tail_tucked"]\').click()');
    const after = await page.eval('document.getElementById("result-evidence").textContent + document.getElementById("result-line").textContent');
    must(after !== before && (await page.eval('document.querySelector(\'.opt[data-option="tail_tucked"]\').getAttribute("aria-pressed")')) === 'true', `${lang}: answering "tail tucked" updates the reading`);
    // switching language keeps the reading on screen
    const other = lang === 'ko' ? 'en' : 'ko';
    await page.eval(`document.querySelector('.lang-btn[data-lang="${other}"]').click()`);
    must((await page.eval('document.documentElement.lang')) === other && (await page.eval('window.dogSays.state.screen')) === 'result', `${lang}: the language button switches to ${other} without losing the reading`);
    const wide = await page.eval('document.documentElement.scrollWidth > document.documentElement.clientWidth');
    must(!wide, `${lang}: nothing is wider than a phone screen`);
    must(page.errors.length === 0, `${lang}: no errors or warnings in the console`, page.errors.join(' | '));
    const outside = page.requests.filter((u) => !u.startsWith(server.base + '/') && !u.startsWith('blob:') && !u.startsWith('data:'));
    must(outside.length === 0, `${lang}: every request went to the app's own address`, `${page.requests.length} requests${outside.length ? ', outside: ' + outside.join(' ') : ''}`);
    await page.close();
  }

  /* 5. offline: visit once with the offline copy on, stop the server, open again */
  page = await browser.newPage(PHONE);
  await page.goto(`${server.base}/?debug&lang=en`);
  await page.waitFor(READY, 180_000);
  await page.waitFor('navigator.serviceWorker.ready.then((r) => !!r.active)', 30_000);
  await page.waitFor('caches.keys().then((k) => k.some((n) => n.startsWith("dog-says-shell-")) && k.some((n) => n.startsWith("dog-says-model-")))', 30_000);
  await page.eval('navigator.serviceWorker.ready.then(() => new Promise((r) => setTimeout(r, 1500)))'); // let the last files settle
  await server.stop();
  t0 = Date.now();
  await page.goto(`${server.base}/?debug&lang=en&sample=ball&context=play`);
  await page.waitFor('window.dogSays && window.dogSays.state.screen === "result"', 60_000);
  const offlineLine = await page.eval(text('result-line'));
  must(offlineLine.length > 5, 'with the server stopped, the app still opens and reads a photo', `"${offlineLine}" ${((Date.now() - t0) / 1000).toFixed(1)}s after opening`);
  await page.close();

  /* pictures for the README */
  if (SHOTS) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dog-says-shots-'));
    for (const [name, png] of Object.entries(shots)) fs.writeFileSync(path.join(dir, `${name}.png`), png);
    const WORDS = {
      en: { title: 'Dog Says', sub: 'Take a photo. Read what your dog is trying to say.', steps: ['Take or choose a photo', 'Tap what is going on', 'Read it, with the reasons'], foot: 'Runs on the phone itself. The photo never leaves the device.' },
      ko: { title: '뭐라개?', sub: '사진 한 장으로 강아지가 하려는 말을 읽어요.', steps: ['사진을 찍거나 골라요', '지금 상황을 눌러요', '강아지 말과 근거를 읽어요'], foot: '폰 안에서만 읽어요. 사진은 기기 밖으로 나가지 않아요.' },
    };
    for (const lang of ['en', 'ko']) {
      const w = WORDS[lang];
      const img = (n) => pathToFileURL(path.join(dir, `${lang}-${n}.png`)).href;
      const html = `<!doctype html><meta charset="utf-8"><style>
        * { box-sizing: border-box; margin: 0; }
        body { width: 1600px; height: 1000px; background: #fff4e6; color: #3a2a1e; font-family: "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif; padding: 44px 60px 0; overflow: hidden; }
        h1 { font-size: 54px; font-weight: 800; letter-spacing: -1px; }
        .sub { font-size: 27px; color: #7a5c46; margin-top: 4px; }
        .row { display: flex; gap: 44px; justify-content: center; margin-top: 30px; }
        .step { width: 430px; }
        .cap { display: flex; gap: 12px; align-items: center; font-size: 25px; font-weight: 700; margin-bottom: 14px; }
        .n { width: 40px; height: 40px; border-radius: 50%; background: #e8742a; color: #fff; display: grid; place-items: center; font-size: 22px; flex: none; }
        .phone { height: 690px; border-radius: 34px 34px 0 0; border: 9px solid #3a2a1e; border-bottom: 0; overflow: hidden; background: #fff; box-shadow: 0 10px 40px #7a5c4630; }
        .phone img { width: 100%; display: block; }
        .foot { position: absolute; left: 0; right: 0; bottom: 0; height: 62px; background: #3a2a1e; color: #fff4e6; font-size: 23px; font-weight: 600; display: grid; place-items: center; }
      </style>
      <h1>${w.title}</h1><p class="sub">${w.sub}</p>
      <div class="row">${[1, 2, 3].map((n) => `<div class="step"><div class="cap"><span class="n">${n}</span>${w.steps[n - 1]}</div><div class="phone"><img src="${img(n)}"></div></div>`).join('')}</div>
      <div class="foot">${w.foot}</div>`;
      const file = path.join(dir, `hero-${lang}.html`);
      fs.writeFileSync(file, html);
      const hero = await browser.newPage({ width: 1600, height: 1000, scale: 1 });
      await hero.goto(pathToFileURL(file).href);
      await hero.waitFor('[...document.images].every((i) => i.complete && i.naturalWidth > 0)');
      const out = path.join(ROOT, 'docs', lang === 'en' ? 'hero.png' : 'hero.ko.png');
      fs.writeFileSync(out, await hero.screenshot());
      await hero.close();
      console.log(`  wrote ${path.relative(ROOT, out)}`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${results.length} checks passed.`);
} catch (error) {
  console.error('\n' + (error && error.message ? error.message : error));
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.stop();
}

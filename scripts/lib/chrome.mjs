// Drives a Chrome or Edge that is already on this computer, hidden (headless), over its debugging socket.
// No dependencies. Used by scripts/browser-check.mjs only; the app itself never loads this.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
];

/** The first Chrome or Edge found on this computer, or null. */
export function findBrowser() {
  return CANDIDATES.find((p) => p && existsSync(p)) ?? null;
}

/** Start a hidden browser and return a handle that opens pages. */
export async function launchBrowser() {
  const exe = findBrowser();
  if (!exe) throw new Error('No Chrome or Edge found; set CHROME_PATH to its program file');
  const profile = mkdtempSync(join(tmpdir(), 'dog-says-chrome-'));
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--disable-lcd-text', '--mute-audio',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    'about:blank',
  ];
  const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let err = '';
    child.stderr.on('data', (d) => {
      err += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(err);
      if (m) resolve(m[1]);
    });
    child.on('exit', () => reject(new Error('the browser stopped before it was ready:\n' + err)));
    setTimeout(() => reject(new Error('the browser did not start in 30s')), 30_000).unref();
  });
  const ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', () => reject(new Error('could not connect to the browser')));
  });
  let nextId = 0;
  const waiting = new Map();
  const listeners = new Set();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    const w = waiting.get(m.id);
    if (w) {
      waiting.delete(m.id);
      if (m.error) w.reject(new Error(m.error.message));
      else w.resolve(m.result);
    } else for (const l of listeners) l(m);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });

  return {
    /**
     * Open a page.
     * @param {{ width?: number, height?: number, scale?: number, mobile?: boolean }} [o]
     */
    async newPage(o = {}) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Emulation.setDeviceMetricsOverride', { width: o.width ?? 1280, height: o.height ?? 720, deviceScaleFactor: o.scale ?? 1, mobile: !!o.mobile }, sessionId);
      await send('Page.enable', {}, sessionId);
      await send('Runtime.enable', {}, sessionId);
      await send('Network.enable', {}, sessionId);
      /** Every address the page or its workers asked for. @type {string[]} */
      const requests = [];
      /** @type {string[]} */
      const errors = [];
      const sessions = new Set([sessionId]);
      listeners.add((m) => {
        if (!sessions.has(m.sessionId)) return;
        if (m.method === 'Target.attachedToTarget') {
          // a worker: watch its downloads too, from its very first one
          const childId = m.params.sessionId;
          sessions.add(childId);
          send('Network.enable', {}, childId).catch(() => {});
          send('Runtime.runIfWaitingForDebugger', {}, childId).catch(() => {});
        }
        if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
        if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
      });
      await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId);
      const page = {
        requests,
        errors,
        /** @param {string} url */
        async goto(url) {
          const loaded = new Promise((resolve) => {
            const l = (m) => {
              if (m.method === 'Page.loadEventFired' && m.sessionId === sessionId) { listeners.delete(l); resolve(null); }
            };
            listeners.add(l);
          });
          await send('Page.navigate', { url }, sessionId);
          await loaded;
        },
        /** Run JavaScript in the page and return its value (promises are awaited). @param {string} expression */
        async eval(expression) {
          const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          return r.result.value;
        },
        /** Wait until an expression is truthy. @param {string} expression @param {number} [timeoutMs] */
        async waitFor(expression, timeoutMs = 15_000) {
          const end = Date.now() + timeoutMs;
          for (;;) {
            const v = await page.eval(expression).catch(() => null); // the page may be between two documents
            if (v) return v;
            if (Date.now() > end) throw new Error(`timed out waiting for: ${expression}`);
            await new Promise((r) => setTimeout(r, 50));
          }
        },
        /** A PNG of what the page shows now, as a Buffer. */
        async screenshot() {
          // let fade-ins finish (a spinner never does, so wait at most a second and a half)
          await page.eval('Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))), new Promise((r) => setTimeout(r, 1500))]).then(() => true)');
          await page.eval('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
          const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
          return Buffer.from(data, 'base64');
        },
        async close() {
          await send('Target.closeTarget', { targetId }).catch(() => {});
        },
      };
      return page;
    },
    async close() {
      try { ws.close(); } catch { /* already closed */ }
      child.kill();
      await new Promise((r) => setTimeout(r, 400)); // let the browser let go of its profile folder
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

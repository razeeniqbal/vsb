// Takes the picture on each Learn card from the lesson itself, so a card always
// shows what is inside. Run it after changing how a lesson looks:
//   1. start the dev server
//   2. node scripts/build-learn-covers.mjs http://localhost:5173 [lesson ...]
// Needs Chromium (set CHROMIUM if it has another name) and a working GPU.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [base = 'http://localhost:5173', ...only] = process.argv.slice(2);
const OUT = new URL('../public/assets/vsb/learn/covers/', import.meta.url).pathname;
const [W, H] = [640, 400];

// step and second to freeze (as written in the lesson data, before any slow
// motion), then the camera: where it stands (az 0 = behind our
// end line, el = height), how far, and the point it looks at [x, height, z].
const COVERS = {
  rotation: { step: 2, t: 2.6, az: 0.45, el: 0.8, far: 19, at: [0, 0, 4.6] },
  rally: { step: 3, t: 5.95 },
  first: { step: 1, t: 2.25 },
  warmup: { step: 1, t: 3 },
  points: { step: 0, t: 5 },
  fewer: { step: 2, t: 5.33, far: 9.5, at: [-1.3, 1.6, 2.2] },
  positions: { step: 0, t: 4, az: 0.45, el: 0.5, far: 17, at: [0, 0.5, 4.4] },
  styles: { step: 6, t: 3.6, far: 12 },
  order: { step: 0, t: 3, az: 0.3, el: 0.9, far: 17, at: [0, 0, 4.6] },
  receive: { step: 0, t: 4, az: 2.7, el: 0.45, far: 14, at: [0, 0.5, 5.4] },
  defence: { step: 2, t: 3.27 },
  turn: { step: 2, t: 6.6, az: 0.4 },
  talk: { step: 4, t: 3.6, far: 8 },
  playSetter: { step: 2, t: 3.6, az: 2.4 },
  playOutside: { step: 2, t: 4.9 },
  playMiddle: { step: 0, t: 4 },
  playOpposite: { step: 0, t: 4.8 },
  skills: { step: 2, t: 2.4 },
  practice: { step: 1, t: 3.8, far: 9 },
  saves: { step: 3, t: 3.42, far: 7 },
  serving: { step: 0, t: 2.2 },
  setting: { step: 1, t: 3.6 },
  attacks: { step: 3, t: 4.6 },
  blocking: { step: 1, t: 2.97, az: 0.9 },
  mistakes: { step: 2, t: 2.9 },
  rules: { step: 4, t: 3 },
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'vsb-covers-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(process.env.CHROMIUM ?? 'chromium', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--use-angle=gl-egl', '--ozone-platform=headless', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
const stop = (code) => { chrome.once('exit', () => { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); process.exit(code); }); chrome.kill(); };
setTimeout(() => { console.error('Took too long. Is the dev server running?'); stop(1); }, 110_000).unref();

let page;
for (let i = 0; i < 60 && !page; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page'); } catch { /* still starting */ }
  if (!page) await wait(200);
}
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let n = 0; const waiting = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result ?? m); waiting.delete(m.id); };
const send = (method, params = {}) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };

// Runs inside the page: draws one frame at twice the size, then shrinks it.
const shoot = (cover, w, h) => {
  const c = window.__court; c.stopped = true;
  c.lesson.steps[cover.step].tags = undefined; // no words: one picture serves both languages
  c.setNamed(false); c.renderer.setPixelRatio(1); c.renderer.setSize(w * 2, h * 2, false);
  c.camera.aspect = w / h; c.camera.updateProjectionMatrix();
  const before = c.lesson.steps.slice(0, cover.step).reduce((a, s) => a + s.duration, 0);
  c.aim = function () {
    const b = this.ball.position; const p = this.lit === null ? null : this.home[this.lit].root.position;
    const near = p && Math.hypot(b.x - p.x, b.z - p.z) < 4;
    const [x, y, z] = cover.at ?? (p ? [near ? (b.x + p.x) / 2 : p.x, near ? (b.y + 0.9) / 2 : 1.1, near ? (b.z + p.z) / 2 : p.z] : [0, 0.6, 4]);
    const { az = 0.75, el = 0.22, far = 8.5 } = cover;
    this.camera.position.set(x + Math.sin(az) * Math.cos(el) * far, y + Math.sin(el) * far, z + Math.cos(az) * Math.cos(el) * far);
    this.camera.lookAt(x, y, z);
  };
  const { warp, duration } = c.lesson.steps[cover.step];
  let t = warp ? 0 : cover.t; while (warp && t < duration && warp(t) < cover.t) t += 0.01;
  for (const back of [0.05, 0]) { c.seek(before + t - back); c.draw(); }
  const small = document.createElement('canvas'); small.width = w; small.height = h;
  const g = small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c.canvas, 0, 0, w, h);
  return small.toDataURL('image/webp', 0.82).split(',')[1];
};

mkdirSync(OUT, { recursive: true });
await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
let bad = 0;
for (const [id, cover] of Object.entries(COVERS)) {
  if (only.length && !only.includes(id)) continue;
  await send('Page.navigate', { url: `${base}/learn/${id}` });
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) { await wait(100); ready = await run(`location.pathname === '/learn/${id}' && window.__court?.lesson.id === '${id}' && window.__court.home.length === 6 && window.__court.away.length === 6`).catch(() => false); }
  if (!ready) { console.error(`${id}: the lesson did not load`); bad++; continue; }
  await run('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 150)))');
  const file = Buffer.from(await run(`(${shoot})(${JSON.stringify(cover)}, ${W}, ${H})`), 'base64');
  writeFileSync(join(OUT, `${id}.webp`), file); console.log(id, `${Math.round(file.length / 1024)} KB`);
}
stop(bad ? 1 : 0);

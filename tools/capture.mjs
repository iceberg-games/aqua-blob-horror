// Renders preview.html frames in headless Chromium and encodes an mp4.
// node tools/capture.mjs "<query>" out.mp4 seconds [fps] [w] [h]
import { chromium } from 'playwright';
import fs from 'fs'; import { execSync } from 'child_process';
const [query, out, secs = '6', fps = '30', w = '1280', h = '720'] = process.argv.slice(2);
const base = process.env.BASE || 'http://localhost:4174/';  // static build (npm run build:preview + vite preview) so edits don't reload it
const dir = '/tmp/cap_' + out.replace(/[^a-z0-9]/gi, '_'); fs.mkdirSync(dir, { recursive: true }); // resumable: finished frames are kept
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.on('console', m => { if (m.type() === 'error') console.log('[page]', m.text()); });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(base + 'preview.html?' + query + `&w=${w}&h=${h}`);
await page.waitForFunction(() => window.READY, null, { timeout: 300000 });
const n = Math.round(+secs * +fps);
for (let i = 0; i < n; i++) {
  const f = `${dir}/f_${String(i).padStart(4, '0')}.png`;
  await page.evaluate(t => window.renderFrame(t), i / +fps);
  if (fs.existsSync(f) && i < n - 1) continue;
  await page.screenshot({ path: `${dir}/f_${String(i).padStart(4, '0')}.png` });
  if (i % 30 === 0) console.log('frame', i, '/', n);
}
await browser.close();
if (out.endsWith('.png')) fs.copyFileSync(`${dir}/f_${String(n - 1).padStart(4, "0")}.png`, out);
else execSync(`ffmpeg -y -loglevel error -framerate ${fps} -i ${dir}/f_%04d.png -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart ${out}`);
fs.rmSync(dir, { recursive: true });
console.log('wrote', out);

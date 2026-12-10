// Multiplayer smoke test: N real browser clients join the public server through the menu, get roles,
// move around, and use abilities. node tools/mp-test.mjs [clients] [url]
import { chromium } from 'playwright';
const N = +(process.argv[2] || 2), URL = process.argv[3] || 'http://localhost:5173/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pages = [];
for (let i = 0; i < N; i++) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', e => { console.log(`[p${i} error]`, e.message); });
  page.on('console', m => { if (m.type() === 'error') console.log(`[p${i} console]`, m.text()); });
  await page.goto(URL);
  pages.push(page);
}
for (const [i, page] of pages.entries()) {
  await page.waitForSelector('#menu.show', { timeout: 120000 });
  await page.fill('#name', 'Tester' + (i + 1));
  await page.click('#btnPlay');
}
const state = () => Promise.all(pages.map(p => p.evaluate(() => ({ phase: window.__game.phase, role: window.__game.role, me: window.__game.me && { h: window.__game.me.h, role: window.__game.me.role, char: window.__game.me.char }, pos: window.__game.lp && window.__game.lp.pos.toArray().map(v => +v.toFixed(1)), roster: [...window.__game.roster.values()].map(r => r.name + ':' + r.role) }))));
for (let t = 0; t < 40; t++) {
  const s = await state();
  if (t % 3 === 0) console.log(JSON.stringify(s));
  if (s.every(x => x.phase === 'round' && x.me && x.me.role !== 'lobby')) break;
  await new Promise(r => setTimeout(r, 1000));
}
const s = await state();
const roles = s.map(x => x.me && x.me.role);
console.log('ROLES', roles);
// everyone walks forward for 2 s and uses ability 1
for (const p of pages) await p.evaluate(() => { const g = window.__game; g.input.keys.add('KeyW'); });
await new Promise(r => setTimeout(r, 2000));
for (const p of pages) await p.evaluate(() => { const g = window.__game; g.input.keys.delete('KeyW'); g.useAbility(g.role === 'killer' ? 'lunge' : (g.me.char === 'blueblob' ? 'bubble' : 'slide')); });
await new Promise(r => setTimeout(r, 1500));
const s2 = await state();
console.log('AFTER MOVE', JSON.stringify(s2.map(x => x.pos)));
const moved = s.map((x, i) => Math.hypot(x.pos[0] - s2[i].pos[0], x.pos[2] - s2[i].pos[2]));
console.log('MOVED', moved.map(v => v.toFixed(1)));
await pages[0].screenshot({ path: 'stills/mp_client1.png' });
if (pages[1]) await pages[1].screenshot({ path: 'stills/mp_client2.png' });
const ok = roles.filter(r => r === 'killer').length === 1 && roles.filter(r => r === 'survivor').length === N - 1 && moved.every(v => v > 3);
console.log(ok ? 'MP TEST PASS' : 'MP TEST FAIL');
await browser.close();

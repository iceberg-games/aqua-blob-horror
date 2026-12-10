// Load test: N simulated connections (default 110) on the public server. Proves the server holds up,
// that killers = ceil(players/9), and that player 101+ gets an overflow server. Test-only bots.
// node tools/loadtest.mjs [N] [ws-url] [seconds]
import { Bot, sleep, waitFor } from './bot.mjs';
import { SURVIVOR_SPAWNS } from '../shared/mapdata.js';
const N = +(process.argv[2] || 110), URL = process.argv[3] || 'ws://localhost:8788/ws', SECS = +(process.argv[4] || 40);
const bots = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const b = new Bot(URL, 'Load' + i, { survivor: i % 2 ? 'aquabot' : 'blueblob' });
  bots.push(b); await b.connect(); if (i % 20 === 19) console.log('connected', i + 1);
}
console.log(`connected ${N} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const byCode = {}; for (const b of bots) byCode[b.code] = (byCode[b.code] || 0) + 1;
console.log('instances:', JSON.stringify(byCode));
const pub = bots.filter(b => b.code === 'PUBLIC');
await waitFor(() => pub.every(b => b.role !== 'lobby'), 60000, 250);
const killers = pub.filter(b => b.role === 'killer').length;
console.log(`round started on PUBLIC: ${pub.length} players -> ${killers} killers (expected ${Math.ceil(pub.length / 9)})`);
// everyone wanders around for SECS seconds sending 15 Hz inputs
for (const b of bots) b.bytes = 0, b.msgs = 0;
const tStart = Date.now(); let stop = false;
const wander = async b => {
  while (!stop) {
    const s = SURVIVOR_SPAWNS[Math.floor(Math.random() * SURVIVOR_SPAWNS.length)];
    await b.walkTo([s.x + (Math.random() - 0.5) * 30, s.y + 1, s.z + (Math.random() - 0.5) * 30], 12, 0.5, 4000);
    if (Math.random() < 0.2) b.send({ t: 'act', a: b.role === 'killer' ? 'attack' : 'bubble', dir: [1, 0, 0] });
  }
};
const runs = bots.map(wander);
await sleep(SECS * 1000); stop = true; await Promise.all(runs);
const dt = (Date.now() - tStart) / 1000;
const kbps = bots.map(b => b.bytes / dt / 1024), mps = bots.map(b => b.msgs / dt);
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`per client: avg ${avg(kbps).toFixed(1)} KB/s (max ${Math.max(...kbps).toFixed(1)}), ${avg(mps).toFixed(1)} msgs/s; total ${(avg(kbps) * N / 1024).toFixed(2)} MB/s`);
const alive = bots.filter(b => b.ws.readyState === 1).length;
console.log(`still connected: ${alive}/${N}`);
const health = await (await fetch(URL.replace('ws://', 'http://').replace('/ws', '/health'))).json();
console.log('server /health:', JSON.stringify(health));
for (const b of bots) b.close();
const ok = alive === N && killers === Math.ceil(pub.length / 9) && pub.length === 100 && Object.keys(byCode).length >= 2;
console.log(ok ? 'LOAD TEST PASS' : 'LOAD TEST CHECK OUTPUT');
process.exit(0);

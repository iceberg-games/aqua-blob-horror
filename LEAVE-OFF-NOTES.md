# Aqua Blob Horror: leave-off notes
Started 4:19 PM MST Dec 9 2026 (executor). Kid-safe: no blood/gore, no chat, filtered names.
NOT deployed anywhere. Do not deploy or create accounts without Colin's parent saying yes.

## Design (updated 4:21 PM, Forsaken-style; replaces the PeerJS/DBD-lobby plan)
- PLAY joins the ONE public server (max 100). If it's full, you go to an overflow instance automatically.
  Private servers: create one to get a code, others join by code.
- No role choice. Each round, killers are picked by MALICE: highest malice become killers, then their malice resets.
  Everyone else gains malice each round. Killer count = ceil(players/9), so 2 players = 1+1, 10 = 2+8 (config).
  Minimum 2 players to start.
- Intermission lobby area with a countdown, then teleport into the map. Round ends, then back to the lobby.
- KILLER SELECT / SURVIVOR SELECT set which character you play WHEN chosen
  (killers: Red Blob; survivors: Blue Blob, AquaBot).
- DBD hooks: healthy -> injured -> downed -> carried -> hooked (stage 1 -> 2 -> sacrificed = bubbled away).
  Survivors fix 5 filter pumps, then open the exit gate and escape.
- Netcode: authoritative Node.js `ws` server (server/), multiple instances, interest-managed snapshots at 12 Hz.
  Client predicts its own movement and interpolates everyone else. Server validates hits and abilities.
- Display names: letters and numbers only, max 12 characters, bad-word filter, or a random word-list name.

## Layout
- assets-src/: COPIES of the source .blend files (originals in /workspace/models/* are untouched).
- tools/: Blender export scripts. public/assets/: GLBs. src/: client (Vite + Three.js). server/: game server.
- shared/: config and rules shared by the client and server.

## Status
- [x] npm deps (three, three-mesh-bvh, ws, vite, playwright)
- [x] GLB export (4:22 PM): tools/export_map.py -> public/assets/map.glb (merged by material, fish separate) + map_collision.glb (69k tris);
      tools/export_chars.py -> blue_blob.glb, red_blob.glb (Idle/Hop), aquabot.glb (Idle/Run/Block)
- [x] 16 hook spots picked + validated: tools/hookspots.mjs -> shared/hookspots.json -> shared/mapdata.js (HOOK_SPOTS)
- [x] shared/config.js (all tuning numbers + GAME_TITLE), shared/names.js (name filter), shared/mapdata.js
- [x] server (4:35 PM): server/index.js (http+ws, PUBLIC + overflow + private codes, /health), server/game.js (Instance: phases
      waiting/intermission/round/results, malice, roles, hits, lunge, bubble, slide, block, carry/hook/wiggle, pumps, gates, escape,
      interest-managed snapshots), server/collision.js (BVH line of sight). Runs: node server/index.js (port 8787).
- [x] client (5:15 PM): index.html + src/style.css (Frutiger Aero menu/HUD), src/main.js (menu, join, loop, HUD, events),
      src/net.js (ws + interpolation), src/player.js (capsule-vs-BVH movement, 3rd/1st person camera), src/input.js (desktop + touch),
      src/world.js (map, materials, fish, caustics, hooks, pumps, gates, lobby island), src/characters.js, src/effects.js, src/audio.js
- [x] 2-browser test (tools/mp-test.mjs): both join PUBLIC, intermission -> round, roles 1 killer + 1 survivor, HUD OK
      (stills/mp_client1.png, mp_client2.png). Headless SwiftShader runs at a few fps so movement is slow there.
- [x] hook spots re-validated against collision + visual mesh incl. 11.5 overhead clearance; contact sheet stills/hooks_all.png
- [x] rules test (5:40 PM): FAST_RULES=1 node server/index.js; node tools/rules-test.mjs -> private code join, roles, hit/injured/downed,
      pickup, hook, unhook, AquaBot block + slide stun, 30-stud bubble hit, 5 pumps, gates, escape, sacrifice: all PASS
- [x] load test: PORT=8788 FAST=1 node server/index.js; node tools/loadtest.mjs 110 ws://localhost:8788/ws 40
      -> 100 on PUBLIC + 10 auto-overflow, 12 killers (=ceil(100/9)), 110/110 stayed connected, avg tick 0.1 ms,
      ~35 KB/s per client (JSON snapshots; could switch to binary later)
- [x] hook-preview.mp4 done (6 s turntable, HookSpot_10 Tank Gallery, blue goo bursts at 0.5 s and 3.6 s)
- [x] demo.mp4 (6:10 PM, 37.5 s, 960x540, captions): recorded from 3 REAL game clients in lockstep (server MANUAL_CLOCK=1 +
      client ?capture=1; see header of tools/demo.mjs for the exact server command). Menu, selects, lobby, round start, bubble hit,
      blind view, AquaBot block, lunge+hits+goo, down, carry, hook, unhook, slide stun. Sheet: stills/demo_sheet.png
- [x] dist-local/ built (npx vite build). node server/index.js serves it + ws on :8787.
- Note: name filter blocks words containing 'kill' etc. (e.g. 'DemoKiller' rejected) - intentional but can false-positive.
- [~] hook-preview.mp4 rendering (tools/capture.mjs, uses static build dist-preview served by `npx vite preview --outDir dist-preview --port 4174`)
- [ ] polish, load test (100 bots), 2-client test, demo.mp4, dist-local build

## Hook rule (Colin, 4:22 PM)
- Hooks are glossy white + aqua glass, Frutiger Aero aquarium style: a curved white post with a glass bubble ring at the top and a soft cyan glow. No blood.
- They go ONLY at preset spots: HookSpot_01..N (12-16), spread across both floors, near walls or in alcoves, on flat floor, with clear space around them.
  Stored in shared/mapdata.js. tools/hookspots.mjs picks and validates them against the collision mesh (clearance check).
- Check every spot in a still or the demo (tools/stills).

## Blue Blob rule (Colin, 4:30 PM)
- Own move animation, aim pose (raises the bubble gun), shoot recoil, all procedural in Three.js (src/characters.js), since buddies.blend only has Idle/Hop.
- Glossy toy bubble gun model (Frutiger Aero) built in code (src/characters.js makeBubbleGun).
- Bubble has NO max range: steady speed (CONFIG.BUBBLE_SPEED 38 studs/s, dodgeable), flies until it hits map geometry, then pops.
  The server sweeps each tick's path segment against the collision BVH (walls) and the killers (segment-to-point distance).
  On hit: killer blind + slow 2 s. Cooldown 10 s.

## Hook preview + blue goo (Colin, 4:31-4:32 PM)
- Hook model: src/world.js buildHooks() (white curved post, glass halo ring, glass bubble cage when occupied, cyan glow).
- Blue jelly goo splat on hooking (kid-safe, cartoony, NO red): src/effects.js gooSplat() = glossy blue droplets burst + shiny
  blue splat decal on the floor and post that fades after ~5 s.
- Turntable clip: node tools/capture.mjs "mode=hook&hook=HookSpot_01" hook-preview.mp4 6  (needs vite dev server on :5173)
  -> /workspace/aquahorror/hook-preview.mp4
- 4:33 PM: blue goo is GENERAL hit feedback: basic hit, lunge impact, going down, hooked (server events hit/hooked).
  Plus a squish sound (src/audio.js) and a small camera shake for the hitter. Capped: 24 decals, 160 droplets, all fade.

## How to run (local)
- Terminal 1: `node server/index.js` (game server, port 8787; FAST=1 for short intermissions while testing)
- Terminal 2: `npx vite --host 0.0.0.0` -> http://localhost:5173 (dev; /ws is proxied to 8787)
- Or one process: `npx vite build` (-> dist-local/) then `node server/index.js` serves the game + ws at http://localhost:8787

# ROUND 2 (started 6:21 PM): map update + Alien + Chomp + Jelly Queen + Shelly
Plan / status (update after every step):
- [ ] 1 map update: re-copy /workspace/models/aquamansion/aquamansion.blend + layout (17:24 version, bedroom furniture moved),
      re-export map.glb + map_collision.glb, re-run tools/hookspots.mjs, check bedroom hooks (stills)
- [ ] 2 Alien killer: copy alien.blend -> assets-src/alien, export public/assets/alien.glb (Idle/Walk/Run/Lunge),
      copy chase music (ogg+mp3) -> public/assets/music/; abilities Tractor Beam (Q) + Warp (F)
- [ ] 3 Chomp the Shark (Fin Dive Q, Sonar F) + Jelly Queen (Sting Traps Q, Zap Pulse F): procedural Three.js models (src/models.js)
- [ ] 4 Shelly the turtle survivor: Heal Bubble (Q, aim like Blue Blob) + Shell Up (F)
- [ ] 5 select screens with rendered icons (public/assets/icons/), touch buttons, config numbers
- [ ] 6 rules tests for every new ability; demo2.mp4 (+ character-select clip)
No desktop/browser windows are available to me (headless box), so progress is shown via stills/ and videos.
- [ ] 7 (Colin 6:22 PM) Forsaken-style ability bar: every ability + Run + Use + Hit gets a hand-drawn glossy SVG icon
      (src/icons.js), shown with key label + cooldown sweep + number; same icons in Killer/Survivor Select and on
      mobile buttons; NO emojis anywhere in the UI (replace 🎲, 🌐, 🔒, ⏱, 🫧, 🚪, ⚡, 🎉, 📱 etc.). Show the bar in demo2.mp4.
- [x] 1 MAP-UPDATE applied (map.glb + map_collision.glb re-exported 18:22). Hooks re-run: old Bed1 (103,-33) hook now
      touched the moved bed, old Bed4 hook too -> now HookSpot_14 Bed1 (91,-32), HookSpot_15 Bed3 (92,18); 16 hooks total.
      Checked in stills/bedroom_hooks.png - all clear.
- [x] Alien exported -> public/assets/alien.glb (+alien_emission.png), music copied to public/assets/music/.
- [x] config.js: new ability numbers + KILLERS/SURVIVORS now carry an abilities[] list.
- 6:25 PM Colin: 3 killers total (Red Blob, Alien, + ONE of Chomp/Jelly Queen - he's choosing) and 3 survivors
  (Blue Blob, AquaBot, Shelly). Chomp + Jelly PAUSED; their config is parked in PENDING_KILLERS in shared/config.js.
- 6:25 PM Colin: NO custom icon art (he'll draw them). One shared placeholder glossy bubble PNG; each slot loads its
  own file public/assets/icons/<key>.png (copies of the placeholder) so he can drop drawings in. No emojis anywhere.
- 6:25 PM correction: back to 4 killers (Red Blob, Alien, Chomp, Jelly Queen) + 3 survivors. Both built. PENDING_KILLERS removed.
- 6:26 PM FINAL from Colin: 3 killers (Red Blob, Alien, + ONE of Chomp/Jelly - WAIT for his pick, don't build either)
  and 4 survivors (Blue Blob, AquaBot, Shelly, NEW Puff the Pufferfish: Puff Up + Bounce). Chomp/Jelly parked in
  PENDING_KILLERS in shared/config.js.
- [x] server/game.js: Alien (beam, warp), Shelly (shell, healb), Puff (puffup, bounce) implemented (backup /tmp/game.js.bak).
- [ ] NEXT: client (main.js abilities/bar/icons/effects), models for Shelly + Puff, Alien model hookup, tests.
- [x] Client: Forsaken ability bar (src/main.js abilityList/slotHtml + style.css), icons via src/icons.js, select screens list
      each ability with icon/key/desc/cooldown, mobile buttons get the icons, all emojis removed (🎲 now icons/random.png).
- [x] Shelly + Puff built procedurally in src/procchars.js (glossy, named parts animated in characters.js). Alien GLB hooked up
      with emission map; chase music layers in audio.js chaseMusic(). stills/lineup.png, stills/lineup2.png.
- [ ] NEXT: tools/abilities-test.mjs (bots), then demo2.mp4.
- 6:33 PM Colin picked CHOMP THE SHARK. Final roster: killers Red Blob, Alien, Chomp; survivors Blue Blob, AquaBot, Shelly, Puff.
  Jelly Queen dropped (config + icons removed).
- [x] Chomp built: buildShark() in src/procchars.js (upright cartoon shark on a hover ring + dive fin), server dive/sonar,
      client low camera + blue tint while diving, sonar = ghost outlines drawn through walls (me.rv). stills/shark.png
- [ ] NEXT: tools/abilities-test.mjs, then demo2.mp4.
- [x] tools/abilities-test.mjs: 43/43 PASS (2 runs). Run: FAST_RULES=1 PORT=8796 node server/index.js; node tools/abilities-test.mjs
- 6:45 PM Colin: restyle Chomp/Shelly/Puff to match the Blobs (glassy semi-transparent jelly, inner glow, rim light,
  rounded, simple eyes, nubs not spikes). Alien stays. Then stills/lineup_aero.png with all 7, then tests + demo2.

## 6:46 PM RELEASE FREEZE (Colin low on usage)
- Restyle of Chomp/Shelly/Puff and demo2.mp4: STOPPED, not started. Full in-progress copy (incl. Chomp working + tests) saved
  at /workspace/aquahorror-wip-chars (snapshot taken 6:47 PM, before Chomp was hidden). Resume from there.
- Release roster: killers Red Blob, Alien; survivors Blue Blob, AquaBot, Shelly, Puff (all abilities passed
  tools/abilities-test.mjs 43/43). Chomp hidden: moved to HIDDEN_KILLERS in shared/config.js (server code stays, unreachable).
- Smoke test tools/smoke2.mjs: PASSED (test-logs/smoke2.log). dist-local rebuilt.
- Deploy-ready: npm start = node server/index.js (client + /ws on $PORT), render.yaml, DEPLOY.md. NOT deployed.
- Placeholder icons: public/assets/icons/<key>.png, 256x256 PNG with transparent background, all copies of _placeholder.png
  (missing files fall back to it). Files: attack, lunge, beam, warp, bubble, slide, block, healb, shell, puffup, bounce,
  run, use, jump, random (name dice), dive, sonar (Chomp, hidden for now).
- 7:03 PM Colin: Puff left OUT of release (HIDDEN_SURVIVORS in shared/config.js). Release: Red Blob, Alien / Blue Blob, AquaBot, Shelly.
  Smoke test re-run PASSED. Pushed to GitHub iceberg-games/aqua-blob-horror (public). Render not touched.

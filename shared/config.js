// ====== Aqua Blob Horror: shared config (used by client AND server) ======
// Change the game title here:
export const GAME_TITLE = 'Aqua Blob Horror';

export const CONFIG = {
  // servers
  MAX_PLAYERS: 100,            // per server instance (public, overflow and private)
  MIN_PLAYERS: 2,              // needed to start a round
  SURVIVORS_PER_KILLER: 8,     // killers = ceil(players / (SURVIVORS_PER_KILLER + 1))
  TICK_HZ: 30,                 // server simulation rate
  SNAPSHOT_HZ: 12,             // state snapshots sent to clients
  INPUT_HZ: 15,                // client position updates
  INTEREST_RADIUS: 140,        // players farther than this aren't sent in snapshots
  ROSTER_HZ: 1,                // full player list (names, hook states) for the HUD

  // round flow (seconds)
  INTERMISSION: 20,
  ROUND_TIME: 300,
  RESULTS_TIME: 8,

  // malice
  MALICE_PER_ROUND: 1,         // every player gets this each round they play
  MALICE_SURVIVE_BONUS: 1,     // extra for surviving (escaping or alive at the end)

  // movement (studs / second)
  SURVIVOR_WALK: 13,
  SURVIVOR_SPRINT: 21,
  KILLER_SPEED: 22,
  CRAWL_SPEED: 3,
  CARRY_SPEED: 18,
  STAMINA_MAX: 100,
  STAMINA_DRAIN: 22,
  STAMINA_REGEN: 14,
  HIT_SPEED_BOOST: 1.4, HIT_BOOST_TIME: 2,   // survivor rush after being hit
  JUMP_VELOCITY: 16,
  GRAVITY: 60,

  // killer
  ATTACK_RANGE: 5.5, ATTACK_COOLDOWN: 1.0, ATTACK_ANGLE_DOT: 0.35,
  HIT_RECOVERY_SLOW: 0.6, HIT_RECOVERY_TIME: 1.6,   // killer slowed after a hit
  LUNGE_SPEED: 46, LUNGE_TIME: 0.55, LUNGE_COOLDOWN: 8, LUNGE_HIT_RADIUS: 3.6,

  // Blue Blob bubble gun
  BUBBLE_SPEED: 38, BUBBLE_MAX_LIFE: 20, BUBBLE_RADIUS: 2.4,   // no max range: flies until it hits a wall (MAX_LIFE is only a safety net)
  BUBBLE_COOLDOWN: 10,
  BUBBLE_BLIND_TIME: 2, BUBBLE_SLOW: 0.55,

  // AquaBot
  SLIDE_SPEED: 34, SLIDE_TIME: 0.7, SLIDE_COOLDOWN: 12, SLIDE_HIT_RADIUS: 3.6,
  SLIDE_STUN_TIME: 2, SLIDE_MISS_SLOW: 0.5, SLIDE_MISS_SLOW_TIME: 1.5,
  BLOCK_TIME: 0.9, BLOCK_COOLDOWN: 10,
  BLOCK_STUN_TIME: 1.2,
  BLOCK_SPEED_MULT: 2.5,       // Colin: "gains 150 speed" -> +150% = 2.5x
  BLOCK_SPEED_TIME: 3,

  // hooks / rescue
  // Alien
  BEAM_RANGE: 45, BEAM_WIDTH: 2.4, BEAM_COOLDOWN: 12, BEAM_PULL: 7, BEAM_SLOW: 0.6, BEAM_SLOW_TIME: 1.5,
  WARP_MARK_TIME: 20, WARP_COOLDOWN: 30, WARP_EXPIRED_COOLDOWN: 10,
  // Chomp the Shark
  DIVE_TIME: 4, DIVE_SPEED_MULT: 1.45, DIVE_COOLDOWN: 16,
  SONAR_RADIUS: 70, SONAR_TIME: 3, SONAR_COOLDOWN: 20,
  // Shelly the turtle
  SHELL_TIME: 2.5, SHELL_COOLDOWN: 14, SHELL_BOUNCE_SLOW_TIME: 1.2,
  HEALB_SPEED: 30, HEALB_RADIUS: 2.8, HEALB_MAX_LIFE: 3, HEALB_COOLDOWN: 15,
  HEALB_FRIEND_TIME: 3.5,      // a hit friend heals one state in about 3.5 s (normal help is 6 s)
  HEALB_SELF_TIME: 10,         // Shelly heals herself one state in 10 s (only when no hurt friend is aimed at)

  // Puff the pufferfish
  PUFF_TIME: 1.5, PUFF_COOLDOWN: 22, PUFF_RADIUS: 5, PUFF_KNOCK: 9, PUFF_STUN: 1.0, PUFF_SELF_SLOW: 0.45,
  BOUNCE_VEL: 26, BOUNCE_COOLDOWN: 9,   // normal jump is JUMP_VEL; 26 clears ~2x the height

  HOOK_STAGE_TIME: 30,         // each hook stage lasts this long
  UNHOOK_TIME: 1.5,
  HEAL_TIME: 6,
  PICKUP_RANGE: 5, HOOK_RANGE: 6, INTERACT_RANGE: 5.5,
  WIGGLE_NEEDED: 100, WIGGLE_PER_PRESS: 4.5, WIGGLE_DECAY: 2,
  WIGGLE_FREE_STUN: 2,
  CARRY_MAX_TIME: 20,          // auto-drop if not hooked in time

  // objectives
  PUMPS_NEEDED: 5,
  PUMP_TIME: 22,               // seconds for 1 survivor; more survivors repair faster
  PUMP_MAX_HELPERS: 4,
  GATE_OPEN_TIME: 8,
  ESCAPE_RADIUS: 5,

  TERROR_RADIUS: 45,

  // names
  NAME_MAX: 12,
};

export function killerCount(nPlayers) {
  if (nPlayers < CONFIG.MIN_PLAYERS) return 0;
  return Math.max(1, Math.ceil(nPlayers / (CONFIG.SURVIVORS_PER_KILLER + 1)));
}

// Characters. Add more killers/survivors here (and a model in src/characters.js + icons in src/icons.js).
// abilities[0] = Q / right-click / first button, abilities[1] = F / second button. Killers also have Hit (click).
export const KILLERS = [
  { id: 'redblob', name: 'Red Blob', desc: 'A glossy red jelly with a fang grin. He hovers and bowls into survivors.',
    abilities: [{ key: 'lunge', name: 'Lunge', cd: CONFIG.LUNGE_COOLDOWN, desc: 'Curls into a ball and bowls forward. Hitting someone counts as a hit.' }] },
  { id: 'alien', name: 'Alien', desc: 'A grinning space alien with glowing green eyes. Chase music builds as he gets close!',
    abilities: [
      { key: 'beam', name: 'Tractor Beam', cd: CONFIG.BEAM_COOLDOWN, desc: 'Green beam: pulls a survivor 7 studs closer and slows them.' },
      { key: 'warp', name: 'Warp', cd: CONFIG.WARP_COOLDOWN, desc: 'Drop a glowing marker, press again within 20 s to teleport back to it.' }] },
];
export const SURVIVORS = [
  { id: 'blueblob', name: 'Blue Blob', desc: 'A see-through blue jelly with a toy bubble gun.',
    abilities: [{ key: 'bubble', name: 'Bubble Gun', cd: CONFIG.BUBBLE_COOLDOWN, desc: 'Hold to aim, let go to shoot. A bubble on the killer\'s face slows and blinds him.' }] },
  { id: 'aquabot', name: 'AquaBot', desc: 'A fish-tank robot with a shark tail.',
    abilities: [
      { key: 'slide', name: 'Slide', cd: CONFIG.SLIDE_COOLDOWN, desc: 'Slide into the killer to stun him. Miss and you slow down.' },
      { key: 'block', name: 'Block', cd: CONFIG.BLOCK_COOLDOWN, desc: 'Block a hit: the killer is stunned and you zoom away at 2.5x speed.' }] },
  { id: 'shelly', name: 'Shelly', desc: 'A glossy aqua sea turtle who looks after her friends.',
    abilities: [
      { key: 'healb', name: 'Heal Bubble', cd: CONFIG.HEALB_COOLDOWN, desc: 'Throw a healing bubble at a hurt friend. With nobody to aim at, she heals herself slowly.' },
      { key: 'shell', name: 'Shell Up', cd: CONFIG.SHELL_COOLDOWN, desc: 'Hide in your shell for 2.5 s. You can\'t move, but hits bounce off.' }] },
];
export const ALL_CHARS = [...KILLERS, ...SURVIVORS];

// Not in the release yet (Chomp: restyle pending; Puff: left out of the release per Colin 7:03 PM). Full working code + tests are in /workspace/aquahorror-wip-chars.
export const HIDDEN_KILLERS = [
  { id: 'shark', name: 'Chomp the Shark', desc: 'A cartoony glossy shark on a hover fin. Swims through floors.',
    abilities: [
      { key: 'dive', name: 'Fin Dive', cd: CONFIG.DIVE_COOLDOWN, desc: 'Dives into the floor for 4 s: just a fin, faster, can\'t hit.' },
      { key: 'sonar', name: 'Sonar', cd: CONFIG.SONAR_COOLDOWN, desc: 'A ping ring that shows survivors through walls for 3 s.' }] },
];
export const HIDDEN_SURVIVORS = [
  { id: 'puff', name: 'Puff', desc: 'A glossy yellow-and-aqua pufferfish. Don\'t poke him!',
    abilities: [
      { key: 'puffup', name: 'Puff Up', cd: CONFIG.PUFF_COOLDOWN, desc: 'Inflate for 1.5 s. A killer who touches you (or is very close) gets knocked back and stunned. You are slow while puffed.' },
      { key: 'bounce', name: 'Bounce', cd: CONFIG.BOUNCE_COOLDOWN, desc: 'A big high jump that hops over low furniture.' }] },
];

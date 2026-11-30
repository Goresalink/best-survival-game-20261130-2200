// Emberfall Vale — the game loop and the simulation.
// One job: own the game state, step it every frame (move, gather, build,
// fight, hunger, cold, day and night) and hand each frame to the renderer.

import { DAY, PLAYER, WOLF, YIELDS, RECIPES, FOOD, COOKING, SCORE } from './config.js';
import { makeRandom, seedFromQuery } from './random.js';
import { generateWorld } from './world.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createPlayer, createBuilding, createWolf, createParticles, createFloaters, updateWolf, wolvesForNight } from './entities.js';
import { renderGame, lightFor } from './render.js';
import { shotFromQuery, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const seed = seedFromQuery();
const rng = makeRandom(seed);
let world = generateWorld(seed, rng);
const audio = createAudio();

const game = {
  world,
  seed,
  player: createPlayer(world.width / 2, world.height / 2),
  wolves: [],
  buildings: [],
  particles: createParticles(),
  floaters: createFloaters(),
  inventory: { wood: 0, stone: 0, fiber: 0, berry: 0, mushroom: 0, rawMeat: 0, cookedMeat: 0, roastBerry: 0, pelt: 0 },
  camera: { x: world.width / 2, y: world.height / 2 },
  phase: 'title', // title | play | over
  paused: false,
  frozen: false, // screenshot shots hold the clock still
  time: 0,
  timeOfDay: DAY.dawn + 2,
  day: 1,
  wolvesLeft: 0,
  wolvesSpawnedTonight: 0,
  spawnTimer: 0,
  buildMode: null,
  gatherTarget: null,
  gatherProgress: 0,
  prompt: '',
  toasts: [],
  input: null,
  lastPhase: 'day',
  width: 0,
  height: 0,
};

game.input = createInput(canvas, (sx, sy) => ({
  x: game.camera.x - game.width / 2 + sx * (game.width / canvas.clientWidth),
  y: game.camera.y - game.height / 2 + sy * (game.height / canvas.clientHeight),
}));

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  game.width = canvas.clientWidth;
  game.height = canvas.clientHeight;
  canvas.width = Math.floor(game.width * dpr);
  canvas.height = Math.floor(game.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---- helpers ----

function toast(text) {
  game.toasts.push({ text, life: 3 });
  if (game.toasts.length > 4) game.toasts.shift();
}

function addItem(item, n = 1) {
  game.inventory[item] = (game.inventory[item] ?? 0) + n;
}

function hasCost(cost) {
  return Object.entries(cost).every(([k, v]) => (game.inventory[k] ?? 0) >= v);
}

function payCost(cost) {
  for (const [k, v] of Object.entries(cost)) game.inventory[k] -= v;
}

game.canAfford = (recipe) => hasCost(recipe.cost);

game.canBuildAt = (recipe, x, y) => {
  if (!world.walkable(x, y)) return false;
  for (const n of world.nodes) {
    if (Math.hypot(n.x - x, n.y - y) < n.radius + 30) return false;
  }
  for (const b of game.buildings) {
    if (Math.hypot(b.x - x, b.y - y) < 44) return false;
  }
  if (Math.hypot(game.player.x - x, game.player.y - y) < 40) return false;
  return true;
};

function nearestFire(x, y, range) {
  let best = null;
  let bestD = range;
  for (const b of game.buildings) {
    if (b.id !== 'campfire' || !b.lit) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function nearestBedroll(x, y, range) {
  let best = null;
  let bestD = range;
  for (const b of game.buildings) {
    if (b.id !== 'bedroll') continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

// ---- actions ----

function tryEat() {
  const p = game.player;
  // Eat the best food on hand: cooked meat first, then roast berry, berry, mushroom.
  const order = ['cookedMeat', 'roastBerry', 'berry', 'mushroom', 'rawMeat'];
  for (const item of order) {
    if ((game.inventory[item] ?? 0) > 0) {
      game.inventory[item]--;
      const f = FOOD[item];
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + f.hunger);
      p.health = Math.max(0, Math.min(PLAYER.maxHealth, p.health + f.health));
      audio.sfx.eat();
      game.floaters.add(p.x, p.y - 30, `+${f.hunger} 🍖`, '#ffd9a0');
      if (item === 'rawMeat') toast('Raw meat — risky. Cook it at a campfire (C).');
      return;
    }
  }
  toast('Nothing to eat — pick berries or hunt.');
  audio.sfx.denied();
}

function tryCook() {
  const p = game.player;
  const fire = nearestFire(p.x, p.y, 170);
  if (!fire) {
    toast('No campfire nearby — build one first (key 1).');
    audio.sfx.denied();
    return;
  }
  for (const [raw, cooked] of Object.entries(COOKING)) {
    if ((game.inventory[raw] ?? 0) > 0) {
      game.inventory[raw]--;
      addItem(cooked);
      p.cooked++;
      audio.sfx.cook();
      game.particles.spawn(fire.x, fire.y - 10, { count: 12, color: '#ffb020', speed: 60, life: 0.8, size: 3, up: 40 });
      game.floaters.add(fire.x, fire.y - 40, `Cooked ${FOOD[cooked].label}!`, '#ffd23f');
      return;
    }
  }
  toast('Nothing to cook — gather berries or hunt a wolf.');
  audio.sfx.denied();
}

function tryBuild(recipe) {
  const p = game.player;
  if (!hasCost(recipe.cost)) {
    toast(`Need ${Object.entries(recipe.cost).map(([k, v]) => `${v} ${k}`).join(' + ')} for ${recipe.name}.`);
    audio.sfx.denied();
    return;
  }
  game.buildMode = game.buildMode === recipe.id ? null : recipe.id;
}

function placeBuilding(recipe, x, y) {
  if (!hasCost(recipe.cost)) {
    audio.sfx.denied();
    toast(`Need ${Object.entries(recipe.cost).map(([k, v]) => `${v} ${k}`).join(' + ')} for ${recipe.name}.`);
    return;
  }
  if (!game.canBuildAt(recipe, x, y)) {
    audio.sfx.denied();
    toast('Can\u2019t build there — too close to something. Try open ground.');
    return;
  }
  payCost(recipe.cost);
  const b = createBuilding(recipe.id, x, y);
  game.buildings.push(b);
  game.player.buildingsBuilt++;
  audio.sfx.craft();
  game.particles.spawn(x, y, { count: 14, color: '#c8a06a', speed: 90, life: 0.5, size: 3 });
  if (recipe.id === 'campfire') {
    audio.startCrackle();
    toast('Campfire lit — its glow keeps the wolves back.');
  } else if (recipe.id === 'bedroll') {
    toast('Bedroll ready — sleep here at night (E).');
  } else {
    toast(`${recipe.name} built.`);
  }
  game.buildMode = null;
}

function trySleep() {
  const p = game.player;
  const bed = nearestBedroll(p.x, p.y, 90);
  if (!bed) return false;
  const light = lightFor(game.timeOfDay);
  if (light.label !== 'Night' && light.label !== 'Dusk') {
    toast('Too early to sleep — the night is when the bedroll earns its keep.');
    return true;
  }
  // Sleep until dawn: restore health, pay hunger, clear the night's wolves.
  audio.sfx.sleep();
  game.wolves = [];
  game.wolvesLeft = 0;
  game.day++;
  p.daysSurvived++;
  game.timeOfDay = DAY.dawn + 1;
  p.health = Math.min(PLAYER.maxHealth, p.health + 22);
  p.hunger = Math.max(5, p.hunger - 25);
  p.warmth = PLAYER.maxWarmth;
  toast(`You sleep through the night. Day ${game.day} dawns.`);
  return true;
}

function swingAt(targetX, targetY) {
  const p = game.player;
  if (p.swingTimer > 0) return;
  p.swingTimer = PLAYER.swingCooldown;
  p.swingAnim = 0.001;
  p.facing = Math.atan2(targetY - p.y, targetX - p.x);
  audio.sfx.swing();

  // Wolves in the arc take the hit.
  let hitAny = false;
  for (const w of [...game.wolves]) {
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d > PLAYER.swingRange + w.radius) continue;
    const ang = Math.atan2(w.y - p.y, w.x - p.x);
    let diff = Math.abs(ang - p.facing);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > PLAYER.swingArc) continue;
    hitAny = true;
    w.hp -= PLAYER.swingDamage;
    w.hurtTimer = 0.25;
    w.x += Math.cos(ang) * 14;
    w.y += Math.sin(ang) * 14;
    game.particles.spawn(w.x, w.y, { count: 8, color: '#c94f5e', speed: 110, life: 0.4, size: 3 });
    game.floaters.add(w.x, w.y - 22, `-${PLAYER.swingDamage}`, '#ff8a7a');
    audio.sfx.hit();
    if (w.hp <= 0) onWolfSlain(w);
  }
  if (!hitAny) {
    // A whiff can still gather: swinging at a nearby node works it.
    const node = world.nearestNode(p.x, p.y, PLAYER.gatherRange);
    if (node) workNode(node);
  }
}

function workNode(node) {
  const p = game.player;
  if (p.swingTimer > 0) return;
  p.swingTimer = PLAYER.swingCooldown;
  p.swingAnim = 0.001;
  p.facing = Math.atan2(node.y - p.y, node.x - p.x);
  node.hits++;
  node.shake = 0.5;
  if (node.kind === 'tree') {
    audio.sfx.chop();
    game.particles.spawn(node.x, node.y - 20, { count: 6, color: '#8a6238', speed: 80, life: 0.5, size: 3, gravity: 200 });
  } else if (node.kind === 'rock') {
    audio.sfx.mine();
    game.particles.spawn(node.x, node.y - 10, { count: 6, color: '#9a9aa2', speed: 90, life: 0.4, size: 3, gravity: 200 });
  } else {
    audio.sfx.pickup();
    game.particles.spawn(node.x, node.y - 10, { count: 8, color: '#7dff8a', speed: 60, life: 0.5, size: 3 });
  }
  if (node.hits >= node.hp) {
    const yields = YIELDS[node.kind];
    for (const [item, n] of Object.entries(yields)) {
      addItem(item, n);
      game.floaters.add(node.x, node.y - 30, `+${n} ${item}`, '#fff');
    }
    if (node.kind === 'bush') {
      node.berries = false;
      node.regrowIn = DAY.length; // berries grow back by tomorrow
      node.hits = 0;
    } else {
      world.removeNode(node);
    }
    game.gatherTarget = null;
    game.gatherProgress = 0;
  } else {
    game.gatherTarget = node;
    game.gatherProgress = node.hits / node.hp;
  }
}

// Callbacks the wolf step uses (kept on `game` so entities.js stays decoupled).
game.onWolfSlain = onWolfSlain;
function onWolfSlain(wolf) {
  const i = game.wolves.indexOf(wolf);
  if (i >= 0) game.wolves.splice(i, 1);
  const p = game.player;
  p.wolvesSlain++;
  addItem('rawMeat', 1);
  addItem('pelt', 1);
  audio.sfx.wolfDie();
  game.particles.spawn(wolf.x, wolf.y, { count: 16, color: '#4a4a58', speed: 130, life: 0.6, size: 4 });
  game.floaters.add(wolf.x, wolf.y - 26, '+1 🥩  +1 Pelt', '#ffd23f');
  game.wolvesLeft = Math.max(0, game.wolvesLeft - 1);
  toast('Wolf down — meat and pelt claimed. Cook the meat at a fire.');
}

game.onPlayerBitten = (damage, wolf) => {
  const p = game.player;
  if (p.dead || game.phase !== 'play') return;
  p.health -= damage;
  p.hurtTimer = 0.5;
  audio.sfx.hurt();
  game.particles.spawn(p.x, p.y, { count: 8, color: '#e05252', speed: 100, life: 0.4, size: 3 });
  game.floaters.add(p.x, p.y - 28, `-${damage}`, '#ff8a7a');
  if (p.health <= 0) {
    p.health = 0;
    p.dead = true;
    game.phase = 'over';
    audio.sfx.gameOver();
    audio.stopCrackle();
  }
};

game.onFenceHit = (fence, wolf) => {
  audio.sfx.hit();
  game.particles.spawn(wolf.x, wolf.y, { count: 8, color: '#d8cdb4', speed: 100, life: 0.4, size: 3 });
  game.floaters.add(wolf.x, wolf.y - 22, '-10', '#ffd23f');
  if (fence.hp <= 0) {
    const i = game.buildings.indexOf(fence);
    if (i >= 0) game.buildings.splice(i, 1);
    toast('A spike fence was smashed!');
  }
};

// ---- day / night ----

function stepClock(dt) {
  const prev = lightFor(game.timeOfDay).label;
  game.timeOfDay += dt;
  if (game.timeOfDay >= DAY.length) {
    game.timeOfDay -= DAY.length;
    game.day++;
    game.player.daysSurvived++;
    toast(`Day ${game.day} — the vale wakes.`);
  }
  const now = lightFor(game.timeOfDay).label;
  if (now !== prev) {
    if (now === 'Dusk') {
      audio.sfx.dusk();
      toast('Dusk — the gloomwolves will come. Get to your fire.');
    } else if (now === 'Dawn') {
      audio.sfx.dawn();
      toast(`Dawn of day ${game.day}. The night is survived.`);
    } else if (now === 'Night') {
      spawnNightWolves();
    }
  }
  game.lastPhase = now;
}

function spawnNightWolves() {
  const count = wolvesForNight(game.day);
  game.wolvesLeft = count;
  game.wolvesSpawnedTonight = 0;
  game.spawnTimer = 0;
}

function stepSpawning(dt) {
  if (game.wolvesSpawnedTonight >= game.wolvesLeft + game.wolves.length) return;
  if (game.wolvesSpawnedTonight >= wolvesForNight(game.day)) return;
  game.spawnTimer -= dt;
  if (game.spawnTimer > 0) return;
  game.spawnTimer = 1.6;
  const p = game.player;
  const angle = rng.range(0, Math.PI * 2);
  const dist = rng.range(620, 780);
  const x = p.x + Math.cos(angle) * dist;
  const y = p.y + Math.sin(angle) * dist;
  const wx = Math.max(60, Math.min(world.width - 60, x));
  const wy = Math.max(60, Math.min(world.height - 60, y));
  if (world.inPond(wx, wy)) return;
  const wolf = createWolf(wx, wy, 1 + (game.day - 1) * 0.08);
  game.wolves.push(wolf);
  game.wolvesSpawnedTonight++;
  if (!wolf.growled) {
    wolf.growled = true;
    audio.sfx.growl();
  }
}

// ---- per-frame update ----

function update(dt) {
  const p = game.player;
  const input = game.input;

  // Global keys.
  if (input.wasPressed('m')) {
    audio.setMuted(!audio.isMuted());
    toast(audio.isMuted() ? 'Muted.' : 'Sound on.');
  }
  if (input.wasPressed('p') || input.wasPressed('escape')) {
    if (game.phase === 'play') {
      game.paused = !game.paused;
      if (game.buildMode) game.buildMode = null;
    }
  }
  if (game.phase === 'over' && input.wasPressed('r')) restart();
  if (game.phase === 'title') {
    const click = input.takeClick();
    if (click || input.wasPressed('space') || input.wasPressed('enter')) {
      audio.unlock();
      game.phase = 'play';
      toast('Gather wood and stone — build a campfire before nightfall.');
    }
    input.endFrame();
    return;
  }
  if (game.phase !== 'play' || game.paused) {
    input.endFrame();
    return;
  }

  game.time += dt;
  if (!game.frozen) stepClock(dt);

  // Movement.
  const move = input.moveVector();
  p.moving = move.x !== 0 || move.y !== 0;
  const wantSprint = input.down('shift') && p.stamina > 1 && p.moving;
  p.sprinting = wantSprint;
  const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (p.moving) {
    p.x += move.x * speed * dt;
    p.y += move.y * speed * dt;
    p.walkPhase += dt * (wantSprint ? 13 : 9);
    if (wantSprint) p.stamina = Math.max(0, p.stamina - PLAYER.sprintStaminaPerSec * dt);
  }
  if (!wantSprint) p.stamina = Math.min(PLAYER.maxStamina, p.stamina + PLAYER.staminaRegenPerSec * dt);
  p.x = Math.max(world.shore + p.radius, Math.min(world.width - world.shore - p.radius, p.x));
  p.y = Math.max(world.shore + p.radius, Math.min(world.height - world.shore - p.radius, p.y));
  if (world.inPond(p.x, p.y)) {
    // Wade out: push back toward the centre of the map.
    const dx = p.x - world.pond.x;
    const dy = p.y - world.pond.y;
    const d = Math.hypot(dx, dy) || 1;
    p.x = world.pond.x + (dx / d) * (world.pond.rx + p.radius);
    p.y = world.pond.y + (dy / d) * (world.pond.ry + p.radius);
  }
  world.resolveCollision(p);

  // Aim follows the mouse.
  const m = input.mouse;
  if (Math.hypot(m.worldX - p.x, m.worldY - p.y) > 4) {
    p.facing = Math.atan2(m.worldY - p.y, m.worldX - p.x);
  }

  // Timers.
  p.swingTimer = Math.max(0, p.swingTimer - dt);
  if (p.swingAnim > 0) {
    p.swingAnim += dt / PLAYER.swingCooldown;
    if (p.swingAnim >= 1) p.swingAnim = 0;
  }
  p.hurtTimer = Math.max(0, p.hurtTimer - dt);

  // Hunger, warmth, starving, freezing.
  const light = lightFor(game.timeOfDay);
  p.hunger = Math.max(0, p.hunger - PLAYER.hungerPerSec * dt);
  if (p.hunger <= 0) p.health -= PLAYER.starveDamagePerSec * dt;
  const nearFire = nearestFire(p.x, p.y, 210);
  const torchWarm = p.torch ? 1 : 0;
  if (light.label === 'Night' || light.label === 'Dusk') {
    if (nearFire || torchWarm) {
      p.warmth = Math.min(PLAYER.maxWarmth, p.warmth + PLAYER.warmthRegenFirePerSec * dt);
    } else {
      p.warmth = Math.max(0, p.warmth - PLAYER.warmthDrainNightPerSec * dt);
    }
  } else {
    p.warmth = Math.min(PLAYER.maxWarmth, p.warmth + 6 * dt);
  }
  if (p.warmth <= 0) p.health -= PLAYER.freezeDamagePerSec * dt;
  if (p.health <= 0 && !p.dead) {
    p.health = 0;
    p.dead = true;
    game.phase = 'over';
    audio.sfx.gameOver();
    audio.stopCrackle();
  }

  // Berry bushes grow back.
  for (const n of world.nodes) {
    n.shake = Math.max(0, n.shake - dt * 2);
    if (n.kind === 'bush' && !n.berries) {
      n.regrowIn -= dt;
      if (n.regrowIn <= 0) {
        n.berries = true;
        n.hits = 0;
      }
    }
  }

  // Build keys.
  for (const recipe of RECIPES) {
    if (input.wasPressed(recipe.key)) tryBuild(recipe);
  }
  if (input.wasPressed('e')) {
    if (!trySleep()) tryEat();
  }
  if (input.wasPressed('c')) tryCook();

  // Mouse: hold to keep working a node, click to swing / place.
  const click = input.takeClick();
  if (click) {
    audio.unlock();
    if (game.buildMode) {
      const recipe = RECIPES.find((r) => r.id === game.buildMode);
      if (recipe) placeBuilding(recipe, click.x, click.y);
    } else {
      swingAt(click.x, click.y);
    }
  }
  if (input.mouse.down && !game.buildMode) {
    const node = world.nearestNode(p.x, p.y, PLAYER.gatherRange);
    if (node) {
      const ang = Math.atan2(node.y - p.y, node.x - p.x);
      let diff = Math.abs(ang - p.facing);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < 1.2) workNode(node);
    }
  }

  // Wolves.
  if (!game.frozen) {
    if (light.label === 'Night') stepSpawning(dt);
    for (const w of [...game.wolves]) updateWolf(w, dt, game);
  }

  // Campfire crackle follows proximity.
  if (nearestFire(p.x, p.y, 320)) audio.startCrackle();
  else audio.stopCrackle();

  // Camera follows the player, clamped to the world.
  game.camera.x = Math.max(game.width / 2, Math.min(world.width - game.width / 2, p.x));
  game.camera.y = Math.max(game.height / 2, Math.min(world.height - game.height / 2, p.y));

  // Effects.
  game.particles.update(dt);
  game.floaters.update(dt);
  for (const t of game.toasts) t.life -= dt;
  game.toasts = game.toasts.filter((t) => t.life > 0);

  // Context prompt: the one action the player most likely wants now.
  game.prompt = currentPrompt();

  // Screen-reader status line, updated a few times a second.
  if (Math.floor(game.time * 4) !== Math.floor((game.time - dt) * 4)) {
    statusEl.textContent = `Day ${game.day}, ${light.label}. Health ${Math.round(p.health)}, hunger ${Math.round(p.hunger)}. Score ${game.player.daysSurvived * SCORE.perDay + game.player.wolvesSlain * SCORE.perPelt + game.player.buildingsBuilt * SCORE.perBuilding + game.player.cooked * SCORE.perCook}.`;
  }

  input.endFrame();
}

function currentPrompt() {
  const p = game.player;
  const light = lightFor(game.timeOfDay);
  if (game.buildMode) return 'Click to place — Esc to cancel';
  if (light.label === 'Night' && nearestBedroll(p.x, p.y, 90)) return 'Press E to sleep until dawn';
  if (nearestFire(p.x, p.y, 170) && ((game.inventory.berry ?? 0) > 0 || (game.inventory.rawMeat ?? 0) > 0)) {
    return 'Press C to cook at the campfire';
  }
  if (game.wolves.length > 0) return 'Wolves! Click to swing your hatchet';
  const node = world.nearestNode(p.x, p.y, PLAYER.gatherRange);
  if (node) return node.kind === 'tree' ? 'Hold click to chop the tree' : node.kind === 'rock' ? 'Hold click to crack the rock' : 'Click to pick';
  if (light.label === 'Night') return 'Night — stay near firelight';
  if ((game.inventory.wood ?? 0) < 5) return 'Gather wood (hold click on a tree)';
  if (!game.buildings.some((b) => b.id === 'campfire')) return 'Press 1 to build a campfire before dark';
  return '';
}

function restart() {
  const fresh = generateWorld(seed + game.day * 7919, makeRandom(seed + game.day * 7919));
  world = fresh;
  game.world = fresh;
  game.player = createPlayer(fresh.width / 2, fresh.height / 2);
  game.wolves = [];
  game.buildings = [];
  game.inventory = { wood: 0, stone: 0, fiber: 0, berry: 0, mushroom: 0, rawMeat: 0, cookedMeat: 0, roastBerry: 0, pelt: 0 };
  game.camera = { x: fresh.width / 2, y: fresh.height / 2 };
  game.phase = 'play';
  game.paused = false;
  game.timeOfDay = DAY.dawn + 2;
  game.day = 1;
  game.wolvesLeft = 0;
  game.wolvesSpawnedTonight = 0;
  game.buildMode = null;
  game.gatherTarget = null;
  game.gatherProgress = 0;
  game.toasts = [];
  audio.stopCrackle();
  toast('A new vale, a new chance. Gather before dark.');
}

// ---- boot ----

const shot = shotFromQuery();
if (shot) {
  applyShot(game, shot);
  // The shot scene renders with the loop running but the clock frozen.
  game.time = 3; // a little fire flicker baked in
} else {
  game.phase = 'title';
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  renderGame(ctx, game, { width: game.width, height: game.height });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hook: lets an automated playtest read (and poke) the live game state.
// Harmless in play; the game never reads it back.
window.__emberfall = game;

// Emberfall Vale — the things that live and move in it.
// One job: the player, the gloomwolves, the buildings and the small
// effects (particles, floating text) — their state and their per-frame step.

import { PLAYER, WOLF, SCORE } from './config.js';

/** The wanderer. `x, y` is the centre; `facing` is the aim angle. */
export function createPlayer(x, y) {
  return {
    x,
    y,
    radius: PLAYER.radius,
    facing: -Math.PI / 2,
    health: PLAYER.maxHealth,
    hunger: PLAYER.maxHunger,
    stamina: PLAYER.maxStamina,
    warmth: PLAYER.maxWarmth,
    swingTimer: 0,
    swingAnim: 0,
    hurtTimer: 0,
    walkPhase: 0,
    moving: false,
    sprinting: false,
    dead: false,
    torch: false,
    torches: 0,
    // Nights survived, wolves slain, things built: the score's raw material.
    daysSurvived: 0,
    wolvesSlain: 0,
    buildingsBuilt: 0,
    cooked: 0,
  };
}

/** A gloomwolf: hunts the player at night, fears firelight. */
export function createWolf(x, y, hpScale = 1) {
  return {
    kind: 'wolf',
    x,
    y,
    radius: WOLF.radius,
    hp: WOLF.hp * hpScale,
    maxHp: WOLF.hp * hpScale,
    biteTimer: 0,
    hurtTimer: 0,
    walkPhase: Math.random() * Math.PI * 2,
    state: 'hunt', // hunt | circle | flee
    stateTimer: 0,
    growled: false,
  };
}

/** A building the player placed: campfire, fence, bedroll. Torches are carried. */
export function createBuilding(id, x, y) {
  const base = { id, x, y, radius: 20, builtAt: 0 };
  if (id === 'campfire') return { ...base, radius: 24, lit: true, flame: 0 };
  if (id === 'fence') return { ...base, radius: 18, hp: 60, maxHp: 60 };
  return { ...base, radius: 22 }; // bedroll
}

/** One burst of particles: leaves, sparks, blood, wood chips. */
export function createParticles() {
  const list = [];
  return {
    list,
    spawn(x, y, { count = 10, color = '#ffffff', speed = 120, life = 0.6, size = 3, up = 0, gravity = 0 }) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random() * 0.8);
        list.push({
          x, y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - up,
          life: life * (0.6 + Math.random() * 0.7),
          maxLife: life,
          size: size * (0.7 + Math.random() * 0.6),
          color,
          gravity,
        });
      }
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.98;
        p.vy *= 0.98;
      }
    },
  };
}

/** Floating combat / pickup text that rises and fades. */
export function createFloaters() {
  const list = [];
  return {
    list,
    add(x, y, text, color = '#ffffff') {
      list.push({ x, y, text, color, life: 1.1 });
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        f.life -= dt;
        f.y -= 34 * dt;
        if (f.life <= 0) list.splice(i, 1);
      }
    },
  };
}

/** Step one wolf: chase, circle the firelight, bite, flee when hurt badly. */
export function updateWolf(wolf, dt, game) {
  const { player, world, buildings } = game;
  wolf.biteTimer -= dt;
  wolf.hurtTimer -= dt;
  wolf.stateTimer -= dt;

  const dx = player.x - wolf.x;
  const dy = player.y - wolf.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  // Firelight: a lit campfire keeps wolves at its edge.
  let nearestFire = null;
  let nearestFireDist = Infinity;
  for (const b of buildings) {
    if (b.id !== 'campfire' || !b.lit) continue;
    const d = Math.hypot(b.x - wolf.x, b.y - wolf.y);
    if (d < nearestFireDist) {
      nearestFireDist = d;
      nearestFire = b;
    }
  }
  const fireBlocks = nearestFire && nearestFireDist < WOLF.fireAvoidRadius;

  if (wolf.hp <= wolf.maxHp * 0.35 && wolf.state !== 'flee') {
    wolf.state = 'flee';
    wolf.stateTimer = 2.2;
  }
  if (wolf.state === 'flee') {
    wolf.x -= nx * WOLF.speed * 1.15 * dt;
    wolf.y -= ny * WOLF.speed * 1.15 * dt;
    if (wolf.stateTimer <= 0) wolf.state = 'hunt';
  } else if (fireBlocks && dist > 90) {
    // Circle the fire's edge, waiting for an opening.
    wolf.state = 'circle';
    const fx = nearestFire.x - wolf.x;
    const fy = nearestFire.y - wolf.y;
    const fd = Math.hypot(fx, fy) || 1;
    // Tangential drift around the fire, plus a gentle pull toward the player.
    const tx = -fy / fd;
    const ty = fx / fd;
    wolf.x += (tx * 0.8 + nx * 0.35) * WOLF.speed * 0.7 * dt;
    wolf.y += (ty * 0.8 + ny * 0.35) * WOLF.speed * 0.7 * dt;
  } else {
    wolf.state = 'hunt';
    wolf.x += nx * WOLF.speed * dt;
    wolf.y += ny * WOLF.speed * dt;
  }

  wolf.walkPhase += dt * 11;

  // Fences bite back: charging into one hurts and knocks the wolf away.
  for (const b of buildings) {
    if (b.id !== 'fence' || b.hp <= 0) continue;
    const d = Math.hypot(b.x - wolf.x, b.y - wolf.y);
    if (d < b.radius + wolf.radius) {
      const push = (b.radius + wolf.radius - d) || 1;
      const px = (wolf.x - b.x) / (d || 1);
      const py = (wolf.y - b.y) / (d || 1);
      wolf.x += px * push;
      wolf.y += py * push;
      if (wolf.biteTimer <= 0) {
        wolf.hp -= 10;
        b.hp -= 20;
        wolf.biteTimer = 0.9;
        game.onFenceHit(b, wolf);
        if (wolf.hp <= 0) game.onWolfSlain(wolf);
      }
    }
  }

  // The bite.
  if (dist < WOLF.attackRange + wolf.radius && wolf.biteTimer <= 0 && !player.dead) {
    wolf.biteTimer = WOLF.biteCooldown;
    game.onPlayerBitten(WOLF.biteDamage, wolf);
  }

  // Stay on walkable ground; wolves will not swim.
  wolf.x = Math.max(40, Math.min(world.width - 40, wolf.x));
  wolf.y = Math.max(40, Math.min(world.height - 40, wolf.y));
  if (world.inPond(wolf.x, wolf.y)) {
    wolf.x -= nx * WOLF.speed * dt * 2;
    wolf.y -= ny * WOLF.speed * dt * 2;
  }
  world.resolveCollision(wolf);
}

/** The night's spawn: how many wolves tonight, and where they arrive. */
export function wolvesForNight(day) {
  return WOLF.basePerNight + Math.max(0, day - 1);
}

/** Score from a finished (or ongoing) run. */
export function computeScore(player) {
  return (
    player.daysSurvived * SCORE.perDay +
    player.wolvesSlain * SCORE.perPelt +
    player.buildingsBuilt * SCORE.perBuilding +
    player.cooked * SCORE.perCook
  );
}

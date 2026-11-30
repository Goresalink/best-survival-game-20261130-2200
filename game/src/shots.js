// Emberfall Vale — staged screenshot states.
// One job: given `?shot=<name>&seed=<n>`, put the game into a fixed, readable
// scene for the screenshots: no title screen, the clock frozen, the actors
// placed. The game itself is never changed to suit a shot — only its state.

import { DAY } from './config.js';
import { createWolf, createBuilding } from './entities.js';

/** The four shots the entry hands in. */
export const SHOT_NAMES = ['start', 'play', 'build', 'fight'];

/** Read the shot from the address bar, or null for normal play. */
export function shotFromQuery() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  return SHOT_NAMES.includes(shot) ? shot : 'start';
}

/**
 * Stage a scene. Mutates `game` (player, wolves, buildings, inventory, clock)
 * and returns true. Every placement is relative to the player so the shot
 * reads at any seed.
 */
export function applyShot(game, shot) {
  const { world, player, inventory } = game;
  game.phase = 'play';
  game.frozen = true; // the clock and the wolves hold still for the camera
  player.health = 100;
  player.hunger = 100;
  player.stamina = 100;
  player.warmth = 100;

  // Clear the area around the player so the scene composes cleanly.
  const px = player.x;
  const py = player.y;

  function nearestKind(kind, maxD = 500) {
    let best = null;
    let bestD = maxD;
    for (const n of world.nodes) {
      if (n.kind !== kind) continue;
      const d = Math.hypot(n.x - px, n.y - py);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  function placeWolfAt(dx, dy, hp = 30) {
    const w = createWolf(px + dx, py + dy);
    w.hp = hp;
    game.wolves.push(w);
    return w;
  }

  function placeFire(dx, dy) {
    const fire = createBuilding('campfire', px + dx, py + dy);
    game.buildings.push(fire);
    return fire;
  }

  function placeFenceRing(cx, cy, r) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      game.buildings.push(createBuilding('fence', cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  }

  if (shot === 'start') {
    // Day one, morning light: the wanderer, a grove, a berry bush in reach.
    game.day = 1;
    game.timeOfDay = DAY.dawn + 6;
    player.x = world.width / 2;
    player.y = world.height / 2;
    inventory.wood = 2;
    inventory.stone = 1;
    inventory.fiber = 1;
    inventory.berry = 3;
    game.camera.x = player.x;
    game.camera.y = player.y;
  } else if (shot === 'play') {
    // Late afternoon: mid-chop on a tree, a wolf watching from the treeline.
    game.day = 1;
    game.timeOfDay = DAY.dawn + DAY.day - 8;
    const tree = nearestKind('tree');
    if (tree) {
      player.x = tree.x - 60;
      player.y = tree.y + 30;
      player.facing = Math.atan2(tree.y - player.y, tree.x - player.x);
      tree.hits = 2;
      tree.shake = 0.6;
      game.gatherTarget = tree;
      game.gatherProgress = 0.66;
    }
    inventory.wood = 7;
    inventory.stone = 4;
    inventory.fiber = 3;
    inventory.berry = 2;
    placeWolfAt(300, -180);
    game.camera.x = player.x + 40;
    game.camera.y = player.y;
  } else if (shot === 'build') {
    // First night: a lit campfire inside a ring of spike fences, wolves circling.
    game.day = 2;
    game.timeOfDay = DAY.dawn + DAY.day + DAY.dusk + 14;
    player.daysSurvived = 1;
    player.x = world.width / 2;
    player.y = world.height / 2;
    placeFire(40, -30);
    placeFenceRing(player.x + 20, player.y - 10, 190);
    placeWolfAt(-260, -140);
    placeWolfAt(280, 120);
    placeWolfAt(60, -300);
    inventory.wood = 9;
    inventory.stone = 6;
    inventory.fiber = 4;
    inventory.berry = 5;
    inventory.rawMeat = 1;
    inventory.cookedMeat = 1;
    game.wolvesLeft = 3;
    game.camera.x = player.x + 30;
    game.camera.y = player.y - 10;
  } else {
    // fight: night combat at the fire's edge — hatchet out, a wolf mid-lunge.
    game.day = 3;
    game.timeOfDay = DAY.dawn + DAY.day + DAY.dusk + 22;
    player.daysSurvived = 2;
    player.wolvesSlain = 4;
    player.health = 62;
    player.hunger = 48;
    player.stamina = 70;
    player.warmth = 55;
    player.x = world.width / 2;
    player.y = world.height / 2;
    player.facing = Math.PI / 4;
    player.swingAnim = 0.5;
    placeFire(-70, 60);
    const wolf = placeWolfAt(90, 55, 18);
    wolf.state = 'hunt';
    placeWolfAt(-240, -200);
    inventory.wood = 12;
    inventory.stone = 8;
    inventory.fiber = 5;
    inventory.berry = 1;
    inventory.pelt = 4;
    inventory.cookedMeat = 2;
    game.wolvesLeft = 2;
    game.camera.x = player.x + 20;
    game.camera.y = player.y + 10;
  }

  // Keep the player on walkable ground and in frame.
  player.x = Math.max(120, Math.min(world.width - 120, player.x));
  player.y = Math.max(120, Math.min(world.height - 120, player.y));
  return true;
}

// Emberfall Vale — everything the player sees.
// One job: draw the world, the things in it, the day/night light and the HUD.
// Nothing here changes game state; it only reads it.

import { COLORS, DAY, INVENTORY_ORDER, ITEM_LABEL, RECIPES, FOOD } from './config.js';
import { computeScore } from './entities.js';

/** Sky and light state for a moment in the day cycle. */
export function lightFor(timeOfDay) {
  const { dawn, day, dusk, night, length } = DAY;
  const t = timeOfDay % length;
  if (t < dawn) {
    const k = t / dawn;
    return { darkness: 0.55 - 0.45 * k, tint: '#ffd9a0', sun: k, label: 'Dawn' };
  }
  if (t < dawn + day) return { darkness: 0, tint: '#ffffff', sun: 1, label: 'Day' };
  if (t < dawn + day + dusk) {
    const k = (t - dawn - day) / dusk;
    return { darkness: 0.18 * k, tint: '#ff9e66', sun: 1 - k, label: 'Dusk' };
  }
  const k = (t - dawn - day - dusk) / night;
  return { darkness: 0.62, tint: '#8fa8ff', sun: 0, label: 'Night', nightK: k };
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

// One reusable offscreen layer for the night darkness.
let darkCanvas = null;
function getDarkLayer(width, height) {
  if (!darkCanvas) darkCanvas = document.createElement('canvas');
  if (darkCanvas.width !== width || darkCanvas.height !== height) {
    darkCanvas.width = width;
    darkCanvas.height = height;
  }
  return darkCanvas;
}

function drawBar(ctx, x, y, w, h, frac, fill, back = 'rgba(0,0,0,0.55)') {
  ctx.fillStyle = back;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(frac, 0, 1)), h - 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
}

/** Draw the whole scene for one frame. `view` carries camera + canvas size. */
export function renderGame(ctx, game, view) {
  const { world, player, wolves, buildings, particles, floaters, camera } = game;
  const { width, height } = view;
  const light = lightFor(game.timeOfDay);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // ---- terrain ----
  const camX = camera.x - width / 2;
  const camY = camera.y - height / 2;
  ctx.save();
  ctx.translate(-camX, -camY);

  // Grass base with a soft checker of two greens.
  ctx.fillStyle = COLORS.grassA;
  ctx.fillRect(camX - 40, camY - 40, width + 80, height + 80);
  const tile = 130;
  ctx.fillStyle = COLORS.grassB;
  const x0 = Math.floor(camX / tile) * tile;
  const y0 = Math.floor(camY / tile) * tile;
  for (let x = x0; x < camX + width + tile; x += tile) {
    for (let y = y0; y < camY + height + tile; y += tile) {
      if (((x / tile + y / tile) & 1) === 0) ctx.fillRect(x, y, tile, tile);
    }
  }

  // Shore ring + water beyond it.
  ctx.fillStyle = COLORS.waterDeep;
  ctx.fillRect(camX - 40, camY - 40, width + 80, height + 80);
  ctx.fillStyle = COLORS.shore;
  ctx.fillRect(world.shore - 26, world.shore - 26, world.width - 2 * world.shore + 52, world.height - 2 * world.shore + 52);
  ctx.fillStyle = COLORS.grassA;
  ctx.fillRect(world.shore, world.shore, world.width - 2 * world.shore, world.height - 2 * world.shore);
  ctx.fillStyle = COLORS.grassB;
  for (let x = world.shore; x < world.width - world.shore; x += tile) {
    for (let y = world.shore; y < world.height - world.shore; y += tile) {
      if (((x / tile + y / tile) & 1) === 0) ctx.fillRect(x, y, tile, tile);
    }
  }

  // The pond, with a slow shimmer.
  const pond = world.pond;
  ctx.fillStyle = COLORS.waterDeep;
  ctx.beginPath();
  ctx.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.water;
  ctx.beginPath();
  ctx.ellipse(pond.x, pond.y, pond.rx - 14, pond.ry - 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  const shimmer = (game.time * 0.7) % (Math.PI * 2);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(pond.x, pond.y, pond.rx * (0.3 + 0.2 * i), pond.ry * (0.3 + 0.2 * i), 0, shimmer + i, shimmer + i + 1.2);
    ctx.stroke();
  }

  // Grass tufts and flowers.
  for (const d of world.decor) {
    if (d.x < camX - 20 || d.x > camX + width + 20 || d.y < camY - 20 || d.y > camY + height + 20) continue;
    if (d.kind === 'tuft') {
      ctx.strokeStyle = 'rgba(30,80,30,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(d.x - 4, d.y);
      ctx.lineTo(d.x - 5, d.y - 7);
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x, d.y - 9);
      ctx.moveTo(d.x + 4, d.y);
      ctx.lineTo(d.x + 5, d.y - 7);
      ctx.stroke();
    } else {
      ctx.fillStyle = d.hue;
      ctx.beginPath();
      ctx.arc(d.x, d.y - 3, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,80,30,0.8)';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x, d.y - 3);
      ctx.stroke();
    }
  }

  // ---- buildings, nodes, wolves, player: back to front ----
  const drawables = [];
  for (const b of buildings) drawables.push({ y: b.y, draw: () => drawBuilding(ctx, b, game) });
  for (const n of world.nodes) drawables.push({ y: n.y, draw: () => drawNode(ctx, n, game) });
  for (const w of wolves) drawables.push({ y: w.y, draw: () => drawWolf(ctx, w, game) });
  drawables.push({ y: player.y, draw: () => drawPlayer(ctx, player, game) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  // Build ghost: the placement preview follows the mouse.
  if (game.buildMode) drawBuildGhost(ctx, game);

  // Particles and floating text.
  for (const p of particles.list) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of floaters.list) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  // Gather progress ring over the node being worked.
  if (game.gatherTarget) {
    const n = game.gatherTarget;
    const frac = game.gatherProgress;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(n.x, n.y - n.radius - 14, 13, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore(); // camera

  // ---- night darkness + firelight ----
  // The dark is painted on an offscreen layer with holes punched out of it,
  // then laid over the scene — punching holes in the main canvas would erase
  // the game itself and show the page behind it.
  if (light.darkness > 0.02) {
    const dark = getDarkLayer(width, height);
    const dctx = dark.getContext('2d');
    dctx.clearRect(0, 0, width, height);
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = `rgba(8, 12, 34, ${light.darkness})`;
    dctx.fillRect(0, 0, width, height);
    dctx.globalCompositeOperation = 'destination-out';
    const lights = [];
    for (const b of buildings) {
      if (b.id === 'campfire' && b.lit) lights.push({ x: b.x - camX, y: b.y - camY, r: 250, warm: true });
    }
    if (player.torch) lights.push({ x: player.x - camX, y: player.y - camY, r: 140, warm: true });
    lights.push({ x: player.x - camX, y: player.y - camY, r: 90, warm: false });
    for (const l of lights) {
      const g = dctx.createRadialGradient(l.x, l.y, 10, l.x, l.y, l.r);
      g.addColorStop(0, 'rgba(0,0,0,0.96)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = g;
      dctx.beginPath();
      dctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      dctx.fill();
    }
    ctx.drawImage(dark, 0, 0, width, height);

    // Warm glow pools around the fires, over the dark.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (!l.warm) continue;
      const g = ctx.createRadialGradient(l.x, l.y, 8, l.x, l.y, l.r * 0.85);
      g.addColorStop(0, 'rgba(255, 150, 50, 0.20)');
      g.addColorStop(0.6, 'rgba(255, 110, 30, 0.08)');
      g.addColorStop(1, 'rgba(255, 110, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Stars.
    if (light.label === 'Night') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 70; i++) {
        const sx = ((i * 173.3) % width);
        const sy = ((i * 97.7) % (height * 0.55));
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(game.time * 1.3 + i));
        ctx.globalAlpha = tw * 0.8;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.restore();
    }
  }

  // ---- HUD ----
  if (game.phase === 'play' || game.phase === 'over') drawHud(ctx, game, view, light);
  if (game.phase === 'title') drawTitle(ctx, game, view);
  if (game.phase === 'over') drawGameOver(ctx, game, view);
  if (game.paused && game.phase === 'play') {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Paused', width / 2, height / 2 - 8);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('P or Esc to resume  ·  M to mute', width / 2, height / 2 + 24);
  }
  ctx.restore();
}

function drawNode(ctx, n, game) {
  const shake = n.shake > 0 ? Math.sin(game.time * 40) * n.shake * 3 : 0;
  ctx.save();
  ctx.translate(n.x + shake, n.y);
  if (n.kind === 'tree') {
    const s = n.size;
    ctx.fillStyle = COLORS.treeTrunk;
    ctx.fillRect(-4 * s, -34 * s, 8 * s, 34 * s);
    const sway = Math.sin(game.time * 0.9 + n.sway) * 2;
    ctx.fillStyle = COLORS.treeLeaf;
    ctx.beginPath();
    ctx.arc(sway, -52 * s, 24 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.treeLeafLight;
    ctx.beginPath();
    ctx.arc(sway - 8 * s, -58 * s, 16 * s, 0, Math.PI * 2);
    ctx.arc(sway + 10 * s, -60 * s, 13 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (n.kind === 'rock') {
    const s = n.size;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 24 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.rock;
    ctx.beginPath();
    ctx.moveTo(-22 * s, 0);
    ctx.lineTo(-12 * s, -24 * s);
    ctx.lineTo(6 * s, -28 * s);
    ctx.lineTo(22 * s, -6 * s);
    ctx.lineTo(14 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.rockDark;
    ctx.beginPath();
    ctx.moveTo(6 * s, -28 * s);
    ctx.lineTo(22 * s, -6 * s);
    ctx.lineTo(14 * s, 0);
    ctx.lineTo(2 * s, -4 * s);
    ctx.closePath();
    ctx.fill();
  } else if (n.kind === 'bush') {
    const s = n.size;
    ctx.fillStyle = COLORS.berryBush;
    ctx.beginPath();
    ctx.arc(-8 * s, -8 * s, 12 * s, 0, Math.PI * 2);
    ctx.arc(8 * s, -10 * s, 13 * s, 0, Math.PI * 2);
    ctx.arc(0, -16 * s, 12 * s, 0, Math.PI * 2);
    ctx.fill();
    if (n.berries) {
      ctx.fillStyle = '#d23b4e';
      for (const [bx, by] of [[-10, -14], [4, -20], [12, -8], [-2, -6]]) {
        ctx.beginPath();
        ctx.arc(bx * s, by * s, 3.2 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Mushroom patch.
    const s = n.size;
    ctx.fillStyle = '#c94f5e';
    ctx.beginPath();
    ctx.arc(-6 * s, -6 * s, 7 * s, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(7 * s, -5 * s, 6 * s, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f2e6c8';
    ctx.fillRect(-8.5 * s, -6 * s, 5 * s, 7 * s);
    ctx.fillRect(4.5 * s, -5 * s, 5 * s, 6 * s);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-6 * s, -9 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.arc(7 * s, -8 * s, 1.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBuilding(ctx, b, game) {
  ctx.save();
  ctx.translate(b.x, b.y);
  if (b.id === 'campfire') {
    // Stone ring.
    ctx.fillStyle = COLORS.rockDark;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 20, Math.sin(a) * 20 - 4, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Logs.
    ctx.strokeStyle = '#5a3a22';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(12, -6);
    ctx.moveTo(12, 0);
    ctx.lineTo(-12, -6);
    ctx.stroke();
    // Flame: three flickering tongues.
    const t = game.time * 9;
    const flick = Math.sin(t) * 2 + Math.sin(t * 2.7) * 1.5;
    for (const [w, h, color] of [[16, 30, COLORS.fireEdge], [11, 22, COLORS.fireMid], [6, 14, COLORS.fireCore]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -4);
      ctx.quadraticCurveTo(-w / 2 + flick * 0.3, -h * 0.7, flick * 0.4, -h - Math.sin(t * 1.3) * 3);
      ctx.quadraticCurveTo(w / 2 + flick * 0.3, -h * 0.7, w / 2, -4);
      ctx.closePath();
      ctx.fill();
    }
    // Embers rising.
    ctx.fillStyle = 'rgba(255,180,60,0.8)';
    for (let i = 0; i < 3; i++) {
      const ey = -30 - ((game.time * 22 + i * 17) % 40);
      ctx.globalAlpha = 1 - (ey + 70) / 40;
      ctx.fillRect(-2 + Math.sin(game.time * 3 + i * 2) * 4, ey, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
  } else if (b.id === 'fence') {
    const hpFrac = b.hp / b.maxHp;
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-16, 6);
    ctx.lineTo(-16, -16);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -20);
    ctx.moveTo(16, 6);
    ctx.lineTo(16, -16);
    ctx.stroke();
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-20, -6);
    ctx.lineTo(20, -10);
    ctx.moveTo(-20, 4);
    ctx.lineTo(20, 0);
    ctx.stroke();
    // Spikes.
    ctx.fillStyle = '#d8cdb4';
    for (const sx of [-16, 0, 16]) {
      ctx.beginPath();
      ctx.moveTo(sx - 3, -16);
      ctx.lineTo(sx, -26);
      ctx.lineTo(sx + 3, -16);
      ctx.closePath();
      ctx.fill();
    }
    if (hpFrac < 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(-18, -34, 36, 4);
      ctx.fillStyle = '#e05252';
      ctx.fillRect(-18, -34, 36 * hpFrac, 4);
    }
  } else {
    // Bedroll: a rolled mat with a pillow.
    ctx.fillStyle = '#3f6d8e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 10, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5b93b5';
    ctx.beginPath();
    ctx.ellipse(-2, -2, 20, 8, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.ellipse(-16, -4, 7, 5, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer(ctx, p, game) {
  ctx.save();
  ctx.translate(p.x, p.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const bob = p.moving ? Math.sin(p.walkPhase) * 2 : 0;
  const blink = p.hurtTimer > 0 && Math.floor(game.time * 14) % 2 === 0;

  // Cloak body.
  ctx.fillStyle = blink ? '#ff6b5e' : '#7a4a2b';
  ctx.beginPath();
  ctx.arc(0, bob * 0.4, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = blink ? '#ff8a7a' : '#a06a3f';
  ctx.beginPath();
  ctx.arc(0, bob * 0.4, 15, Math.PI * 0.15, Math.PI * 0.85);
  ctx.fill();
  // Hooded head.
  ctx.fillStyle = '#5d3a22';
  ctx.beginPath();
  ctx.arc(0, -4 + bob * 0.4, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c89b';
  ctx.beginPath();
  ctx.arc(Math.cos(p.facing) * 3, -4 + bob * 0.4 + Math.sin(p.facing) * 3, 6.5, 0, Math.PI * 2);
  ctx.fill();
  // Eyes look where the player aims.
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(Math.cos(p.facing) * 4.5 - 2, -5 + bob * 0.4 + Math.sin(p.facing) * 4.5, 1.3, 0, Math.PI * 2);
  ctx.arc(Math.cos(p.facing) * 4.5 + 2, -5 + bob * 0.4 + Math.sin(p.facing) * 4.5, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Hatchet, swung on an arc when attacking.
  const swing = p.swingAnim > 0 ? Math.sin(p.swingAnim * Math.PI) : 0;
  const armAngle = p.facing + (swing ? -0.9 + swing * 1.8 : 0.5);
  const hx = Math.cos(armAngle) * 20;
  const hy = Math.sin(armAngle) * 20 + bob * 0.4;
  ctx.strokeStyle = '#6b4a2b';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(Math.cos(p.facing) * 10, Math.sin(p.facing) * 10);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = '#c8ccd4';
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(armAngle + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.lineTo(7, 0);
  ctx.lineTo(4, -9);
  ctx.lineTo(-4, -9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Torch glow in hand.
  if (p.torch) {
    ctx.fillStyle = COLORS.fireCore;
    ctx.beginPath();
    ctx.arc(Math.cos(p.facing + 2.4) * 16, Math.sin(p.facing + 2.4) * 16 - 4, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Swing arc flash.
  if (swing > 0.4) {
    ctx.strokeStyle = `rgba(255,255,255,${(swing - 0.4) * 0.9})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, p.facing - 0.9, p.facing + 0.9);
    ctx.stroke();
  }
  ctx.restore();

  // Health bar above the player when hurt.
  if (p.health < p.maxHealth && !p.dead) {
    drawBar(ctx, p.x - 18, p.y - 34, 36, 5, p.health / PLAYER.maxHealth, '#e05252');
  }
}

function drawWolf(ctx, w, game) {
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const run = Math.sin(w.walkPhase) * 3;
  const blink = w.hurtTimer > 0 && Math.floor(game.time * 14) % 2 === 0;
  // Body.
  ctx.fillStyle = blink ? '#8a5a5a' : COLORS.wolf;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  // Head toward the player.
  const dx = game.player.x - w.x;
  const dy = game.player.y - w.y;
  const ang = Math.atan2(dy, dx);
  const hx = Math.cos(ang) * 16;
  const hy = Math.sin(ang) * 16;
  ctx.beginPath();
  ctx.arc(hx, hy, 9, 0, Math.PI * 2);
  ctx.fill();
  // Ears.
  ctx.beginPath();
  ctx.moveTo(hx - 6, hy - 6);
  ctx.lineTo(hx - 9, hy - 13);
  ctx.lineTo(hx - 2, hy - 8);
  ctx.moveTo(hx + 6, hy - 6);
  ctx.lineTo(hx + 9, hy - 13);
  ctx.lineTo(hx + 2, hy - 8);
  ctx.fill();
  // Snout.
  ctx.fillStyle = '#33333f';
  ctx.beginPath();
  ctx.arc(hx + Math.cos(ang) * 7, hy + Math.sin(ang) * 7, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // Glowing eyes.
  ctx.fillStyle = COLORS.wolfEye;
  ctx.beginPath();
  ctx.arc(hx + Math.cos(ang - 0.5) * 5, hy + Math.sin(ang - 0.5) * 5, 1.8, 0, Math.PI * 2);
  ctx.arc(hx + Math.cos(ang + 0.5) * 5, hy + Math.sin(ang + 0.5) * 5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#3a3a46';
  ctx.lineWidth = 3;
  for (const [lx, ly] of [[-10, 6], [10, 6], [-10, -6], [10, -6]]) {
    ctx.beginPath();
    ctx.moveTo(lx, ly - 2);
    ctx.lineTo(lx + (ly > 0 ? run : -run) * 0.6, ly + 6);
    ctx.stroke();
  }
  // Tail.
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.quadraticCurveTo(-24, -4 + run * 0.5, -26, -8);
  ctx.stroke();
  ctx.restore();

  if (w.hp < w.maxHp) {
    drawBar(ctx, w.x - 16, w.y - 30, 32, 4, w.hp / w.maxHp, '#ffb020');
  }
}

function drawBuildGhost(ctx, game) {
  const { mouse } = game.input;
  const recipe = RECIPES.find((r) => r.id === game.buildMode);
  if (!recipe) return;
  const x = mouse.worldX;
  const y = mouse.worldY;
  const ok = game.canBuildAt(recipe, x, y);
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.strokeStyle = ok ? '#7dff8a' : '#ff5a5a';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(x, y, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = ok ? 'rgba(125,255,138,0.25)' : 'rgba(255,90,90,0.25)';
  ctx.beginPath();
  ctx.arc(x, y, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const costText = Object.entries(recipe.cost).map(([k, v]) => `${v} ${ITEM_LABEL[k]}`).join(' + ');
  ctx.fillText(`${recipe.name} — ${costText}`, x, y - 34);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Click to build · Esc to cancel', x, y + 44);
  ctx.restore();
}

// ---- HUD ----

function drawHud(ctx, game, view, light) {
  const { player, width } = { player: game.player, width: view.width };
  const pad = 16;

  // Top-left: vitals.
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(pad - 6, pad - 6, 218, 124);
  ctx.fillStyle = '#ffb3ab';
  ctx.fillText('♥ HEALTH', pad, pad + 10);
  drawBar(ctx, pad, pad + 16, 200, 12, player.health / 100, '#e05252');
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText('🍖 HUNGER', pad, pad + 44);
  drawBar(ctx, pad, pad + 50, 200, 12, player.hunger / 100, '#e8a33d');
  ctx.fillStyle = '#bfe3ff';
  ctx.fillText('⚡ STAMINA', pad, pad + 78);
  drawBar(ctx, pad, pad + 84, 200, 12, player.stamina / 100, '#4f9de0');
  // Warmth: its own line under the bars.
  const cold = light.label === 'Night' && player.warmth < 50;
  ctx.fillStyle = cold ? '#9fd8ff' : '#ffb37a';
  ctx.fillText(
    cold ? `❄ COLD — find firelight (${Math.round(player.warmth)}°)` : `🔥 Warmth ${Math.round(player.warmth)}°`,
    pad,
    pad + 114,
  );

  // Top-centre: day + time dial.
  const dialX = width / 2;
  const dialY = pad + 26;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.arc(dialX, dialY, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(dialX, dialY, 26, -Math.PI / 2, -Math.PI / 2 + (game.timeOfDay / DAY.length) * Math.PI * 2);
  ctx.stroke();
  // Sun / moon marker on the dial.
  const dialAngle = -Math.PI / 2 + (game.timeOfDay / DAY.length) * Math.PI * 2;
  const mx = dialX + Math.cos(dialAngle) * 26;
  const my = dialY + Math.sin(dialAngle) * 26;
  ctx.fillStyle = light.label === 'Night' ? '#e8ecff' : '#ffd23f';
  ctx.beginPath();
  ctx.arc(mx, my, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Day ${game.day}`, dialX, dialY + 48);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(light.label, dialX, dialY + 64);

  // Top-right: score + wolves left tonight.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(width - pad - 168, pad - 6, 174, 58);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`Score ${computeScore(player)}`, width - pad, pad + 16);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(
    light.label === 'Night' ? `🐺 Wolves tonight: ${game.wolvesLeft}` : `🌲 Gather by day — survive the night`,
    width - pad,
    pad + 38,
  );

  // Bottom: inventory bar.
  const slotW = 64;
  const barW = INVENTORY_ORDER.length * slotW;
  const barX = (width - barW) / 2;
  const barY = view.height - 66;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(barX - 8, barY - 8, barW + 16, 62);
  ctx.textAlign = 'center';
  INVENTORY_ORDER.forEach((item, i) => {
    const x = barX + i * slotW + slotW / 2;
    const count = game.inventory[item] ?? 0;
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(itemIcon(item), x, barY + 22);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = count > 0 ? '#fff' : 'rgba(255,255,255,0.35)';
    ctx.fillText(`${count}`, x, barY + 42);
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(ITEM_LABEL[item], x, barY + 52);
  });

  // Build menu, bottom-right above the inventory.
  const menuX = width - pad - 210;
  const menuY = view.height - 190;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(menuX - 8, menuY - 8, 226, 112);
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('BUILD  (keys 1–4)', menuX, menuY + 10);
  ctx.font = '12px system-ui, sans-serif';
  RECIPES.forEach((r, i) => {
    const y = menuY + 30 + i * 20;
    const afford = game.canAfford(r);
    ctx.fillStyle = game.buildMode === r.id ? '#7dff8a' : afford ? '#fff' : 'rgba(255,255,255,0.45)';
    const costText = Object.entries(r.cost).map(([k, v]) => `${v} ${ITEM_LABEL[k]}`).join(' + ');
    ctx.fillText(`${r.key}  ${r.name} — ${costText}`, menuX, y);
  });

  // Context prompt, centre-bottom above the inventory.
  if (game.prompt) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px system-ui, sans-serif';
    const tw = ctx.measureText(game.prompt).width;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(width / 2 - tw / 2 - 12, view.height - 118, tw + 24, 28);
    ctx.fillStyle = '#fff';
    ctx.fillText(game.prompt, width / 2, view.height - 98);
  }

  // Toasts, top-centre under the dial.
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px system-ui, sans-serif';
  game.toasts.forEach((toast, i) => {
    ctx.globalAlpha = clamp(toast.life, 0, 1);
    ctx.fillStyle = '#fff';
    ctx.fillText(toast.text, width / 2, 108 + i * 20);
  });
  ctx.globalAlpha = 1;

  // Controls reminder, bottom-left.
  ctx.textAlign = 'left';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('WASD move · Click chop / mine / fight · E eat · C cook at fire · Shift sprint · P pause · M mute', pad, view.height - 12);
}

function itemIcon(item) {
  return {
    wood: '🪵',
    stone: '🪨',
    fiber: '🌾',
    berry: '🫐',
    mushroom: '🍄',
    rawMeat: '🥩',
    cookedMeat: '🍖',
    roastBerry: '🍡',
    pelt: '🦴',
  }[item] ?? '•';
}

function drawTitle(ctx, game, view) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(6, 10, 26, 0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('Emberfall Vale', width / 2, height / 2 - 120);
  ctx.fillStyle = '#ffb37a';
  ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText('a small survival game — gather by day, endure the night', width / 2, height / 2 - 88);
  ctx.fillStyle = '#fff';
  ctx.font = '16px system-ui, sans-serif';
  const lines = [
    'You are Wren, a wanderer in a wild vale. Chop wood, crack stone, pick berries.',
    'Raise a campfire before dark — its light is the only thing the gloomwolves fear.',
    'Cook what you catch, fence what you love, and see how many dawns you can meet.',
    '',
    'WASD / arrows — move      Mouse — aim, click to gather or fight',
    'E — eat      C — cook at a campfire      1–4 — build      Shift — sprint',
    'P — pause      M — mute',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 - 48 + i * 26));
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 3);
  ctx.globalAlpha = pulse;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#7dff8a';
  ctx.fillText('Click anywhere to begin', width / 2, height / 2 + 150);
  ctx.globalAlpha = 1;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('Original game, art and sounds — made for the make.fun survival bounty.', width / 2, height - 24);
}

function drawGameOver(ctx, game, view) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(10, 6, 16, 0.78)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff8a7a';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('The vale claims another', width / 2, height / 2 - 90);
  ctx.fillStyle = '#fff';
  ctx.font = '18px system-ui, sans-serif';
  const p = game.player;
  const lines = [
    `You survived ${p.daysSurvived} ${p.daysSurvived === 1 ? 'day' : 'days'} in Emberfall Vale.`,
    `Wolves slain: ${p.wolvesSlain}   ·   Things built: ${p.buildingsBuilt}   ·   Meals cooked: ${p.cooked}`,
    '',
    `Final score: ${computeScore(p)}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 - 40 + i * 28));
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 3);
  ctx.globalAlpha = pulse;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#7dff8a';
  ctx.fillText('Press R to wander again', width / 2, height / 2 + 90);
  ctx.globalAlpha = 1;
}

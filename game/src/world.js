// Emberfall Vale — the world itself.
// One job: build the island from a seed (terrain, pond, trees, rocks, bushes,
// mushrooms) and answer the questions the simulation asks about it:
// what is solid here, what can be gathered, where can things stand.

import { WORLD } from './config.js';

/** A gatherable node: a tree, a rock, a berry bush or a mushroom patch. */
function makeNode(kind, x, y, rng) {
  const base = { kind, x, y, hits: 0, shake: 0, sway: rng.range(0, Math.PI * 2) };
  if (kind === 'tree') return { ...base, radius: 20, hp: 3, size: rng.range(0.85, 1.25) };
  if (kind === 'rock') return { ...base, radius: 22, hp: 3, size: rng.range(0.8, 1.2) };
  if (kind === 'bush') return { ...base, radius: 17, hp: 1, size: rng.range(0.9, 1.2), berries: true, regrowIn: 0 };
  return { ...base, radius: 12, hp: 1, size: rng.range(0.8, 1.15) };
}

/** Build a fresh vale. `spawn` is the player's start point, kept clear. */
export function generateWorld(seed, rng) {
  const nodes = [];
  const { width, height, shore } = WORLD;

  // The pond: an ellipse in the north-east quarter, ringed by sand.
  const pond = { x: width * 0.72, y: height * 0.26, rx: 230, ry: 150 };

  function clearOf(x, y, minGap) {
    // Keep the spawn clearing and the pond's edge free of nodes.
    if (Math.hypot(x - width / 2, y - height / 2) < 190) return false;
    const px = (x - pond.x) / (pond.rx + 40);
    const py = (y - pond.y) / (pond.ry + 40);
    if (px * px + py * py < 1) return false;
    for (const n of nodes) {
      if (Math.hypot(n.x - x, n.y - y) < minGap) return false;
    }
    return true;
  }

  function scatter(kind, count, gap) {
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 40) {
      tries++;
      const x = rng.range(shore + 40, width - shore - 40);
      const y = rng.range(shore + 40, height - shore - 40);
      if (!clearOf(x, y, gap)) continue;
      nodes.push(makeNode(kind, x, y, rng));
      placed++;
    }
    return placed;
  }

  // Forest clumps read better than even scatter: plant groves, then fill in.
  const groves = [];
  for (let g = 0; g < 9; g++) {
    groves.push({
      x: rng.range(shore + 200, width - shore - 200),
      y: rng.range(shore + 200, height - shore - 200),
      r: rng.range(90, 190),
    });
  }
  let treeCount = 0;
  for (const grove of groves) {
    const n = rng.int(6, 11);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0, grove.r);
      const x = grove.x + Math.cos(a) * d;
      const y = grove.y + Math.sin(a) * d;
      if (x < shore + 40 || x > width - shore - 40 || y < shore + 40 || y > height - shore - 40) continue;
      if (!clearOf(x, y, 56)) continue;
      nodes.push(makeNode('tree', x, y, rng));
      treeCount++;
    }
  }
  scatter('tree', 34, 64);
  scatter('rock', 30, 90);
  scatter('bush', 26, 110);
  scatter('mushroom', 14, 90);

  // Decorative grass tufts and flowers, drawn but never collided with.
  const decor = [];
  for (let i = 0; i < 420; i++) {
    decor.push({
      x: rng.range(shore, width - shore),
      y: rng.range(shore, height - shore),
      kind: rng.chance(0.7) ? 'tuft' : 'flower',
      phase: rng.range(0, Math.PI * 2),
      hue: rng.pick(['#e8d44d', '#e87fb0', '#f2f2f2', '#d98a3d']),
    });
  }

  return {
    seed,
    width,
    height,
    shore,
    pond,
    nodes,
    decor,
    treeCount,
    /** Nodes sorted for drawing, back to front. */
    sortedNodes() {
      return [...nodes].sort((a, b) => a.y - b.y);
    },
    /** Is this point inside the pond? */
    inPond(x, y) {
      const px = (x - pond.x) / pond.rx;
      const py = (y - pond.y) / pond.ry;
      return px * px + py * py < 1;
    },
    /** Is this point on walkable ground (inside the shore, out of the pond)? */
    walkable(x, y) {
      if (x < shore || x > width - shore || y < shore || y > height - shore) return false;
      return !this.inPond(x, y);
    },
    /** The nearest gatherable node within `range` of a point, or null. */
    nearestNode(x, y, range) {
      let best = null;
      let bestD = range;
      for (const n of nodes) {
        if (n.kind === 'bush' && !n.berries) continue;
        const d = Math.hypot(n.x - x, n.y - y) - n.radius;
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      return best;
    },
    /** Push a circle out of solid nodes; returns true if it was overlapping. */
    resolveCollision(body) {
      let hit = false;
      for (const n of nodes) {
        if (n.kind === 'bush' || n.kind === 'mushroom') continue;
        const dx = body.x - n.x;
        const dy = body.y - n.y;
        const min = n.radius * 0.82 + body.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (min - d) / d;
          body.x += dx * push;
          body.y += dy * push;
          hit = true;
        }
      }
      return hit;
    },
    /** Remove a node that has been gathered out. */
    removeNode(node) {
      const i = nodes.indexOf(node);
      if (i >= 0) nodes.splice(i, 1);
    },
  };
}

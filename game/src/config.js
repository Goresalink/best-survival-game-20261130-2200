// Emberfall Vale — tuning, recipes and constants.
// One job: every number the game balances on lives here, so a tweak never
// means hunting through the simulation.

export const WORLD = {
  width: 2600,
  height: 1900,
  // A sandy shore ring frames the playable grass.
  shore: 70,
};

export const DAY = {
  // Seconds for one full day/night cycle.
  length: 150,
  dawn: 12, // 0..12   sunrise
  day: 78, // 12..90  full light
  dusk: 18, // 90..108 sunset
  night: 42, // 108..150 dark
};

export const PLAYER = {
  radius: 16,
  walkSpeed: 205,
  sprintSpeed: 300,
  sprintStaminaPerSec: 26,
  staminaRegenPerSec: 20,
  maxHealth: 100,
  maxHunger: 100,
  maxStamina: 100,
  maxWarmth: 100,
  // Hunger drains from full to empty in about four minutes of play.
  hungerPerSec: 0.42,
  starveDamagePerSec: 2.2,
  // Warmth drains on a cold night away from fire; freezing bites health.
  warmthDrainNightPerSec: 3.4,
  warmthRegenFirePerSec: 22,
  freezeDamagePerSec: 2.6,
  swingRange: 78,
  swingArc: 1.9, // radians, centred on the aim direction
  swingDamage: 12,
  swingCooldown: 0.34,
  gatherRange: 92,
  // Chopping / mining: hits needed to fell one node.
  hitsPerTree: 3,
  hitsPerRock: 3,
  hitsPerBush: 1,
};

export const WOLF = {
  radius: 15,
  hp: 30,
  speed: 178,
  // Wolves are a touch slower than a sprinting player, faster than walking.
  biteDamage: 9,
  biteCooldown: 1.1,
  // How many spawn each night, plus one per day already survived.
  basePerNight: 2,
  // Wolves will not step inside a lit campfire's glow.
  fireAvoidRadius: 150,
  attackRange: 30,
};

// What a node drops when it is gathered out.
export const YIELDS = {
  tree: { wood: 3, fiber: 1 },
  rock: { stone: 3 },
  bush: { berry: 2 },
  mushroom: { mushroom: 1 },
};

// Build menu: key, name, cost, what it does. Costs are checked in main.js.
export const RECIPES = [
  {
    key: '1',
    id: 'campfire',
    name: 'Campfire',
    cost: { wood: 5, stone: 3 },
    hint: 'Light + warmth. Cook food nearby (C). Wolves keep their distance.',
  },
  {
    key: '2',
    id: 'fence',
    name: 'Spike Fence',
    cost: { wood: 4 },
    hint: 'Hurts wolves that charge into it. Build a ring, sleep inside it.',
  },
  {
    key: '3',
    id: 'torch',
    name: 'Torch',
    cost: { wood: 2, fiber: 1 },
    hint: 'A small light that follows you. Warmth at arm\u2019s length.',
  },
  {
    key: '4',
    id: 'bedroll',
    name: 'Bedroll',
    cost: { fiber: 6, wood: 2 },
    hint: 'Sleep the night away (E nearby at night). Restores health.',
  },
];

// Cooking: what a raw item becomes at a campfire, and what eating restores.
export const FOOD = {
  berry: { hunger: 16, health: 0, label: 'Berry' },
  roastBerry: { hunger: 30, health: 4, label: 'Roast Berry' },
  mushroom: { hunger: 10, health: 0, label: 'Mushroom' },
  rawMeat: { hunger: 12, health: -5, label: 'Raw Meat' },
  cookedMeat: { hunger: 45, health: 8, label: 'Cooked Meat' },
};

export const COOKING = {
  berry: 'roastBerry',
  rawMeat: 'cookedMeat',
};

// Inventory slots shown in the bottom bar, in order.
export const INVENTORY_ORDER = ['wood', 'stone', 'fiber', 'berry', 'mushroom', 'rawMeat', 'cookedMeat', 'roastBerry', 'pelt'];
export const ITEM_LABEL = {
  wood: 'Wood',
  stone: 'Stone',
  fiber: 'Fiber',
  berry: 'Berry',
  mushroom: 'Mushroom',
  rawMeat: 'Raw Meat',
  cookedMeat: 'Cooked Meat',
  roastBerry: 'Roast Berry',
  pelt: 'Pelt',
};

// Scoring: surviving is the point; pelts and buildings are the proof.
export const SCORE = {
  perDay: 100,
  perPelt: 25,
  perBuilding: 15,
  perCook: 5,
};

export const COLORS = {
  grassA: '#5d8a48',
  grassB: '#527d3f',
  shore: '#c9b078',
  water: '#3f7d8c',
  waterDeep: '#2f6372',
  treeTrunk: '#6b4a2b',
  treeLeaf: '#2f6b2e',
  treeLeafLight: '#4a8a3c',
  rock: '#8d8d94',
  rockDark: '#6f6f77',
  berryBush: '#3c6e35',
  fireCore: '#ffd23f',
  fireMid: '#ff8c1a',
  fireEdge: '#e2481f',
  wolf: '#4a4a58',
  wolfEye: '#ffb020',
};

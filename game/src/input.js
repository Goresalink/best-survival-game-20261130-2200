// Emberfall Vale — keyboard and mouse.
// One job: turn DOM events into a plain, per-frame input state the game reads.

/** Track keys, mouse position (world space) and clicks for one canvas. */
export function createInput(canvas, toWorld) {
  const keys = new Set();
  const pressed = new Set(); // keys pressed since the last consume
  const mouse = { x: 0, y: 0, worldX: 0, worldY: 0, down: false, clicked: false };
  let clickedAt = null;

  const KEY_ALIASES = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  };

  function normalise(code) {
    if (code.startsWith('Key')) return code.slice(3).toLowerCase();
    if (code.startsWith('Digit')) return code.slice(5);
    return KEY_ALIASES[code] ?? code.toLowerCase();
  }

  window.addEventListener('keydown', (event) => {
    const key = normalise(event.code);
    if (['up', 'down', 'left', 'right', 'space'].includes(key)) event.preventDefault();
    if (!event.repeat) {
      keys.add(key);
      pressed.add(key);
    }
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(normalise(event.code));
  });
  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
  });

  function updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    const world = toWorld(mouse.x, mouse.y);
    mouse.worldX = world.x;
    mouse.worldY = world.y;
  }

  canvas.addEventListener('mousemove', updateMouse);
  canvas.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    updateMouse(event);
    mouse.down = true;
    mouse.clicked = true;
    clickedAt = { x: mouse.worldX, y: mouse.worldY };
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    keys,
    mouse,
    /** True while the named key is held. */
    down(key) {
      return keys.has(key);
    },
    /** True once for a key pressed since the last frame; call after reading. */
    wasPressed(key) {
      return pressed.has(key);
    },
    /** The world position of the latest click, once; null afterwards. */
    takeClick() {
      const at = clickedAt;
      clickedAt = null;
      mouse.clicked = false;
      return at;
    },
    /** Movement vector from WASD / arrows, normalised. */
    moveVector() {
      let x = 0;
      let y = 0;
      if (keys.has('a') || keys.has('left')) x -= 1;
      if (keys.has('d') || keys.has('right')) x += 1;
      if (keys.has('w') || keys.has('up')) y -= 1;
      if (keys.has('s') || keys.has('down')) y += 1;
      if (x !== 0 && y !== 0) {
        const inv = 1 / Math.hypot(x, y);
        x *= inv;
        y *= inv;
      }
      return { x, y };
    },
    /** Clear the per-frame pressed set; call once per frame after updates. */
    endFrame() {
      pressed.clear();
    },
  };
}

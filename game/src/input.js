// Keyboard + mouse state. DOM only; the world reads plain objects from it.
const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas, onFirstGesture) {
  const down = new Set();
  const pressed = new Set();
  const released = new Set();
  let click = null;
  let gestured = false;

  function gesture() {
    if (!gestured) { gestured = true; if (onFirstGesture) onFirstGesture(); }
  }

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
    gesture();
  });
  window.addEventListener('keyup', (e) => {
    down.delete(e.code);
    released.add(e.code);
  });
  window.addEventListener('blur', () => down.clear());
  canvas.addEventListener('mousedown', (e) => {
    gesture();
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * canvas.width;
    const y = ((e.clientY - r.top) / r.height) * canvas.height;
    click = { x, y };
  });

  return {
    /** Movement vector from WASD/arrows, normalized. */
    moveVec() {
      let x = 0, y = 0;
      for (const code of down) {
        const v = MOVE_KEYS[code];
        if (v) { x += v[0]; y += v[1]; }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    sprinting() {
      return down.has('ShiftLeft') || down.has('ShiftRight');
    },
    /** True while K/X is held (shot charge). */
    shooting() {
      return down.has('KeyK') || down.has('KeyX');
    },
    /** Edge-triggered actions since the last consume; clears them. */
    consume() {
      const out = {
        pass: pressed.has('Space'),
        shootRelease: released.has('KeyK') || released.has('KeyX'),
        switch: pressed.has('KeyQ'),
        pause: pressed.has('KeyP'),
        mute: pressed.has('KeyM'),
        restart: pressed.has('KeyR'),
        click,
      };
      pressed.clear();
      released.clear();
      click = null;
      return out;
    },
  };
}

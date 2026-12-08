// Ball physics — pure, no DOM. x/y on the ground, z is height above it.
export const BALL_RADIUS = 7;
const FRICTION = 0.9; // exponential decay per second while rolling
const GRAVITY = 900; // px/s^2 pulling z back down
const BOUNCE = 0.45; // vertical speed kept after a bounce
const REST_SPEED = 0.5; // below this the ball is at rest

export function createBall(x, y) {
  return { x, y, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, trail: [] };
}

export function ballSpeed(b) {
  return Math.hypot(b.vx, b.vy);
}

/** One physics step: integrate, ground friction, gravity, bounce. */
export function stepBall(b, dt) {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.z > 0 || b.vz > 0) {
    // Airborne: rise, fall, bounce.
    b.z += b.vz * dt;
    b.vz -= GRAVITY * dt;
    if (b.z <= 0) {
      b.z = 0;
      if (b.vz < -60) b.vz = -b.vz * BOUNCE;
      else b.vz = 0;
    }
  } else {
    // On the ground: roll with friction.
    b.z = 0;
    b.vz = 0;
    const decay = Math.exp(-FRICTION * dt);
    b.vx *= decay;
    b.vy *= decay;
    if (ballSpeed(b) < REST_SPEED) { b.vx = 0; b.vy = 0; }
  }
  // Longer trail so the ball reads at speed.
  b.trail.push({ x: b.x, y: b.y });
  if (b.trail.length > 12) b.trail.shift();
}

/** A shot toward (tx, ty): speed and height grow with power 0..1. */
export function shootBall(b, fx, fy, tx, ty, power) {
  const p = Math.max(0, Math.min(1, power));
  const dx = tx - fx, dy = ty - fy;
  const len = Math.hypot(dx, dy) || 1;
  const speed = 380 + 320 * p;
  b.x = fx; b.y = fy; b.z = 0;
  b.vx = (dx / len) * speed;
  b.vy = (dy / len) * speed;
  b.vz = 120 + 260 * p;
  b.owner = null;
}

/** A ground pass toward (tx, ty); factor scales the pace (tired legs pass weaker). */
export function passBall(b, fx, fy, tx, ty, factor) {
  const dx = tx - fx, dy = ty - fy;
  const len = Math.hypot(dx, dy) || 1;
  const speed = 380 * Math.max(0.5, Math.min(1.15, factor));
  b.x = fx; b.y = fy; b.z = 0;
  b.vx = (dx / len) * speed;
  b.vy = (dy / len) * speed;
  b.vz = 0;
  b.owner = null;
}

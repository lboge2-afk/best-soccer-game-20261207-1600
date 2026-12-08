// Players — movement, stamina, pass-target selection. Pure, no DOM.
import { PITCH, TEAMS } from './config.js';

export const BASE_SPEED = { GK: 140, DF: 150, MF: 155, FW: 155 };
const SPRINT_MULT = 1.35;
const SPRINT_DRAIN = 22; // stamina per second
const REST_REGEN = 10; // stamina per second
const TIRED_BELOW = 25;
const TIRED_FACTOR = 0.8;

export function createPlayer(teamKey, num, name, role, x, y) {
  return {
    team: teamKey, num, name, role, x, y,
    vx: 0, vy: 0, radius: 11,
    stamina: 100, speed: BASE_SPEED[role] || 150,
    hasBall: false, tackleCd: 0, dive: 0, stride: 0, targetX: x, targetY: y,
    slotX: x, slotY: y, // formation anchor — targets are computed from the slot, never from the last target
    wantTackle: false, wantPass: false, wantShoot: null, aiCd: 0, sprinting: false, passTo: null,
  };
}

/** 1 when fresh, lower when tired. */
export function staminaFactor(p) {
  return p.stamina < TIRED_BELOW ? TIRED_FACTOR : 1;
}

/** Move (dx, dy) as a unit-ish direction for dt seconds; sprint drains stamina. */
export function movePlayer(p, dx, dy, dt, sprinting) {
  const len = Math.hypot(dx, dy);
  if (len > 0) { dx /= len; dy /= len; }
  const sprint = sprinting && p.stamina > 0;
  const speed = p.speed * staminaFactor(p) * (sprint ? SPRINT_MULT : 1);
  p.x += dx * speed * dt;
  p.y += dy * speed * dt;
  // Record velocity and advance the stride phase, so the renderer can
  // animate the run; standing still clears both.
  p.vx = len > 0 ? dx * speed : 0;
  p.vy = len > 0 ? dy * speed : 0;
  if (len > 0) p.stride = (p.stride || 0) + (speed * dt / 14) * Math.PI;
  if (sprint) p.stamina = Math.max(0, p.stamina - SPRINT_DRAIN * dt);
  else p.stamina = Math.min(100, p.stamina + REST_REGEN * dt);
  p.x = Math.max(PITCH.x + p.radius, Math.min(PITCH.x + PITCH.w - p.radius, p.x));
  p.y = Math.max(PITCH.y + p.radius, Math.min(PITCH.y + PITCH.h - p.radius, p.y));
}

/**
 * Pick the best teammate to pass to: forward runs count most, then how open
 * the receiver is, minus the distance the ball must travel.
 */
export function bestPassTarget(carrier, teammates, opponents) {
  const dir = TEAMS[carrier.team].attackDir;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === carrier) continue;
    const forward = (mate.x - carrier.x) * dir;
    let open = 400;
    for (const opp of opponents) {
      open = Math.min(open, Math.hypot(mate.x - opp.x, mate.y - opp.y));
    }
    const dist = Math.hypot(mate.x - carrier.x, mate.y - carrier.y);
    const score = forward * 1.5 + open * 0.8 - dist * 0.3;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

export function nearestTo(players, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

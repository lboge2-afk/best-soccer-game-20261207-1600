// Opponent and teammate brains — sets each AI player's target and flags.
// Pure logic over the world state; world.js applies pass/shoot/tackle flags.
import { PITCH, GOAL, TEAMS } from './config.js';
import { nearestTo } from './players.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** How open the passing lane a->b is: the smallest perpendicular distance of
 *  any foe who stands AHEAD of the carrier on the pass line. A foe behind the
 *  carrier (the presser the carrier is shielding from) cannot intercept, so
 *  he must not block the lane — measuring foes against the raw segment made
 *  every lane read as blocked the moment a presser stood next to the carrier. */
export function laneClearance(a, b, foes) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  let best = Infinity;
  for (const f of foes) {
    const fx = f.x - a.x, fy = f.y - a.y;
    const along = fx * ux + fy * uy;
    if (along < 0 || along > len) continue;
    const perp = Math.abs(fx * uy - fy * ux);
    best = Math.min(best, perp);
  }
  return best;
}

/** Where a keeper stands: on his line, shaded toward the ball. */
function keeperSpot(p, ball) {
  const ownLine = p.team === 'home' ? PITCH.x + 16 : PITCH.x + PITCH.w - 16;
  const y = 320 + (ball.y - 320) * 0.35;
  return { x: ownLine, y: clamp(y, GOAL.mouthTop + 10, GOAL.mouthBottom - 10) };
}

/** Keeper dive: sprint to where a fast ball will cross the line. Returns true while diving. */
function keeperDive(world, gk) {
  const ball = world.ball;
  gk.dive = 0; // reset every frame; set below only while actually diving
  if (ball.owner || ball.z >= 14) return false;
  const towardGoal = gk.team === 'home' ? ball.vx < -300 : ball.vx > 300;
  if (!towardGoal) return false;
  const goalX = gk.team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
  const dist = Math.abs(ball.x - goalX);
  if (dist > 300) return false;
  const t = dist / Math.abs(ball.vx);
  const crossY = ball.y + ball.vy * t;
  if (crossY < GOAL.mouthTop - 10 || crossY > GOAL.mouthBottom + 10) return false;
  gk.speed = 300;
  gk.targetX = goalX + (gk.team === 'home' ? 14 : -14);
  gk.targetY = clamp(crossY, GOAL.mouthTop + 6, GOAL.mouthBottom - 6);
  gk.sprinting = true;
  gk.dive = crossY >= gk.y ? 1 : -1; // dive direction along the goal mouth
  return true;
}

function supportTarget(world, p) {
  // Formation slot, pulled toward the ball; push up when we have it, drop when we don't.
  // Anchored to the slot every frame — never to the last target, or the shape drifts
  // onto the ball and the team collapses into a blob.
  const ball = world.ball;
  const weHaveIt = ball.owner && ball.owner.team === p.team;
  const dir = TEAMS[p.team].attackDir;
  const push = weHaveIt ? (p.role === 'FW' || p.role === 'MF' ? 90 : 30) : -45;
  const tx = clamp(p.slotX + (ball.x - p.slotX) * 0.3 + push * dir, PITCH.x + 20, PITCH.x + PITCH.w - 20);
  const ty = clamp(p.slotY + (ball.y - p.slotY) * 0.3, PITCH.y + 20, PITCH.y + PITCH.h - 20);
  return { x: tx, y: ty };
}

function pressTarget(world, p) {
  const ball = world.ball;
  return { x: ball.x, y: ball.y };
}

export function stepAI(world, dt) {
  const ball = world.ball;
  const homeHasBall = ball.owner && ball.owner.team === 'home';
  const awayHasBall = ball.owner && ball.owner.team === 'away';

  // Home teammates (not the controlled one): support runs, track back when defending.
  for (const p of world.players.home) {
    if (p === world.controlled) continue;
    p.aiCd = Math.max(0, p.aiCd - dt);
    if (p.role === 'GK') {
      if (!keeperDive(world, p)) {
        p.speed = 140;
        const s = keeperSpot(p, ball);
        p.targetX = s.x; p.targetY = s.y; p.sprinting = false;
      }
      continue;
    }
    // Meet a pass: if this player is the intended receiver of a loose ball,
    // run to where the pass is going (its lead point), not back toward the
    // passer — running at the ball runs into the presser who forced the pass.
    if (!ball.owner && world.passTarget === p && world.passLine) {
      p.targetX = world.passLine.x1; p.targetY = world.passLine.y1;
      p.sprinting = true;
      continue;
    }
    const s = supportTarget(world, p);
    p.targetX = s.x; p.targetY = s.y;
    p.sprinting = false;
    // Nearest home outfielder to an away carrier presses and tackles.
    if (awayHasBall) {
      const carrier = ball.owner;
      const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
      const mates = world.players.home.filter((q) => q !== world.controlled && q.role !== 'GK');
      const nearest = nearestTo(mates, carrier.x, carrier.y);
      if (p === nearest && d < 220) {
        const t = pressTarget(world, p);
        p.targetX = t.x; p.targetY = t.y;
        p.sprinting = d < 160;
        if (d < 22) p.wantTackle = true;
      }
    }
  }

  // Away team.
  for (const p of world.players.away) {
    p.aiCd = Math.max(0, p.aiCd - dt);
    if (p.role === 'GK') {
      if (!keeperDive(world, p)) {
        p.speed = 140;
        const s = keeperSpot(p, ball);
        p.targetX = s.x; p.targetY = s.y; p.sprinting = false;
      }
      continue;
    }
    // Meet a pass: the intended receiver runs to where the pass is going
    // (its lead point), not back toward the passer — running at the ball
    // runs into the presser who forced the pass.
    if (!ball.owner && world.passTarget === p && world.passLine) {
      p.targetX = world.passLine.x1; p.targetY = world.passLine.y1;
      p.sprinting = true;
      continue;
    }
    if (awayHasBall && ball.owner === p) {
      // The carrier: dribble at the home goal when free; when pressed, shield
      // the ball — dribble AWAY from the presser and pass the moment a lane
      // opens to the most open nearby mate. Never force a forward pass through
      // the presser: that is how 28 of 30 away passes were lost to Gunawan.
      const gx = PITCH.x;
      const distGoal = Math.hypot(p.x - gx, p.y - 320);
      const presser = nearestTo(world.players.home, p.x, p.y);
      const pressD = presser ? Math.hypot(presser.x - p.x, presser.y - p.y) : 999;
      if (pressD < 70 && presser) {
        const dx = p.x - presser.x, dy = p.y - presser.y;
        const len = Math.hypot(dx, dy) || 1;
        p.targetX = clamp(p.x + (dx / len) * 140, PITCH.x + 40, PITCH.x + PITCH.w - 40);
        p.targetY = clamp(p.y + (dy / len) * 140, PITCH.y + 40, PITCH.y + PITCH.h - 40);
        // Walk, don't sprint, while shielding: at sprint speed the carrier
        // can never be caught (presser and carrier run the same pace), so
        // the chase never resolves and home never sees the ball.
        p.sprinting = false;
        if (p.aiCd <= 0) {
          const mates = world.players.away.filter((q) => q !== p && q.role !== 'GK');
          const foes = world.players.home;
          let pick = null;
          let pickScore = -Infinity;
          for (const m of mates) {
            const dist = Math.hypot(m.x - p.x, m.y - p.y);
            if (dist > 220) continue;
            if (laneClearance(p, m, foes) < 35) continue;
            const open = Math.min(...foes.map((f) => Math.hypot(m.x - f.x, m.y - f.y)));
            const score = open - dist * 0.3;
            if (score > pickScore) { pickScore = score; pick = m; }
          }
          if (pick) {
            p.passTo = pick;
            p.wantPass = true;
            p.aiCd = 0.9;
          }
        }
      } else {
        p.passTo = null;
        p.targetX = gx + 30;
        p.targetY = 320 + (p.y < 320 ? 40 : -40);
        p.sprinting = pressD > 60;
        if (p.aiCd <= 0 && distGoal < 270 && Math.abs(p.y - 320) < 150) {
          p.wantShoot = Math.max(0.5, Math.min(0.95, 1 - distGoal / 500));
          p.aiCd = 1.2;
        }
      }
      continue;
    }
    if (awayHasBall) {
      // Off-ball runners push upfield.
      const s = supportTarget(world, p);
      p.targetX = s.x; p.targetY = s.y;
      p.sprinting = false;
      continue;
    }
    if (homeHasBall) {
      // Press the carrier with the nearest two; the rest hold shape.
      const carrier = ball.owner;
      const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
      const mates = world.players.away.filter((q) => q.role !== 'GK');
      const sorted = [...mates].sort((a, b) => Math.hypot(a.x - carrier.x, a.y - carrier.y) - Math.hypot(b.x - carrier.x, b.y - carrier.y));
      if (sorted[0] === p || sorted[1] === p) {
        if (sorted[0] === p) {
          // Nearest presser hunts the ball.
          const t = pressTarget(world, p);
          p.targetX = t.x; p.targetY = t.y;
          p.sprinting = d < 170;
          if (d < 22) p.wantTackle = true;
        } else {
          // Second presser covers goal-side, so the two never stack on the ball.
          const gx = PITCH.x + PITCH.w;
          p.targetX = carrier.x + (gx - carrier.x) * 0.3;
          p.targetY = 320 + (carrier.y - 320) * 0.7;
          p.sprinting = false;
        }
      } else {
        const s = supportTarget(world, p);
        p.targetX = s.x; p.targetY = s.y;
        p.sprinting = false;
      }
      continue;
    }
    // Loose ball: nearest away player chases it.
    const mates = world.players.away.filter((q) => q.role !== 'GK');
    const nearest = nearestTo(mates, ball.x, ball.y);
    if (p === nearest) {
      p.targetX = ball.x; p.targetY = ball.y;
      p.sprinting = true;
    } else {
      const s = supportTarget(world, p);
      p.targetX = s.x; p.targetY = s.y;
      p.sprinting = false;
    }
  }
}

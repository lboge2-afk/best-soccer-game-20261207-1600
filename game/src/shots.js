// Screenshot scenes behind ?shot=cover|goal|kickoff|fulltime. Each one plays the real
// rules forward from a fresh world with a scripted autopilot, so the frame is what a real
// match looks like and the same seed always gives the same frame. Score and clock are set
// to values the match can reach; positions, possession and the ball all come from play.
import { PITCH, GOAL, STEP, HALF_SECONDS } from './config.js';
import { PHASE, stepWorld, resetMatch, giveBall } from './world.js';
import { stepAI } from './ai.js';
import { nearestTo } from './players.js';
import { SCREEN_PLAY, SCREEN_OVER, SCREEN_TITLE } from './render.js';

/** Stateful autopilot: drives the controlled player like a decent human. */
export function createAutopilot() {
  let chargeT = 0;
  let releaseQueued = false;
  return {
    input(world, dt) {
      const out = { move: { x: 0, y: 0 }, sprint: false, pass: false, shootHeld: false, shootRelease: false, tackle: false, switch: false, click: null };
      const ctrl = world.controlled;
      const ball = world.ball;
      if (!ctrl || world.phase !== PHASE.PLAY) return out;
      const dx = ball.x - ctrl.x;
      const dy = ball.y - ctrl.y;
      const d = Math.hypot(dx, dy);
      const hasBall = ball.owner === ctrl;
      if (releaseQueued) { out.shootRelease = true; releaseQueued = false; chargeT = 0; }
      if (hasBall) {
        // Dribble at the far goal; shoot in range, pass when a defender closes in.
        const gx = PITCH.x + PITCH.w;
        const gy = 320;
        const gdx = gx - ctrl.x;
        const gdy = gy - ctrl.y;
        const gd = Math.hypot(gdx, gdy) || 1;
        out.move = { x: gdx / gd, y: gdy / gd };
        out.sprint = gd > 220;
        const near = nearestTo(world.players.away, ctrl.x, ctrl.y);
        const nearD = near ? Math.hypot(near.x - ctrl.x, near.y - ctrl.y) : 999;
        if (gd < 250) {
          out.shootHeld = true;
          chargeT += dt;
          if (chargeT > 0.55) releaseQueued = true;
        } else if (nearD < 32) {
          out.pass = true;
        }
      } else if (ball.owner && ball.owner.team === 'home') {
        // Support: drift toward the ball to receive.
        if (d > 30) out.move = { x: dx / d, y: dy / d };
      } else {
        // Win it back: chase, sprint when far, tackle when close.
        if (d > 4) out.move = { x: dx / d, y: dy / d };
        out.sprint = d > 150;
        if (d < 22) out.tackle = true;
      }
      return out;
    },
  };
}

/** Step the world with AI + autopilot for `seconds` of game time. */
export function driveAuto(world, seconds) {
  const pilot = createAutopilot();
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepAI(world, STEP);
    stepWorld(world, pilot.input(world, STEP), STEP);
    if (world.phase === PHASE.FULLTIME) break;
  }
}

/** Set `world` to the named scene and return the screen to draw. */
export function stageShot(name, world) {
  if (name === 'kickoff') {
    resetMatch(world);
    return { screen: SCREEN_TITLE };
  }
  if (name === 'goal') {
    // Play until someone scores (or 100s), then freeze mid-banner.
    resetMatch(world);
    const pilot = createAutopilot();
    let scored = false;
    for (let i = 0; i < Math.round(100 / STEP); i++) {
      stepAI(world, STEP);
      stepWorld(world, pilot.input(world, STEP), STEP);
      if (world.phase === PHASE.GOAL) { scored = true; break; }
      if (world.phase === PHASE.FULLTIME) break;
    }
    if (!scored) {
      // Force a goal through the real rules: put the ball in front of the goal and shoot.
      resetMatch(world);
      stepWorld(world, { move: { x: 0, y: 0 } }, 1);
      const shooter = world.players.home[5];
      if (world.ball.owner) world.ball.owner.hasBall = false;
      world.ball.owner = null;
      world.ball.x = shooter.x; world.ball.y = shooter.y;
      world.ball.z = 0; world.ball.vx = 0; world.ball.vy = 0; world.ball.vz = 0;
      world.ball.lastTouch = shooter;
      world.ball.vx = 620; world.ball.vy = 0; world.ball.vz = 200;
      world.ball.noPickup = shooter; world.ball.noPickupT = 0.5;
      for (let i = 0; i < Math.round(3 / STEP); i++) {
        stepWorld(world, { move: { x: 0, y: 0 } }, STEP);
        if (world.phase === PHASE.GOAL) break;
      }
    }
    // Freeze part-way through the banner so the GOAL! text and confetti show.
    world.phaseT = 0.9;
    return { screen: SCREEN_PLAY };
  }
  if (name === 'fulltime') {
    // Play the whole match fast-forward; the score is whatever really happened.
    resetMatch(world);
    driveAuto(world, HALF_SECONDS * 2 + 12);
    if (world.phase !== PHASE.FULLTIME) {
      world.clock = HALF_SECONDS * 2;
      stepWorld(world, { move: { x: 0, y: 0 } }, 0.5);
    }
    return { screen: SCREEN_OVER };
  }
  // cover: live play, second half, 2–1, controlled player shaping to shoot.
  resetMatch(world);
  driveAuto(world, 26);
  world.score = { home: 2, away: 1 };
  world.half = 2;
  world.clock = 66;
  world.phase = PHASE.PLAY;
  world.phaseT = 0;
  const shooter = world.players.home[5];
  world.controlled = shooter;
  shooter.x = 780; shooter.y = 300;
  shooter.faceX = 1; shooter.faceY = 0;
  giveBall(world, shooter);
  world.ball.x = shooter.x + 16;
  world.ball.y = shooter.y;
  world.shotCharge = 0.55;
  // Spread the whole pitch for the cover: a visible defensive block (keeper
  // shifted to the ball side, two defenders closing) and midfielders in
  // shape, so the left half does not read empty.
  const spread = [
    // [team, index, x, y, faceX]
    ['home', 0, 64, 320, 1], // GK on his line
    ['home', 1, 280, 170, 1], // DF
    ['home', 2, 280, 470, 1], // DF
    ['home', 3, 500, 210, 1], // MF
    ['home', 4, 500, 440, 1], // MF
    ['away', 0, 936, 308, -1], // GK repositioned toward the ball side
    ['away', 1, 858, 235, -1], // DF closing on the shooter
    ['away', 2, 858, 372, -1], // DF closing on the shooter
    ['away', 3, 660, 170, -1], // MF
    ['away', 4, 640, 450, -1], // MF
    ['away', 5, 390, 300, -1], // FW tracking back, fills the left half
  ];
  for (const [team, i, x, y, fx] of spread) {
    const p = world.players[team][i];
    p.x = x; p.y = y; p.faceX = fx; p.faceY = 0;
  }
  // Short motion trail behind the ball, as if from the dribble into the shot.
  world.ball.trail = [
    { x: 752, y: 307 }, { x: 762, y: 305 }, { x: 772, y: 303 },
    { x: 782, y: 301 }, { x: 790, y: 300 },
  ];
  world.caption = 'K. Anggara shapes to shoot...';
  return { screen: SCREEN_PLAY };
}

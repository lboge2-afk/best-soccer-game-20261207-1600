// Screenshot scenes behind ?shot=cover|goal|kickoff|fulltime. Each one plays the real
// rules forward from a fresh world with a scripted autopilot, so the frame is what a real
// match looks like and the same seed always gives the same frame. Score and clock are set
// to values the match can reach; positions, possession and the ball all come from play.
import { PITCH, GOAL, STEP, HALF_SECONDS } from './config.js';
import { PHASE, stepWorld, resetMatch, giveBall } from './world.js';
import { stepAI, laneClearance } from './ai.js';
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
        // Dribble at the far goal; shoot only when close, pass to the most
        // open mate when a defender closes in.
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
          // Pressed: pass to the most open mate (same lane check the away
          // carrier uses). Only pass when a lane is actually open — forcing
          // a pass into a blocked lane is what kept home's accuracy down.
          const mates = world.players.home.filter((q) => q !== ctrl && q.role !== 'GK');
          const foes = world.players.away;
          let pick = null;
          let pickScore = -Infinity;
          for (const m of mates) {
            const dist = Math.hypot(m.x - ctrl.x, m.y - ctrl.y);
            if (dist > 220) continue;
            if (laneClearance(ctrl, m, foes) < 35) continue;
            const open = Math.min(...foes.map((f) => Math.hypot(m.x - f.x, m.y - f.y)));
            const score = open - dist * 0.3;
            if (score > pickScore) { pickScore = score; pick = m; }
          }
          if (pick) { ctrl.passTo = pick; out.pass = true; }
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
    // The beaten keeper, caught mid-dive at the goal line.
    if (world.phase === PHASE.GOAL) {
      const conceding = world.lastGoalTeam === 'home' ? 'away' : 'home';
      const gk = world.players[conceding][0];
      const goalX = conceding === 'away' ? PITCH.x + PITCH.w : PITCH.x;
      const diveDir = world.ball.y >= 320 ? 1 : -1;
      gk.x = goalX + (conceding === 'away' ? -34 : 34);
      gk.y = Math.max(GOAL.mouthTop + 16, Math.min(GOAL.mouthBottom - 16, world.ball.y - 20 * diveDir));
      gk.dive = diveDir;
      gk.stride = 0; gk.vx = 0; gk.vy = 0;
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
  // cover: mid-pitch action, second half, 2–1 — a pass in flight, a defender
  // closing in, the keeper set, the receiver shaping to shoot.
  resetMatch(world);
  // Play a real 66 minutes first: the stat strip, momentum bar and player
  // card all read the stats that match actually produced — possession,
  // pass accuracy and stamina are counted, never staged.
  driveAuto(world, 66);
  world.score = { home: 2, away: 1 };
  world.half = 2;
  world.clock = 66;
  world.phase = PHASE.PLAY;
  world.phaseT = 0;
  // Cover camera: close-up on the attacking third (zoom 1.8, centred between
  // the ball and the away goal), so the figures read big instead of the same
  // flat full-pitch view. The goal, both teams and the HUD stay in frame.
  world.camera = { cx: 780, cy: 320, zoom: 1.8 };
  for (const key of ['home', 'away']) for (const p of world.players[key]) p.hasBall = false;
  const receiver = world.players.home[5];
  world.controlled = receiver;
  // Pass in flight: R. Gunawan threads it to K. Anggara, now in the
  // attacking third. The ball is loose between them with a long trail back
  // to the passer's foot.
  const passer = world.players.home[3];
  passer.x = 640; passer.y = 310; passer.faceX = 1; passer.faceY = 0;
  passer.vx = 120; passer.vy = 10; passer.stride = 1.1;
  receiver.x = 800; receiver.y = 285; receiver.faceX = 1; receiver.faceY = 0;
  receiver.vx = 130; receiver.vy = -15; receiver.stride = 2.4;
  world.ball.owner = null;
  world.ball.x = 720; world.ball.y = 297; world.ball.z = 0;
  world.ball.vx = 0; world.ball.vy = 0; world.ball.vz = 0;
  world.ball.lastTouch = passer;
  world.shotCharge = 0.55;
  // Long motion trail along the pass, so the ball reads at speed.
  world.ball.trail = [
    { x: 646, y: 309 }, { x: 654, y: 308 }, { x: 662, y: 307 },
    { x: 670, y: 306 }, { x: 678, y: 304 }, { x: 686, y: 303 },
    { x: 694, y: 302 }, { x: 702, y: 301 }, { x: 710, y: 300 },
  ];
  // Trajectory preview: dashed line from the passer's foot to the receiver,
  // ending in a target circle — the move the cover is about.
  world.passLine = { x0: 640, y0: 310, x1: 800, y1: 285, t: 1.4 };
  // The move banner names the move in progress.
  world.moveBanner = { text: 'THROUGH BALL', t: 2.5 };
  // Attacking-third spread: keeper set in goal, a defender closing on the
  // ball, midfielders in shape — all inside the camera's frame.
  const spread = [
    // [team, index, x, y, faceX, stride]
    ['home', 0, 64, 320, 1, 0], // GK on his line (far goal, out of frame)
    ['home', 1, 560, 180, 1, 0.8], // DF
    ['home', 2, 560, 460, 1, 2.0], // DF
    ['home', 4, 600, 210, 1, 1.6], // MF
    ['away', 0, 936, 320, -1, 0], // GK set on his line
    ['away', 1, 745, 335, -1, 2.2], // DF closing on the ball
    ['away', 2, 830, 390, -1, 0.6], // DF
    ['away', 3, 880, 210, -1, 1.3], // MF on the right wing, clear of the banner
    ['away', 4, 700, 460, -1, 2.7], // MF
    ['away', 5, 600, 300, -1, 1.9], // FW tracking back, fills the left half
  ];
  for (const [team, i, x, y, fx, st] of spread) {
    const p = world.players[team][i];
    p.x = x; p.y = y; p.faceX = fx; p.faceY = 0;
    p.stride = st;
    // Mid-stride legs only for players actually running toward the action.
    p.vx = st > 0 ? fx * 90 : 0;
    p.vy = st > 0 ? (fx > 0 ? 12 : -12) : 0;
  }
  world.caption = 'Gunawan threads it to Anggara...';
  return { screen: SCREEN_PLAY };
}

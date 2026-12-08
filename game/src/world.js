// Match state machine — kickoff, play, goals, restarts, half/full-time. Pure, no DOM.
import { PITCH, GOAL, STEP, HALF_SECONDS, GOAL_BANNER_SECONDS, HALFTIME_SECONDS, RESTART_SECONDS, TEAMS, FORMATION, mulberry32 } from './config.js';
import { createBall, stepBall, shootBall, passBall, ballSpeed } from './ball.js';
import { createPlayer, movePlayer, staminaFactor, bestPassTarget, nearestTo, BASE_SPEED } from './players.js';

export const PHASE = { KICKOFF: 'kickoff', PLAY: 'play', GOAL: 'goal', HALFTIME: 'halftime', FULLTIME: 'fulltime' };
const KICKOFF_SECONDS = 0.6;
const CONTROL_RADIUS = 18;
const TACKLE_RADIUS = 22;
const PICKUP_SPEED = 420;

export function formationSpots(teamKey) {
  const dir = TEAMS[teamKey].attackDir;
  const spots = [];
  for (const def of TEAMS[teamKey].players) {
    let slot;
    if (def.role === 'GK') slot = FORMATION.GK;
    else if (def.role === 'DF') slot = FORMATION.DF[def.num === 2 || def.num === 8 ? 0 : 1];
    else if (def.role === 'MF') slot = FORMATION.MF[def.num === 4 || def.num === 10 ? 0 : 1];
    else slot = FORMATION.FW[0];
    // Away mirrors the shape: their goal is on the right.
    const x = dir === 1 ? slot[0] : PITCH.x + PITCH.w - (slot[0] - PITCH.x);
    spots.push({ ...def, x, y: slot[1] });
  }
  return spots;
}

export function createWorld(seed) {
  const world = {
    seed,
    rng: mulberry32(seed),
    phase: PHASE.KICKOFF,
    phaseT: 0,
    half: 1,
    clock: 0,
    score: { home: 0, away: 0 },
    scorers: [],
    players: { home: [], away: [] },
    ball: createBall(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2),
    controlled: null,
    shotCharge: 0,
    passTarget: null,
    lastGoalTeam: null,
    restart: null,
    crowdHeat: 0,
    confetti: [],
    caption: 'Kick-off — Monsoon Cup',
    paused: false,
    muted: false,
    events: [],
    // Match stats surfaced on the HUD — all counted from real play, never faked.
    stats: {
      passAtt: { home: 0, away: 0 },
      passCmp: { home: 0, away: 0 },
      possession: { home: 0, away: 0 }, // seconds the ball was owned
      tackles: { home: 0, away: 0 },
      shots: { home: 0, away: 0 },
      pendingPass: null, // { team, target, t } until the ball is won or goes out
      recent: [], // attacking actions { type, team, clock } for the momentum bar
    },
    moveBanner: null, // { text, t } — big move label, fades after a few seconds
    passLine: null, // { x0, y0, x1, y1, t } — trajectory preview of the last pass
  };
  for (const key of ['home', 'away']) {
    for (const s of formationSpots(key)) {
      world.players[key].push(createPlayer(key, s.num, s.name, s.role, s.x, s.y));
    }
  }
  resetKickoff(world, 'home');
  return world;
}

/** Place both teams in shape; the named team's forward takes the ball at centre. */
export function resetKickoff(world, teamKey) {
  for (const key of ['home', 'away']) {
    const spots = formationSpots(key);
    world.players[key].forEach((p, i) => {
      p.x = spots[i].x; p.y = spots[i].y;
      p.vx = 0; p.vy = 0;
      p.targetX = spots[i].x; p.targetY = spots[i].y;
      p.slotX = spots[i].x; p.slotY = spots[i].y;
      p.faceX = TEAMS[key].attackDir; p.faceY = 0;
      p.hasBall = false; p.tackleCd = 0; p.sprinting = false; p.wantTackle = false; p.dive = 0; p.stride = 0;
      p.wantPass = false; p.wantShoot = null; p.aiCd = 0; p.passTo = null;
      p.speed = BASE_SPEED[p.role] || 150;
    });
  }
  const kickoffTeam = world.players[teamKey];
  const taker = kickoffTeam.find((p) => p.role === 'FW');
  world.ball.x = PITCH.x + PITCH.w / 2;
  world.ball.y = PITCH.y + PITCH.h / 2;
  world.ball.z = 0; world.ball.vx = 0; world.ball.vy = 0; world.ball.vz = 0;
  world.ball.trail = [];
  giveBall(world, taker);
  world.controlled = nearestTo(world.players.home, world.ball.x, world.ball.y);
  world.shotCharge = 0;
  world.passTarget = null;
  world.restart = null;
  world.phase = PHASE.KICKOFF;
  world.phaseT = 0;
  world.caption = teamKey === 'home' ? 'Kick-off — Ombak FC to start' : 'Kick-off — Pelita Rovers to start';
}

export function giveBall(world, player) {
  if (world.ball.owner) world.ball.owner.hasBall = false;
  world.ball.owner = player;
  world.ball.ownerSince = world.clock;
  player.hasBall = true;
  world.ball.vx = 0; world.ball.vy = 0; world.ball.vz = 0; world.ball.z = 0;
  world.ball.noPickup = null; world.ball.noPickupT = 0;
}

export function clockMinute(world) {
  return Math.min(90, Math.floor(world.clock) + 1);
}

export function clockText(world) {
  return `${String(clockMinute(world)).padStart(2, '0')}'`;
}

export function halfText(world) {
  return world.half === 1 ? '1ST HALF' : '2ND HALF';
}

export function scoreText(world) {
  return `${world.score.home} – ${world.score.away}`;
}

/** Possession share (0..100) for `team` from owned-ball seconds; 50/50 before any. */
export function possessionPct(world, team) {
  const h = world.stats.possession.home;
  const a = world.stats.possession.away;
  const tot = h + a;
  if (tot <= 0) return 50;
  return team === 'home' ? Math.round((h / tot) * 100) : Math.round((a / tot) * 100);
}

/** Pass accuracy (0..100) for `team`; null before any attempt. */
export function passAccuracy(world, team) {
  const att = world.stats.passAtt[team];
  if (att <= 0) return null;
  return Math.round((world.stats.passCmp[team] / att) * 100);
}

/** Press level: defenders within 150px of the ball carrier (0..6). When the
 *  ball is loose, defenders within 150px of the ball itself press it. */
export function pressLevel(world) {
  const carrier = world.ball.owner;
  const cx = carrier ? carrier.x : world.ball.x;
  const cy = carrier ? carrier.y : world.ball.y;
  const team = carrier ? carrier.team : (world.ball.lastTouch ? world.ball.lastTouch.team : 'home');
  const foes = world.players[team === 'home' ? 'away' : 'home'];
  let n = 0;
  for (const p of foes) if (Math.hypot(p.x - cx, p.y - cy) < 150) n += 1;
  return n;
}

/** Momentum share (0..100) for home: weighted attacking actions in the last
 *  60 match-minutes (goal 3, shot 2, tackle 1); falls back to possession. */
export function momentumHome(world) {
  const now = world.clock;
  const w = { goal: 3, shot: 2, tackle: 1 };
  let h = 0, a = 0;
  for (const e of world.stats.recent) {
    if (now - e.clock > 60) continue;
    if (e.team === 'home') h += w[e.type] || 0; else a += w[e.type] || 0;
  }
  const tot = h + a;
  if (tot > 0) return Math.round((h / tot) * 100);
  return possessionPct(world, 'home');
}

function logRecent(world, type, team) {
  world.stats.recent.push({ type, team, clock: world.clock });
  if (world.stats.recent.length > 40) world.stats.recent.shift();
}

function spawnConfetti(world, x) {
  const colors = ['#ffd23f', '#0e7c7b', '#e8a13a', '#ff5d8f', '#f2f5f0'];
  for (let i = 0; i < 80; i++) {
    world.confetti.push({
      x: x + (world.rng() - 0.5) * 220,
      y: 60 + world.rng() * 120,
      vx: (world.rng() - 0.5) * 60,
      vy: 40 + world.rng() * 90,
      color: colors[i % colors.length],
      life: 2 + world.rng(),
      size: 3 + world.rng() * 4,
    });
  }
}

function doGoal(world, scoringTeam, scorer) {
  world.score[scoringTeam] += 1;
  world.lastGoalTeam = scoringTeam;
  world.scorers.push({ team: scoringTeam, name: scorer ? scorer.name : 'Unknown', minute: clockMinute(world) });
  world.phase = PHASE.GOAL;
  world.phaseT = 0;
  world.crowdHeat = 1;
  const gx = scoringTeam === 'home' ? PITCH.x + PITCH.w : PITCH.x;
  spawnConfetti(world, gx);
  world.caption = `GOAL! ${scorer ? scorer.name : 'Unknown'} scores!`;
  world.events.push({ type: 'goal', team: scoringTeam });
  logRecent(world, 'goal', scoringTeam);
  if (world.ball.owner) world.ball.owner.hasBall = false;
  world.ball.owner = null;
}

function startRestart(world, kind, team, x, y) {
  const taker = nearestTo(world.players[team], x, y);
  world.restart = { kind, team, x, y, t: RESTART_SECONDS, taker };
  world.stats.pendingPass = null; // a dead ball ends the pass, completed or not
  world.caption = kind === 'throwin' ? `Throw-in — ${TEAMS[team].name}` : kind === 'corner' ? `Corner — ${TEAMS[team].name}` : `Goal kick — ${TEAMS[team].name}`;
}

function doPass(world, carrier) {
  const mates = world.players[carrier.team].filter((p) => p !== carrier);
  const foes = world.players[carrier.team === 'home' ? 'away' : 'home'];
  // The AI may name the receiver (away carrier passing to an open mate);
  // otherwise pick the best target by the usual forward/open/distance score.
  const target = carrier.passTo && mates.includes(carrier.passTo) ? carrier.passTo : bestPassTarget(carrier, mates, foes);
  carrier.passTo = null;
  const leadX = target ? target.x + (target.x - carrier.x) * 0.15 : carrier.x + TEAMS[carrier.team].attackDir * 220;
  const leadY = target ? target.y + (target.y - carrier.y) * 0.15 : carrier.y;
  passBall(world.ball, carrier.x, carrier.y, leadX, leadY, staminaFactor(carrier));
  world.ball.lastTouch = carrier;
  world.ball.noPickup = carrier;
  world.ball.noPickupT = 0.3;
  world.passTarget = target;
  world.events.push({ type: 'kick' });
  // HUD stats: count the attempt, remember who should receive it, and show
  // the trajectory preview from the passer's foot to the lead point.
  world.stats.passAtt[carrier.team] += 1;
  world.stats.pendingPass = target ? { team: carrier.team, target, t: 2.5 } : null;
  world.passLine = { x0: carrier.x, y0: carrier.y, x1: leadX, y1: leadY, t: 1.4 };
  // A through ball: forward progress that splits at least one defender.
  if (target) {
    const dir = TEAMS[carrier.team].attackDir;
    const forward = (target.x - carrier.x) * dir;
    const splits = foes.some((f) => (f.x - carrier.x) * dir > 0 && (f.x - carrier.x) * dir < forward && Math.abs(f.y - carrier.y) < 90);
    if (forward > 120 && splits) world.moveBanner = { text: 'THROUGH BALL', t: 2.5 };
  }
}

function doShoot(world, shooter, power) {
  const dir = TEAMS[shooter.team].attackDir;
  const gx = dir === 1 ? PITCH.x + PITCH.w : PITCH.x;
  // Aim at the far post from where the shooter stands, with a little wobble.
  const farPost = shooter.y < PITCH.y + PITCH.h / 2 ? GOAL.mouthBottom - 14 : GOAL.mouthTop + 14;
  const aimY = farPost + (world.rng() - 0.5) * 16;
  shootBall(world.ball, shooter.x, shooter.y, gx, aimY, power);
  world.ball.lastTouch = shooter;
  world.ball.noPickup = shooter;
  world.ball.noPickupT = 0.5;
  world.events.push({ type: 'kick' });
  world.stats.shots[shooter.team] += 1;
  logRecent(world, 'shot', shooter.team);
}

function tryTackle(world, tackler) {
  if (tackler.tackleCd > 0) return false;
  // Protection after a tackle: the player who just won the ball gets a
  // moment to play it before he can be tackled back, otherwise the ball
  // ping-pongs between the tackler and the tackled player and possession
  // never actually changes hands.
  if (world.ball.noTackleT > 0) return false;
  const carrier = world.ball.owner;
  if (!carrier || carrier.team === tackler.team || world.ball.z >= 14) return false;
  if (Math.hypot(tackler.x - carrier.x, tackler.y - carrier.y) > TACKLE_RADIUS) return false;
  tackler.tackleCd = 0.8;
  giveBall(world, tackler);
  world.ball.noTackleT = 0.6;
  // Control follows the ball: if a home teammate wins it, he becomes the
  // controlled player so the autopilot (or the human) can play it out.
  // The keeper keeps his line — he never becomes the controlled player.
  if (tackler.team === 'home' && tackler.role !== 'GK') world.controlled = tackler;
  world.ball.vx = (world.rng() - 0.5) * 60;
  world.ball.vy = (world.rng() - 0.5) * 60;
  world.events.push({ type: 'tackle' });
  world.stats.tackles[tackler.team] += 1;
  logRecent(world, 'tackle', tackler.team);
  return true;
}

function checkBallOut(world) {
  const b = world.ball;
  if (b.owner) return;
  const inMouth = b.y > GOAL.mouthTop && b.y < GOAL.mouthBottom;
  if (b.x < PITCH.x) {
    if (inMouth && b.z < GOAL.crossbarZ) doGoal(world, 'away', b.lastTouch);
    else if (inMouth) startRestart(world, 'goalkick', 'home', PITCH.x + 90, PITCH.y + PITCH.h / 2);
    else startRestart(world, b.lastTouch && b.lastTouch.team === 'home' ? 'corner' : 'goalkick', b.lastTouch && b.lastTouch.team === 'home' ? 'away' : 'home', PITCH.x, b.y < PITCH.y + PITCH.h / 2 ? PITCH.y : PITCH.y + PITCH.h);
  } else if (b.x > PITCH.x + PITCH.w) {
    if (inMouth && b.z < GOAL.crossbarZ) doGoal(world, 'home', b.lastTouch);
    else if (inMouth) startRestart(world, 'goalkick', 'away', PITCH.x + PITCH.w - 90, PITCH.y + PITCH.h / 2);
    else startRestart(world, b.lastTouch && b.lastTouch.team === 'away' ? 'corner' : 'goalkick', b.lastTouch && b.lastTouch.team === 'away' ? 'home' : 'away', PITCH.x + PITCH.w, b.y < PITCH.y + PITCH.h / 2 ? PITCH.y : PITCH.y + PITCH.h);
  } else if (b.y < PITCH.y || b.y > PITCH.y + PITCH.h) {
    const other = b.lastTouch && b.lastTouch.team === 'home' ? 'away' : 'home';
    startRestart(world, 'throwin', other, Math.max(PITCH.x + 10, Math.min(PITCH.x + PITCH.w - 10, b.x)), b.y < PITCH.y ? PITCH.y + 4 : PITCH.y + PITCH.h - 4);
  }
}

function stepPlay(world, input, dt) {
  world.clock += dt;
  const ball = world.ball;
  const ctrl = world.controlled;

  // HUD timers + possession: the team owning the ball banks the seconds.
  if (ball.owner) world.stats.possession[ball.owner.team] += dt;
  if (world.moveBanner) { world.moveBanner.t -= dt; if (world.moveBanner.t <= 0) world.moveBanner = null; }
  if (world.passLine) { world.passLine.t -= dt; if (world.passLine.t <= 0) world.passLine = null; }
  if (world.stats.pendingPass) {
    world.stats.pendingPass.t -= dt;
    if (world.stats.pendingPass.t <= 0) world.stats.pendingPass = null;
  }

  // Controlled player movement.
  if (ctrl) {
    const mx = input.move ? input.move.x : 0;
    const my = input.move ? input.move.y : 0;
    if (mx !== 0 || my !== 0) { ctrl.faceX = mx; ctrl.faceY = my; }
    movePlayer(ctrl, mx, my, dt, !!(input.sprint && input.sprint));
    ctrl.tackleCd = Math.max(0, ctrl.tackleCd - dt);
  }

  // Everyone else drifts to their assigned target (AI sets better ones each frame).
  for (const key of ['home', 'away']) {
    for (const p of world.players[key]) {
      if (p === ctrl) continue;
      p.tackleCd = Math.max(0, p.tackleCd - dt);
      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) movePlayer(p, dx / d, dy / d, dt, !!p.sprinting);
      else { p.stamina = Math.min(100, p.stamina + 10 * dt); p.vx = 0; p.vy = 0; }
      if (p.wantTackle) { tryTackle(world, p); p.wantTackle = false; }
    }
  }

  // Shooting: hold to charge, release to shoot; K/X while defending tackles.
  const homeHasBall = ball.owner && ball.owner.team === 'home';
  if (input.shootHeld && homeHasBall) {
    world.shotCharge = Math.min(1, world.shotCharge + dt / 0.9);
  } else if (!input.shootHeld) {
    world.shotCharge = 0;
  }
  if (input.shootRelease) {
    if (homeHasBall && world.shotCharge > 0.05 && ctrl) doShoot(world, ctrl, world.shotCharge);
    else if (ctrl) tryTackle(world, ctrl);
    world.shotCharge = 0;
  }
  if (input.tackle && ctrl) tryTackle(world, ctrl);

  // Away carrier decisions (AI sets wantPass / wantShoot on the player).
  const awayOwner = ball.owner && ball.owner.team === 'away' ? ball.owner : null;
  if (awayOwner) {
    if (awayOwner.wantPass) { doPass(world, awayOwner); awayOwner.wantPass = false; }
    else if (awayOwner.wantShoot != null) { doShoot(world, awayOwner, awayOwner.wantShoot); awayOwner.wantShoot = null; }
  }

  // Passing.
  if (input.pass && ball.owner && ball.owner.team === 'home') doPass(world, ball.owner);
  if (input.click && ball.owner && ball.owner.team === 'home') {
    const mates = world.players.home.filter((p) => p !== ball.owner);
    const target = nearestTo(mates, input.click.x, input.click.y);
    if (target) {
      // Save the passer first: passBall clears ball.owner, so reading it after
      // would lose the last touch (and the goal scorer) for click passes.
      const passer = ball.owner;
      passBall(ball, passer.x, passer.y, target.x, target.y, staminaFactor(passer));
      ball.lastTouch = passer;
      ball.noPickup = passer;
      ball.noPickupT = 0.3;
      world.passTarget = target;
      world.events.push({ type: 'kick' });
      world.stats.passAtt.home += 1;
      world.stats.pendingPass = { team: 'home', target, t: 2.5 };
      world.passLine = { x0: passer.x, y0: passer.y, x1: target.x, y1: target.y, t: 1.4 };
    }
  }

  // Switching control.
  if (input.switch && ctrl) {
    const next = nearestTo(world.players.home.filter((p) => p !== ctrl), ball.x, ball.y);
    if (next) world.controlled = next;
  }

  // Ball: dribble with its owner, or roll free.
  if (ball.noTackleT > 0) ball.noTackleT -= dt;
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + (o.faceX || 0) * 16;
    ball.y = o.y + (o.faceY || 0) * 16;
    ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 12) ball.trail.shift();
  } else {
    if (ball.noPickupT > 0) ball.noPickupT -= dt;
    stepBall(ball, dt);
    // Pickup: anyone close, low ball, slow enough — or the keeper, who can catch a shot.
    // Nearest player wins, regardless of team — the loop used to check home
    // first, so contested balls always went home.
    const all = [...world.players.home, ...world.players.away];
    all.sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y));
    for (const p of all) {
      if (ball.noPickup === p && ball.noPickupT > 0) continue;
      if (ball.z >= 14) continue;
      if (ballSpeed(ball) >= PICKUP_SPEED && p.role !== 'GK') continue;
      if (Math.hypot(p.x - ball.x, p.y - ball.y) > CONTROL_RADIUS) continue;
      giveBall(world, p);
      // Control follows the ball on a home pickup too, so the new owner can
      // play it out instead of standing on it until he is tackled.
      if (p.team === 'home' && p.role !== 'GK') world.controlled = p;
      // Resolve the pending pass: a teammate receiving it completes it.
      if (world.stats.pendingPass) {
        if (p.team === world.stats.pendingPass.team) world.stats.passCmp[p.team] += 1;
        world.stats.pendingPass = null;
      }
      if (p.role === 'GK') world.events.push({ type: 'save' });
      break;
    }
    // Auto-switch control to the pass receiver as the ball arrives.
    if (world.passTarget && !ball.owner) {
      if (Math.hypot(world.passTarget.x - ball.x, world.passTarget.y - ball.y) < 45) {
        if (world.passTarget.team === 'home') world.controlled = world.passTarget;
        world.passTarget = null;
      }
    } else if (world.passTarget && ball.owner) {
      world.passTarget = null;
    }
    // If the other team takes the ball, control jumps to the nearest home player.
    if (ball.owner && ball.owner.team === 'away') {
      world.controlled = nearestTo(world.players.home, ball.x, ball.y);
    }
  }

  // Goals and restarts.
  checkBallOut(world);
  if (world.phase !== PHASE.PLAY) return;

  // Clock: half-time, then full-time.
  if (world.half === 1 && world.clock >= HALF_SECONDS) {
    world.phase = PHASE.HALFTIME;
    world.phaseT = 0;
    world.caption = `Half-time: ${TEAMS.home.name} ${world.score.home}–${world.score.away} ${TEAMS.away.name}`;
    world.events.push({ type: 'whistle' });
  } else if (world.half === 2 && world.clock >= HALF_SECONDS * 2) {
    world.phase = PHASE.FULLTIME;
    world.phaseT = 0;
    world.caption = `Full-time: ${TEAMS.home.name} ${world.score.home}–${world.score.away} ${TEAMS.away.name}`;
    world.events.push({ type: 'whistle' });
  }
}

function stepConfetti(world, dt) {
  for (const c of world.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 30 * dt;
    c.life -= dt;
  }
  world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < 640);
}

/** Start a brand-new match (score, clock, half all reset). */
export function resetMatch(world) {
  world.score = { home: 0, away: 0 };
  world.scorers = [];
  world.clock = 0;
  world.half = 1;
  world.crowdHeat = 0;
  world.confetti = [];
  // Match stats reset with the match (not at kickoffs or half-time).
  world.stats = {
    passAtt: { home: 0, away: 0 },
    passCmp: { home: 0, away: 0 },
    possession: { home: 0, away: 0 },
    tackles: { home: 0, away: 0 },
    shots: { home: 0, away: 0 },
    pendingPass: null,
    recent: [],
  };
  world.moveBanner = null;
  world.passLine = null;
  resetKickoff(world, 'home');
}

/** One fixed step. `input` is a plain object; AI fills player targets before this runs. */
export function stepWorld(world, input, dt) {
  world.events = [];
  if (world.paused) return;
  world.crowdHeat = Math.max(0, world.crowdHeat - dt * 0.25);
  stepConfetti(world, dt);

  if (world.restart) {
    const r = world.restart;
    r.t -= dt;
    // The taker runs to the ball while everyone else holds.
    if (r.taker) {
      const dx = r.x - r.taker.x;
      const dy = r.y - r.taker.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) movePlayer(r.taker, dx / d, dy / d, dt, false);
    }
    world.ball.x = r.x; world.ball.y = r.y;
    world.ball.z = 0; world.ball.vx = 0; world.ball.vy = 0; world.ball.vz = 0;
    if (r.t <= 0) {
      giveBall(world, r.taker || nearestTo(world.players[r.team], r.x, r.y));
      if (r.team === 'home') world.controlled = world.ball.owner;
      world.restart = null;
    }
    return;
  }

  switch (world.phase) {
    case PHASE.KICKOFF:
      world.phaseT += dt;
      if (world.phaseT >= KICKOFF_SECONDS) {
        world.phase = PHASE.PLAY;
        world.phaseT = 0;
        world.events.push({ type: 'whistle' });
      }
      break;
    case PHASE.GOAL:
      world.phaseT += dt;
      if (world.phaseT >= GOAL_BANNER_SECONDS) {
        resetKickoff(world, world.lastGoalTeam === 'home' ? 'away' : 'home');
      }
      break;
    case PHASE.HALFTIME:
      world.phaseT += dt;
      if (world.phaseT >= HALFTIME_SECONDS) {
        world.half = 2;
        resetKickoff(world, 'away');
      }
      break;
    case PHASE.FULLTIME:
      break;
    case PHASE.PLAY:
    default:
      stepPlay(world, input || {}, dt);
      break;
  }
}

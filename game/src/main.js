// Monsoon Cup — main loop: input, AI, world step, render, sound, shots, selftest.
import { CANVAS, STEP } from './config.js';
import { createWorld, stepWorld, resetMatch, PHASE } from './world.js';
import { stepAI } from './ai.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { drawWorld, createCrowd } from './render.js';
import { stageShot, driveAuto } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || (Date.now() % 2147483647));
const shotMode = params.get('shot');
const selftestMode = params.get('selftest');

const canvas = document.getElementById('game');
canvas.width = CANVAS.width;
canvas.height = CANVAS.height;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const world = createWorld(seed);
const crowd = createCrowd(seed);
const audio = createAudio();
const input = createInput(canvas, () => audio.ensure());

function drainEvents() {
  for (const e of world.events) {
    if (e.type === 'kick') audio.kick();
    else if (e.type === 'goal') audio.cheer();
    else if (e.type === 'whistle') audio.whistle(world.phase === PHASE.FULLTIME || world.phase === PHASE.HALFTIME);
    else if (e.type === 'tackle') audio.tackle();
    else if (e.type === 'save') audio.save();
  }
}

function describeScore() {
  return `Ombak FC ${world.score.home}, Pelita Rovers ${world.score.away}, minute ${Math.floor(world.clock) + 1}`;
}

// --- Screenshot staging: play the real rules forward, then freeze the frame. ---
if (shotMode) {
  stageShot(shotMode, world);
  drawWorld(ctx, world, crowd, 1.2);
  statusEl.textContent = `Monsoon Cup screenshot: ${shotMode}. ${describeScore()}.`;
  window.__shotReady = true;
}

// --- Browser selftest: ?selftest=1 runs scripted checks and reports in the title. ---
async function runSelftest() {
  const results = [];
  const check = (name, cond) => results.push([name, !!cond]);
  try {
    check('world creates two teams of six', world.players.home.length === 6 && world.players.away.length === 6);
    check('ball starts at centre', world.ball.x === 512 && world.ball.y === 320);
    // Play 30 seconds of autopilot football; nothing throws, clock advances.
    driveAuto(world, 30);
    check('clock advances in play', world.clock > 20);
    check('ball stays roughly on the pitch', world.ball.x > 0 && world.ball.x < 1024 && world.ball.y > 0 && world.ball.y < 640);
    // A forced shot rises (placed in open space, away from the keepers).
    if (world.phase !== PHASE.PLAY) { resetMatch(world); stepWorld(world, { move: { x: 0, y: 0 } }, 1); }
    if (world.ball.owner) world.ball.owner.hasBall = false;
    world.ball.owner = null;
    world.ball.x = 700; world.ball.y = 320;
    world.ball.vx = 500; world.ball.vy = 0; world.ball.vz = 250;
    let maxZ = 0;
    for (let i = 0; i < 120; i++) {
      stepWorld(world, { move: { x: 0, y: 0 } }, STEP);
      maxZ = Math.max(maxZ, world.ball.z);
      if (world.phase !== PHASE.PLAY) break;
    }
    check('a shot visibly rises', maxZ > 15);
    // A goal can be scored through the real rules.
    const w2 = createWorld(7);
    stepWorld(w2, { move: { x: 0, y: 0 } }, 1);
    w2.ball.owner = null;
    w2.ball.x = 940; w2.ball.y = 280; w2.ball.vx = 600; w2.ball.vy = 0; w2.ball.vz = 0; w2.ball.z = 0;
    w2.ball.lastTouch = w2.players.home[5];
    for (let i = 0; i < 30; i++) {
      stepWorld(w2, { move: { x: 0, y: 0 } }, STEP);
      if (w2.phase === PHASE.GOAL) break;
    }
    check('a ball in the mouth scores', w2.score.home === 1 && w2.phase === PHASE.GOAL);
    // A match can end.
    const w3 = createWorld(8);
    driveAuto(w3, 200);
    check('a full match reaches full-time', w3.phase === PHASE.FULLTIME);
    // Rendering does not throw.
    drawWorld(ctx, world, crowd, 2);
    check('render completes', true);
    check('audio constructs', !!audio);
  } catch (err) {
    results.push(['no exception: ' + err.message, false]);
  }
  const failed = results.filter((r) => !r[1]);
  const passed = results.length - failed.length;
  document.title = failed.length === 0 ? `SELFTEST PASS (${passed} checks)` : `SELFTEST FAIL (${failed.length}/${results.length}): ${failed.map((f) => f[0]).join('; ')}`;
  statusEl.textContent = document.title;
  window.__selftestDone = true;
  window.__selftestFailed = failed.map((f) => f[0]);
}

if (selftestMode) {
  runSelftest();
}

// --- Live game loop (fixed timestep). ---
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shotMode && !selftestMode) {
    const edges = input.consume();
    if (edges.pause) world.paused = !world.paused;
    if (edges.mute) { world.muted = !world.muted; audio.setMuted(world.muted); }
    if (edges.restart) resetMatch(world);
    if (!world.paused) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 5) {
        const wi = {
          move: input.moveVec(),
          sprint: input.sprinting(),
          shootHeld: input.shooting(),
          shootRelease: n === 0 ? edges.shootRelease : false,
          pass: n === 0 ? edges.pass : false,
          tackle: false,
          switch: n === 0 ? edges.switch : false,
          click: n === 0 ? edges.click : null,
        };
        stepAI(world, STEP);
        stepWorld(world, wi, STEP);
        drainEvents();
        acc -= STEP;
        n += 1;
      }
      if (n === 5) acc = 0;
      statusEl.textContent = `Monsoon Cup. ${describeScore()}.`;
    }
  }
  drawWorld(ctx, world, crowd, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// TDD: match stats — possession, pass accuracy, press level, momentum.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, possessionPct, passAccuracy, pressLevel, momentumHome } from '../game/src/world.js';
import { stepAI } from '../game/src/ai.js';
import { driveAuto } from '../game/src/shots.js';

test('possession and pass accuracy accumulate from real play', () => {
  const w = createWorld(3);
  driveAuto(w, 20);
  const tot = w.stats.possession.home + w.stats.possession.away;
  assert.ok(tot > 0, 'owned-ball seconds must accumulate');
  assert.equal(possessionPct(w, 'home') + possessionPct(w, 'away'), 100);
  const acc = passAccuracy(w, 'home');
  assert.ok(acc === null || (acc >= 0 && acc <= 100), `accuracy must be null or 0..100, got ${acc}`);
});

test('a pass counts as an attempt, sets a trajectory, and resolves when received', () => {
  const w = createWorld(5);
  stepWorld(w, { move: { x: 0, y: 0 } }, 1); // kickoff -> play
  const carrier = w.ball.owner;
  assert.ok(carrier, 'someone must own the ball after kickoff');
  stepWorld(w, { pass: true, move: { x: 0, y: 0 } }, 1 / 60);
  assert.equal(w.stats.passAtt[carrier.team], 1, 'pass attempt must be counted');
  assert.ok(w.passLine, 'a trajectory preview must be set on a pass');
  // Let the ball roll to its target (or go out) — the pending pass must resolve.
  for (let i = 0; i < 180; i++) {
    stepAI(w, 1 / 60);
    stepWorld(w, { move: { x: 0, y: 0 } }, 1 / 60);
    if (w.stats.pendingPass === null) break;
  }
  assert.equal(w.stats.pendingPass, null, 'the pending pass must resolve');
});

test('press level counts defenders near the carrier; momentum stays in range', () => {
  const w = createWorld(9);
  driveAuto(w, 10);
  const press = pressLevel(w);
  assert.ok(press >= 0 && press <= 6, `press must be 0..6, got ${press}`);
  const m = momentumHome(w);
  assert.ok(m >= 0 && m <= 100, `momentum must be 0..100, got ${m}`);
});

test('press counts defenders near a loose ball too, not only a carrier', () => {
  const w = createWorld(11);
  // Loose ball with an away defender standing on it and home last to touch.
  w.ball.owner = null;
  w.ball.x = 500; w.ball.y = 320;
  w.ball.lastTouch = w.players.home[3];
  const foe = w.players.away[1];
  foe.x = 520; foe.y = 330;
  assert.ok(pressLevel(w) >= 1, `press must count a defender on the loose ball, got ${pressLevel(w)}`);
});

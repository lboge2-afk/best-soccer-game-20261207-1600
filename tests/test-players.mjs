// TDD: players — movement, stamina, pass-target selection.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, movePlayer, staminaFactor, bestPassTarget, nearestTo } from '../game/src/players.js';

test('a running player advances its stride and records velocity; a stopped player does not', () => {
  const p = createPlayer('home', 6, 'K. Anggara', 'FW', 500, 320);
  assert.equal(p.stride, 0);
  movePlayer(p, 1, 0, 0.5, false);
  assert.ok(p.stride > 0, `stride must advance while running, got ${p.stride}`);
  assert.ok(p.vx > 0, 'velocity must be recorded while running');
  const s = p.stride;
  movePlayer(p, 0, 0, 0.5, false);
  assert.equal(p.stride, s, 'stride must not advance while standing');
  assert.equal(p.vx, 0, 'velocity must clear while standing');
});

test('sprinting drains stamina and resting restores it', () => {
  const p = createPlayer('home', 6, 'K. Anggara', 'FW', 500, 320);
  assert.equal(p.stamina, 100);
  movePlayer(p, 1, 0, 1, true);
  assert.ok(p.stamina < 100, `sprint must drain stamina, got ${p.stamina}`);
  const drained = p.stamina;
  movePlayer(p, 0, 0, 1, false);
  assert.ok(p.stamina > drained, 'rest must restore stamina');
});

test('a tired player runs slower and passes weaker', () => {
  const fresh = createPlayer('home', 6, 'K. Anggara', 'FW', 500, 320);
  const tired = createPlayer('home', 6, 'K. Anggara', 'FW', 500, 320);
  tired.stamina = 10;
  assert.equal(staminaFactor(fresh), 1);
  assert.ok(staminaFactor(tired) < 1, 'tired factor below 1');
  const x0 = fresh.x;
  movePlayer(fresh, 1, 0, 1, false);
  movePlayer(tired, 1, 0, 1, false);
  assert.ok(fresh.x - x0 > tired.x - x0, 'tired player covers less ground');
});

test('a player cannot move past the pitch bounds', () => {
  const p = createPlayer('home', 6, 'K. Anggara', 'FW', 500, 320);
  movePlayer(p, -1, 0, 30, false);
  assert.ok(p.x >= 36 + 11, `clamped to left touchline, x=${p.x}`);
  movePlayer(p, 0, -1, 30, false);
  assert.ok(p.y >= 52 + 11, `clamped to top touchline, y=${p.y}`);
});

test('bestPassTarget prefers the open forward teammate over a marked backward one', () => {
  // Home attacks right (+x). Carrier at (400, 320).
  const carrier = createPlayer('home', 6, 'K. Anggara', 'FW', 400, 320);
  const forwardOpen = createPlayer('home', 5, 'S. Mahesa', 'MF', 650, 200);
  const backward = createPlayer('home', 2, 'B. Santoso', 'DF', 250, 320);
  const marked = createPlayer('home', 4, 'R. Gunawan', 'MF', 620, 330);
  const opponents = [
    createPlayer('away', 9, 'L. Kurnia', 'MF', 615, 328), // right on top of marked
  ];
  const pick = bestPassTarget(carrier, [forwardOpen, backward, marked], opponents);
  assert.equal(pick, forwardOpen, 'must pick the open forward runner');
});

test('bestPassTarget returns null when there is nobody to pass to', () => {
  const carrier = createPlayer('home', 6, 'K. Anggara', 'FW', 400, 320);
  assert.equal(bestPassTarget(carrier, [], []), null);
});

test('nearestTo returns the closest player', () => {
  const a = createPlayer('home', 2, 'B. Santoso', 'DF', 100, 100);
  const b = createPlayer('home', 4, 'R. Gunawan', 'MF', 300, 300);
  const c = createPlayer('home', 5, 'S. Mahesa', 'MF', 500, 320);
  assert.equal(nearestTo([a, b, c], 290, 290), b);
  assert.equal(nearestTo([], 0, 0), null);
});

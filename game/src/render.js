// All drawing — pitch, players, ball, crowd, scoreboard, banners. Canvas 2D only.
import { CANVAS, PITCH, GOAL, TEAMS, HOARDINGS, mulberry32 } from './config.js';
import { clockText, halfText, PHASE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

/** Precomputed crowd dots for the four stands (seeded, so every load looks the same). */
export function createCrowd(seed) {
  const rng = mulberry32(seed);
  const colors = ['#e8e4d8', '#d8d8d8', '#c94f4f', '#4f7ec9', '#e8a13a', '#7bc043', '#8a6fb8', '#e8b88a', '#3a3a44', '#f2f5f0'];
  const dots = [];
  const strip = (x0, x1, y0, y1, n) => {
    for (let i = 0; i < n; i++) {
      dots.push({ x: x0 + rng() * (x1 - x0), y: y0 + rng() * (y1 - y0), c: colors[Math.floor(rng() * colors.length)], r: 2 + rng() * 1.6, ph: rng() * Math.PI * 2 });
    }
  };
  strip(8, 1016, 4, 26, 340); // top stand
  strip(8, 1016, 614, 636, 340); // bottom stand
  strip(4, 28, 60, 580, 130); // left stand
  strip(996, 1020, 60, 580, 130); // right stand
  return dots;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx) {
  // Striped mowing bands, floodlit warm green — strong light/dark contrast
  // so the stripes read at thumbnail size.
  const bands = 8;
  const bw = PITCH.w / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3aa655' : '#247a36';
    ctx.fillRect(PITCH.x + i * bw, PITCH.y, bw + 1, PITCH.h);
  }
  // Soft floodlight glow at centre.
  const glow = ctx.createRadialGradient(512, 320, 60, 512, 320, 560);
  glow.addColorStop(0, 'rgba(255,244,200,0.10)');
  glow.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = glow;
  ctx.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  // Markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
  ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 70, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 3, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, goal areas, arcs, spots — both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const s = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + s * 120), PITCH.y + PITCH.h / 2 - 120, 120, 240);
    ctx.strokeRect(Math.min(x0, x0 + s * 54), PITCH.y + PITCH.h / 2 - 70, 54, 140);
    ctx.beginPath();
    ctx.arc(x0 + s * 120, PITCH.y + PITCH.h / 2, 70, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x0 + s * 84, PITCH.y + PITCH.h / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner arcs.
  for (const [cx, cy, a0, a1] of [
    [PITCH.x, PITCH.y, 0, Math.PI / 2],
    [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2, Math.PI],
    [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI, Math.PI * 1.5],
    [PITCH.x, PITCH.y + PITCH.h, Math.PI * 1.5, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 12, a0, a1);
    ctx.stroke();
  }
  // Corner flags.
  ctx.fillStyle = '#ffd23f';
  for (const [cx, cy] of [[PITCH.x, PITCH.y], [PITCH.x + PITCH.w, PITCH.y], [PITCH.x + PITCH.w, PITCH.y + PITCH.h], [PITCH.x, PITCH.y + PITCH.h]]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (cx < 512 ? 10 : -10), cy - 4);
    ctx.lineTo(cx + (cx < 512 ? 10 : -10), cy + 4);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGoal(ctx, side) {
  // side 0 = left, 1 = right. Net box outside the pitch line.
  const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.w;
  const y0 = GOAL.mouthTop;
  const h = GOAL.mouthBottom - GOAL.mouthTop;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x0, y0, GOAL.depth, h);
  // Dense crosshatch mesh so the net reads at thumbnail size.
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, GOAL.depth, h);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1;
  for (let gx = x0; gx <= x0 + GOAL.depth + 0.5; gx += 5.2) {
    ctx.beginPath();
    ctx.moveTo(gx, y0);
    ctx.lineTo(gx, y0 + h);
    ctx.stroke();
  }
  for (let gy = y0; gy <= y0 + h + 0.5; gy += 7) {
    ctx.beginPath();
    ctx.moveTo(x0, gy);
    ctx.lineTo(x0 + GOAL.depth, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  for (let d = -h; d <= GOAL.depth; d += 13) {
    ctx.beginPath();
    ctx.moveTo(x0 + d, y0);
    ctx.lineTo(x0 + d + h, y0 + h);
    ctx.stroke();
  }
  ctx.restore();
  // Posts.
  ctx.fillStyle = '#ffffff';
  for (const py of [GOAL.mouthTop, GOAL.mouthBottom]) {
    ctx.beginPath();
    ctx.arc(side === 0 ? PITCH.x : PITCH.x + PITCH.w, py, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCrowd(ctx, dots, heat, t) {
  for (const d of dots) {
    const bounce = heat > 0 ? Math.abs(Math.sin(t * 9 + d.ph + d.x * 0.012)) * heat * 6 : 0;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y - bounce, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHoardings(ctx) {
  const boards = HOARDINGS;
  const bw = PITCH.w / boards.length;
  const colors = ['#f2f5f0', '#e8a13a', '#0e7c7b', '#f2f5f0', '#e8a13a'];
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < boards.length; i++) {
    const x = PITCH.x + i * bw;
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(x + 1, 40, bw - 2, 11);
    ctx.fillStyle = i % 2 === 0 ? '#1c1c22' : '#1c1c22';
    ctx.fillText(boards[i], x + bw / 2, 46);
    ctx.fillStyle = colors[(i + 2) % colors.length];
    ctx.fillRect(x + 1, 589, bw - 2, 11);
    ctx.fillStyle = '#1c1c22';
    ctx.fillText(boards[(i + 2) % boards.length], x + bw / 2, 595);
  }
}

/** Darken a #rrggbb colour by factor f (0..1) — kit shading. */
function darken(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}

function drawPlayer(ctx, p, team, controlled, t) {
  const shirt = p.role === 'GK' ? team.keeperShirt : team.shirt;
  const shirtDark = p.role === 'GK' ? darken(shirt, 0.62) : team.shirtDark;
  const skin = '#e8b88a';
  const hair = '#241a12';
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 19, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled ring — sized to the figure, centred on its mass.
  if (p === controlled) {
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 2, 22 + Math.sin(t * 5) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Legs (socks, shirt colour) + boots.
  ctx.fillStyle = shirt;
  ctx.fillRect(p.x - 5.5, p.y + 9, 3.6, 7);
  ctx.fillRect(p.x + 1.9, p.y + 9, 3.6, 7);
  ctx.fillStyle = '#1c1c22';
  ctx.beginPath();
  ctx.ellipse(p.x - 3.7, p.y + 17, 3.4, 2.2, 0, 0, Math.PI * 2);
  ctx.ellipse(p.x + 3.7, p.y + 17, 3.4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shorts.
  ctx.fillStyle = team.shorts;
  roundRect(ctx, p.x - 7.5, p.y + 2, 15, 8, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(p.x - 0.5, p.y + 2, 1, 8);
  // Shirt — shaded: darker at the edges, lighter centre, so the kit reads.
  const grad = ctx.createLinearGradient(p.x - 9, 0, p.x + 9, 0);
  grad.addColorStop(0, shirtDark);
  grad.addColorStop(0.35, shirt);
  grad.addColorStop(0.65, shirt);
  grad.addColorStop(1, shirtDark);
  ctx.fillStyle = grad;
  roundRect(ctx, p.x - 9, p.y - 13, 18, 16, 5);
  ctx.fill();
  // Sleeves + arms.
  ctx.fillStyle = shirtDark;
  ctx.fillRect(p.x - 12, p.y - 12, 4, 8);
  ctx.fillRect(p.x + 8, p.y - 12, 4, 8);
  ctx.fillStyle = skin;
  ctx.fillRect(p.x - 12, p.y - 4, 3, 7);
  ctx.fillRect(p.x + 9, p.y - 4, 3, 7);
  // Head + hair.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(p.x + (p.faceX || 0) * 1.5, p.y - 18, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(p.x + (p.faceX || 0) * 1.5, p.y - 18, 5.5, Math.PI, 0);
  ctx.fill();
  // Number on the shirt.
  ctx.fillStyle = p.role === 'GK' ? '#1c1c22' : '#ffffff';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y - 5);
}

function drawBall(ctx, ball) {
  // Trail — brighter and wider so the ball reads at speed.
  for (let i = 0; i < ball.trail.length; i++) {
    const tp = ball.trail[i];
    ctx.fillStyle = `rgba(255,255,255,${0.10 + (i / ball.trail.length) * 0.22})`;
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, 4.5 + (i / ball.trail.length) * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shadow on the ground shrinks as the ball rises.
  const shScale = Math.max(0.4, 1 - ball.z * 0.008);
  ctx.fillStyle = `rgba(0,0,0,${0.35 * shScale})`;
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 5, 8 * shScale, 3.5 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ball itself, lifted by z — a patterned ball: black pentagon patches on
  // white, clipped to the ball, so it reads at speed and at thumbnail size.
  const by = ball.y - ball.z;
  const r = 8 + ball.z * 0.012;
  const pent = (cx, cy, pr, rot) => {
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = rot + (k / 5) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * pr;
      const py = cy + Math.sin(a) * pr;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#1c1c22';
  pent(ball.x, by, r * 0.42, 0.3);
  ctx.fill();
  pent(ball.x - r * 0.62, by - r * 0.55, r * 0.22, 0.9);
  ctx.fill();
  pent(ball.x + r * 0.62, by + r * 0.5, r * 0.22, 2.1);
  ctx.fill();
  pent(ball.x + r * 0.5, by - r * 0.62, r * 0.18, 1.4);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#1c1c22';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawScoreboard(ctx, world) {
  const cx = CANVAS.width / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Pill.
  ctx.fillStyle = 'rgba(12,16,12,0.88)';
  roundRect(ctx, cx - 190, 4, 380, 34, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Team blocks.
  ctx.fillStyle = TEAMS.home.shirt;
  roundRect(ctx, cx - 184, 8, 96, 26, 5);
  ctx.fill();
  ctx.fillStyle = TEAMS.away.shirt;
  roundRect(ctx, cx + 88, 8, 96, 26, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('OMBAK FC', cx - 136, 21);
  ctx.fillStyle = '#1c1c22';
  ctx.fillText('PELITA ROVERS', cx + 136, 21);
  // Score + clock.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`${world.score.home} – ${world.score.away}`, cx, 17);
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`${clockText(world)}  ${halfText(world)}`, cx, 31);
  // Cup label.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MONSOON CUP', 12, 14);
  // Sound / pause in their own pill, fully inside the frame — the bare
  // right-aligned lines were clipped at the edge and lost in the crowd.
  ctx.fillStyle = 'rgba(12,16,12,0.88)';
  roundRect(ctx, CANVAS.width - 130, 4, 120, 36, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.textAlign = 'right';
  ctx.fillText(world.muted ? 'Sound Off (M)' : 'Sound On (M)', CANVAS.width - 18, 15);
  ctx.fillText(world.paused ? 'Paused (P)' : 'Pause (P)', CANVAS.width - 18, 31);
  ctx.textAlign = 'center';
}

function drawNamePill(ctx, world) {
  const p = world.controlled;
  if (!p || world.phase === PHASE.FULLTIME || world.phase === PHASE.GOAL) return;
  const label = `${p.name}  ·  #${p.num}`;
  ctx.font = 'bold 11px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 18;
  const x = Math.max(50, Math.min(CANVAS.width - 50 - w, p.x - w / 2));
  const y = p.y - 52;
  ctx.fillStyle = 'rgba(12,16,12,0.85)';
  roundRect(ctx, x, y, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + 9);
  // Shot-power bar while charging.
  if (world.shotCharge > 0) {
    const bw = 54;
    const bx = p.x - bw / 2;
    const by = y - 16;
    ctx.fillStyle = 'rgba(12,16,12,0.85)';
    roundRect(ctx, bx - 3, by - 3, bw + 6, 12, 6);
    ctx.fill();
    const grad = ctx.createLinearGradient(bx, by, bx + bw, by);
    grad.addColorStop(0, '#7bc043');
    grad.addColorStop(0.6, '#ffd23f');
    grad.addColorStop(1, '#e84f4f');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by, bw * world.shotCharge, 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.fillText('SHOT POWER', p.x, by - 8);
  }
  // Stamina bar under the controlled player — below the boots.
  const sw = 34;
  ctx.fillStyle = 'rgba(12,16,12,0.7)';
  ctx.fillRect(p.x - sw / 2, p.y + 24, sw, 4);
  ctx.fillStyle = p.stamina < 25 ? '#e84f4f' : '#7bc043';
  ctx.fillRect(p.x - sw / 2, p.y + 24, sw * (p.stamina / 100), 4);
}

function drawConfetti(ctx, world) {
  for (const c of world.confetti) {
    ctx.fillStyle = c.color;
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
    ctx.fillRect(c.x, c.y, c.size, c.size * 0.6);
  }
  ctx.globalAlpha = 1;
}

function drawCaption(ctx, world) {
  ctx.font = '13px system-ui, sans-serif';
  const text = world.caption;
  const w = Math.min(340, ctx.measureText(text).width + 28);
  const x = CANVAS.width / 2 - w / 2;
  const y = 608;
  ctx.fillStyle = 'rgba(12,16,12,0.85)';
  roundRect(ctx, x, y, w, 24, 12);
  ctx.fill();
  ctx.fillStyle = '#f2f5f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, CANVAS.width / 2, y + 12);
  // Controls hint in its own pill, bottom-left, clear of the caption.
  const hint = 'WASD Move · Space Pass · K Shoot · Shift Sprint · Q Switch';
  ctx.font = '11px system-ui, sans-serif';
  const hw = ctx.measureText(hint).width + 20;
  ctx.fillStyle = 'rgba(12,16,12,0.85)';
  roundRect(ctx, 36, y, hw, 24, 12);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.textAlign = 'left';
  ctx.fillText(hint, 46, y + 12);
  ctx.textAlign = 'center';
}

function drawBanner(ctx, world) {
  if (world.phase === PHASE.GOAL) {
    const pop = Math.min(1, world.phaseT * 4);
    const scale = 0.7 + 0.3 * pop;
    ctx.save();
    ctx.translate(CANVAS.width / 2, 250);
    ctx.scale(scale, scale);
    ctx.globalAlpha = pop;
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1c1c22';
    ctx.strokeText('GOAL!', 0, 0);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('GOAL!', 0, 0);
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    const last = world.scorers[world.scorers.length - 1];
    ctx.fillText(last ? `${last.name}  ·  ${last.minute}'` : '', 0, 48);
    ctx.restore();
    ctx.globalAlpha = 1;
  } else if (world.phase === PHASE.HALFTIME) {
    ctx.fillStyle = 'rgba(12,16,12,0.55)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HALF-TIME', CANVAS.width / 2, 280);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`${TEAMS.home.name} ${world.score.home} – ${world.score.away} ${TEAMS.away.name}`, CANVAS.width / 2, 322);
  } else if (world.phase === PHASE.FULLTIME) {
    ctx.fillStyle = 'rgba(12,16,12,0.72)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    const pw = 560;
    const ph = 240 + world.scorers.length * 24;
    const px = CANVAS.width / 2 - pw / 2;
    const py = CANVAS.height / 2 - ph / 2;
    ctx.fillStyle = '#10160f';
    roundRect(ctx, px, py, pw, ph, 14);
    ctx.fill();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FULL-TIME', CANVAS.width / 2, py + 40);
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`${TEAMS.home.name} ${world.score.home} – ${world.score.away} ${TEAMS.away.name}`, CANVAS.width / 2, py + 86);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = '#f2f5f0';
    if (world.scorers.length === 0) {
      ctx.fillText('No goals — a goalless draw under the monsoon rain.', CANVAS.width / 2, py + 130);
    } else {
      world.scorers.forEach((s, i) => {
        ctx.fillText(`${s.minute}'  ${s.name}  (${TEAMS[s.team].name})`, CANVAS.width / 2, py + 126 + i * 24);
      });
    }
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#7bc043';
    ctx.fillText('Press R for a rematch', CANVAS.width / 2, py + ph - 30);
  } else if (world.paused) {
    ctx.fillStyle = 'rgba(12,16,12,0.55)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', CANVAS.width / 2, 300);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Press P to resume', CANVAS.width / 2, 340);
  }
}

/** Draw one frame. `t` is seconds since load (for crowd wave / banner pop). */
export function drawWorld(ctx, world, crowd, t) {
  ctx.fillStyle = '#14261a';
  ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
  drawCrowd(ctx, crowd, world.crowdHeat, t);
  drawHoardings(ctx);
  drawPitch(ctx);
  drawGoal(ctx, 0);
  drawGoal(ctx, 1);
  for (const p of world.players.away) drawPlayer(ctx, p, TEAMS.away, world.controlled, t);
  for (const p of world.players.home) drawPlayer(ctx, p, TEAMS.home, world.controlled, t);
  drawBall(ctx, world.ball);
  drawConfetti(ctx, world);
  drawNamePill(ctx, world);
  drawScoreboard(ctx, world);
  drawCaption(ctx, world);
  drawBanner(ctx, world);
}

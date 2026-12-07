// Monsoon Cup — shared constants. Pure data, no DOM.
export const CANVAS = { width: 1024, height: 640 };
export const PITCH = { x: 36, y: 52, w: 952, h: 536 };
export const GOAL = { mouthTop: 268, mouthBottom: 388, depth: 26, crossbarZ: 30 };
export const STEP = 1 / 60;
export const HALF_SECONDS = 45; // one real second = one match minute; a half is 45 match-minutes
export const GOAL_BANNER_SECONDS = 2.5;
export const HALFTIME_SECONDS = 4;
export const RESTART_SECONDS = 0.8;

export const TEAMS = {
  home: {
    key: 'home',
    name: 'OMBAK FC',
    short: 'OMB',
    shirt: '#0e7c7b',
    shirtDark: '#0a5e5d',
    shorts: '#f2f5f0',
    keeperShirt: '#ffd23f',
    attackDir: 1, // attacks the right-hand goal
    players: [
      { num: 1, name: 'D. Prasetyo', role: 'GK' },
      { num: 2, name: 'B. Santoso', role: 'DF' },
      { num: 3, name: 'A. Wijaya', role: 'DF' },
      { num: 4, name: 'R. Gunawan', role: 'MF' },
      { num: 5, name: 'S. Mahesa', role: 'MF' },
      { num: 6, name: 'K. Anggara', role: 'FW' },
    ],
  },
  away: {
    key: 'away',
    name: 'PELITA ROVERS',
    short: 'PEL',
    shirt: '#e8a13a',
    shirtDark: '#b97e22',
    shorts: '#1c1c22',
    keeperShirt: '#ff5d8f',
    attackDir: -1, // attacks the left-hand goal
    players: [
      { num: 7, name: 'T. Nugroho', role: 'GK' },
      { num: 8, name: 'F. Hidayat', role: 'DF' },
      { num: 9, name: 'Y. Saputra', role: 'DF' },
      { num: 10, name: 'L. Kurnia', role: 'MF' },
      { num: 11, name: 'N. Fadli', role: 'MF' },
      { num: 12, name: 'E. Ramadhan', role: 'FW' },
    ],
  },
};

// Kickoff formation slots, home shape (own goal on the left). Away mirrors x.
export const FORMATION = {
  GK: [64, 320],
  DF: [[220, 180], [220, 460]],
  MF: [[450, 220], [450, 420]],
  FW: [[620, 320]],
};

export const HOARDINGS = ['MONSOON CUP', 'OMBAK FC', 'PELITA ROVERS', 'FAIR PLAY', 'MONSOON ARENA'];

// Deterministic RNG (mulberry32) — shots must replay the same frame every time.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

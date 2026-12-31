// Button & Brush — a top-down curling duel against the CPU.
// config.js: every shared constant, the palette, the sheet geometry and the
// one mutable game-state object the other files read and write.
// Load order (classic scripts, shared globals, works from file:// too):
//   config.js -> physics.js -> audio.js -> ai.js -> art.js -> game.js

'use strict';

// ---- logical canvas -------------------------------------------------------
const VIEW_W = 1280;
const VIEW_H = 720;

// ---- sheet geometry (logical pixels, throw left -> right) -----------------
const SHEET = {
  left: 54, right: 1226,          // ice extent
  sideTop: 186, sideBottom: 534,  // side lines: a stone out past these is gone
  centerY: 360,
  hackX: 132,                     // where stones are delivered from
  hogX: 440,                      // far hog line: a stone must cross it
  teeX: 1046, teeY: 360,          // button centre
  backX: 1158,                    // back line: past it is out of play
  houseR: [94, 63, 32],           // 12ft / 8ft / 4ft rings
  buttonR: 12,
};
const STONE_R = 13.5;       // physics radius — do not change (balance)
const STONE_VIS_R = 17.6;   // drawn radius: chunky, so stones and team
                            // colours read instantly at thumbnail size

// ---- physics --------------------------------------------------------------
const PHYS = {
  friction: 118,        // ice deceleration, px/s^2
  curlK: 4200,          // lateral accel = spin * curlK / (speed + curlSoft)
  curlSoft: 58,
  restitution: 0.93,    // stone-on-stone bounciness
  stopSpeed: 7,         // below this a stone is at rest
  sweepFriction: 0.88,  // sweeping multiplies friction by this
  sweepCurl: 0.55,      // ... and curl by this
  powerMinSpeed: 250,   // weight meter 0..100 maps to release speed
  powerMaxSpeed: 800,
};

// ---- match shape ----------------------------------------------------------
const MATCH = {
  stonesPerEnd: 4,      // per team
  ends: 4,
};

// ---- palette --------------------------------------------------------------
const COL = {
  arenaTop: '#0a1828',
  arenaBottom: '#16304c',
  iceLight: '#f2f8fd',
  iceMid: '#e2eff9',
  iceEdge: '#c9e0f2',
  ringBlue: '#2563a8',
  ringRed: '#c23327',
  ringWhite: '#f8fcff',
  lineNavy: 'rgba(23,54,92,0.55)',
  hogRed: 'rgba(201,58,50,0.85)',
  graniteLight: '#c3ccd4',
  graniteMid: '#8f9aa5',
  graniteDark: '#5d6873',
  red: '#d8402f',
  redDark: '#a52a1e',
  amber: '#f2b01e',
  amberDark: '#c07f0a',
  gold: '#e8b34b',
  ink: '#10233a',
  paper: '#f4ecd9',
  hudBg: 'rgba(8,22,40,0.82)',
  hudEdge: 'rgba(180,214,245,0.35)',
  boardWood: '#6b4a2c',
  boardWoodDark: '#4c331d',
};

const TEAM = {
  red:   { id: 'red',   name: 'YOU', label: 'RED',    color: COL.red,   dark: COL.redDark },
  amber: { id: 'amber', name: 'CPU', label: 'AMBER',  color: COL.amber, dark: COL.amberDark },
};
const otherTeam = (t) => (t === 'red' ? 'amber' : 'red');

// ---- small helpers --------------------------------------------------------
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const TAU = Math.PI * 2;

// Deterministic RNG (mulberry32) so ice texture and shot scenes are stable.
function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = makeRng(20261229);
// Roughly-normal random in [-1, 1] for AI error.
function gauss() { return (rng() + rng() + rng()) / 1.5 - 1; }

// ---- game state -----------------------------------------------------------
// state: 'title' | 'aim' | 'aiAim' | 'slide' | 'settle' | 'endScore' | 'gameOver'
const G = {
  state: 'title',
  difficulty: 'pro',          // 'rookie' | 'pro' (AI error size)
  stones: [],                 // {x,y,vx,vy,team,spin,angle,inPlay,touched,moving,fade}
  end: 1,
  extraEnds: 0,
  score: { red: 0, amber: 0 },
  endScores: [],              // [{red, amber}] per finished end
  hammer: 'red',              // team with last stone this end
  turn: 'red',                // team to throw next
  stonesLeft: { red: MATCH.stonesPerEnd, amber: MATCH.stonesPerEnd },
  aim: { angle: 0, power: 0, charging: false, curl: 1 }, // curl: +1 right, -1 left
  aiPlan: null,               // {angle, speed, spin, sweepAt} chosen by ai.js
  aiTimer: 0,
  sliding: null,              // the stone currently delivered
  sweeping: false,
  sweepPower: 0,              // 0..1 visual intensity
  trails: [],                 // brush trails: {points:[{x,y}], life}
  particles: [],              // ice spray / sparkles
  impact: null,               // {x, y, age, strength} stone-contact burst
  cam: { x: 640, y: 360, zoom: 1 }, // broadcast camera over the sheet
  banner: null,               // {title, sub, t, dur, color}
  toast: null,                // {text, t, dur}
  settleTimer: 0,
  endScoreInfo: null,         // {scorer, points, counting:[stones]}
  stats: { takeouts: 0, draws: 0, guards: 0, hogged: 0 },
  time: 0,
  shotMode: null,             // ?shot=cover|title|aim|score screenshot scenes
  muted: false,
  winner: null,
  lastThrowTeam: null,
  message: '',
};

function resetMatch() {
  G.stones = [];
  G.end = 1;
  G.extraEnds = 0;
  G.score = { red: 0, amber: 0 };
  G.endScores = [];
  G.hammer = 'red';
  G.stats = { takeouts: 0, draws: 0, guards: 0, hogged: 0 };
  G.winner = null;
  G.trails = [];
  G.particles = [];
  G.impact = null;
  G.banner = null;
  G.toast = null;
}

function showBanner(title, sub, color, dur) {
  G.banner = { title, sub: sub || '', color: color || COL.paper, t: 0, dur: dur || 2.2 };
}
function showToast(text, dur) {
  G.toast = { text, t: 0, dur: dur || 2.6 };
}

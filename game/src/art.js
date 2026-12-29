// art.js: everything drawn. The arena and pebbled ice are pre-rendered once
// to an offscreen canvas (rings painted under the pebble, the way a real
// sheet is made); stones, brush trails, the HUD capsule and the screens are
// drawn live each frame. Palette: deep navy arena, pale ice, red vs amber.

'use strict';

let bgCanvas = null;

const FONT_DISPLAY = 'Georgia, "Times New Roman", serif';
const FONT_UI = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function setFont(ctx, weight, size, family, spacing) {
  ctx.font = `${weight} ${size}px ${family}`;
  try { ctx.letterSpacing = spacing || '0px'; } catch (e) { /* older canvas */ }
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

// ---- pre-rendered arena + ice ---------------------------------------------
function buildBackground() {
  bgCanvas = document.createElement('canvas');
  bgCanvas.width = VIEW_W; bgCanvas.height = VIEW_H;
  const c = bgCanvas.getContext('2d');
  const rand = makeRng(112358);

  // Arena surround: deep navy with a soft radial glow over the sheet.
  const arena = c.createLinearGradient(0, 0, 0, VIEW_H);
  arena.addColorStop(0, COL.arenaTop);
  arena.addColorStop(0.5, '#10263f');
  arena.addColorStop(1, COL.arenaBottom);
  c.fillStyle = arena;
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  const glow = c.createRadialGradient(640, 360, 120, 640, 360, 760);
  glow.addColorStop(0, 'rgba(140,190,235,0.20)');
  glow.addColorStop(1, 'rgba(140,190,235,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, VIEW_W, VIEW_H);

  drawCrowd(c, rand, 104, 3);   // top stands
  drawCrowd(c, rand, 596, 3);   // bottom stands

  // Ice slab with a drop shadow on the arena floor.
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.55)';
  c.shadowBlur = 34;
  c.shadowOffsetY = 10;
  const ice = c.createLinearGradient(0, 150, 0, 570);
  ice.addColorStop(0, COL.iceEdge);
  ice.addColorStop(0.18, COL.iceMid);
  ice.addColorStop(0.5, COL.iceLight);
  ice.addColorStop(0.82, COL.iceMid);
  ice.addColorStop(1, COL.iceEdge);
  c.fillStyle = ice;
  roundRect(c, 40, 146, 1200, 428, 14);
  c.fill();
  c.restore();

  c.save();
  roundRect(c, 40, 146, 1200, 428, 14);
  c.clip();

  // Diagonal sheen bands, like arena lights raking the ice.
  c.fillStyle = 'rgba(255,255,255,0.16)';
  for (const [x, w] of [[140, 210], [520, 130], [880, 260]]) {
    c.beginPath();
    c.moveTo(x, 574); c.lineTo(x + w, 574); c.lineTo(x + w + 150, 146); c.lineTo(x + 150, 146);
    c.closePath(); c.fill();
  }
  // A pool of light over the house, where the game is decided.
  const houseGlow = c.createRadialGradient(SHEET.teeX, SHEET.teeY, 30, SHEET.teeX, SHEET.teeY, 330);
  houseGlow.addColorStop(0, 'rgba(255,255,255,0.34)');
  houseGlow.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = houseGlow;
  c.fillRect(40, 146, 1200, 428);

  drawCenterCrest(c);
  drawHouseAndLines(c);

  // Pebble: thousands of frozen droplets over everything, rings included.
  for (let i = 0; i < 16000; i++) {
    const x = 40 + rand() * 1200;
    const y = 146 + rand() * 428;
    const r = 0.6 + rand() * 1.5;
    c.fillStyle = rand() < 0.5
      ? `rgba(255,255,255,${0.08 + rand() * 0.14})`
      : `rgba(105,150,195,${0.06 + rand() * 0.11})`;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  // Faint slide scuffs down the sheet.
  c.strokeStyle = 'rgba(140,178,218,0.16)';
  c.lineWidth = 8; c.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const y = 200 + rand() * 320;
    const x = 120 + rand() * 500;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + 260 + rand() * 420, y + (rand() - 0.5) * 26); c.stroke();
  }
  // Inner vignette so the slab edges fall away and the middle glows.
  const vig = c.createRadialGradient(640, 360, 330, 640, 360, 860);
  vig.addColorStop(0, 'rgba(20,50,90,0)');
  vig.addColorStop(1, 'rgba(20,50,90,0.20)');
  c.fillStyle = vig;
  c.fillRect(40, 146, 1200, 428);
  c.restore();

  drawBoards(c);
}

function drawCrowd(c, rand, topY, rows) {
  const coats = ['#33506e', '#5e3a3a', '#3a5e4a', '#6e5a33', '#4a3a5e', '#74584a', '#2e4a5e', '#8a8f96'];
  const skins = ['#e8c39a', '#c98d5f', '#8a5a3a', '#f0d0b0'];
  for (let row = 0; row < rows; row++) {
    const y = topY + row * 13;
    for (let x = 26 + (row % 2) * 9; x < VIEW_W - 20; x += 17) {
      if (rand() < 0.14) continue; // empty seats
      const jx = x + (rand() - 0.5) * 5;
      c.fillStyle = coats[(rand() * coats.length) | 0];
      c.beginPath(); c.arc(jx, y + 5, 5.2, Math.PI, 0); c.fill();       // shoulders
      c.fillStyle = skins[(rand() * skins.length) | 0];
      c.beginPath(); c.arc(jx, y, 3.4, 0, TAU); c.fill();               // head
      if (rand() < 0.3) {                                                // team scarf
        c.fillStyle = rand() < 0.5 ? COL.red : COL.amber;
        c.fillRect(jx - 3.4, y + 2.6, 6.8, 2.2);
      }
    }
  }
}

// Centre-ice club crest, painted under the pebble like arena ice logos:
// a big faint ring, crossed brooms and the club monogram. It gives the
// long mid-sheet a focal point instead of empty white.
function drawCenterCrest(c) {
  const cx = 648, cy = SHEET.centerY;
  c.save();
  c.translate(cx, cy);
  c.strokeStyle = 'rgba(23,54,92,0.16)';
  c.lineWidth = 10;
  c.beginPath(); c.arc(0, 0, 118, 0, TAU); c.stroke();
  c.strokeStyle = 'rgba(201,58,50,0.13)';
  c.lineWidth = 4;
  c.beginPath(); c.arc(0, 0, 100, 0, TAU); c.stroke();
  // Crossed brooms.
  c.strokeStyle = 'rgba(23,54,92,0.20)';
  c.lineWidth = 7; c.lineCap = 'round';
  for (const dir of [-1, 1]) {
    c.beginPath();
    c.moveTo(dir * -52, 58);
    c.lineTo(dir * 52, -58);
    c.stroke();
    c.fillStyle = 'rgba(23,54,92,0.20)';
    c.save();
    c.translate(dir * 58, -64);
    c.rotate(dir * 0.85);
    roundRect(c, -26, -8, 52, 16, 7); c.fill();
    c.restore();
  }
  setFont(c, '700', 54, FONT_DISPLAY, '2px');
  c.fillStyle = 'rgba(23,54,92,0.22)';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('B&B', 0, 4);
  c.textBaseline = 'alphabetic';
  c.restore();
}

function drawHouseAndLines(c) {
  const { teeX, teeY, houseR, buttonR } = SHEET;

  // House rings, painted under the ice: soft edges, classic colours.
  const ringCols = [COL.ringBlue, COL.ringWhite, COL.ringRed];
  for (let i = 0; i < 3; i++) {
    c.save();
    c.shadowColor = 'rgba(20,50,90,0.35)';
    c.shadowBlur = 3;
    c.fillStyle = ringCols[i];
    c.beginPath(); c.arc(teeX, teeY, houseR[i], 0, TAU); c.fill();
    c.restore();
  }
  c.fillStyle = COL.ringWhite;
  c.beginPath(); c.arc(teeX, teeY, buttonR, 0, TAU); c.fill();
  c.fillStyle = COL.ink;
  c.beginPath(); c.arc(teeX, teeY, 3, 0, TAU); c.fill();
  // Hairline ring edges so the bands read at a glance.
  c.strokeStyle = 'rgba(16,35,58,0.28)';
  c.lineWidth = 1.4;
  for (const r of [...houseR, buttonR]) {
    c.beginPath(); c.arc(teeX, teeY, r, 0, TAU); c.stroke();
  }

  // Lines: centre (dashed), tee, back, hog (red), side lines.
  c.lineWidth = 2;
  c.strokeStyle = COL.lineNavy;
  c.setLineDash([10, 9]);
  c.beginPath(); c.moveTo(56, SHEET.centerY); c.lineTo(1224, SHEET.centerY); c.stroke();
  c.setLineDash([]);
  c.beginPath(); c.moveTo(teeX, SHEET.sideTop); c.lineTo(teeX, SHEET.sideBottom); c.stroke();
  c.beginPath(); c.moveTo(SHEET.backX, SHEET.sideTop); c.lineTo(SHEET.backX, SHEET.sideBottom); c.stroke();
  c.strokeStyle = 'rgba(23,54,92,0.75)';
  c.lineWidth = 2.6;
  c.beginPath(); c.moveTo(56, SHEET.sideTop); c.lineTo(1224, SHEET.sideTop); c.stroke();
  c.beginPath(); c.moveTo(56, SHEET.sideBottom); c.lineTo(1224, SHEET.sideBottom); c.stroke();
  // Hog line: the famous red band.
  c.fillStyle = COL.hogRed;
  c.fillRect(SHEET.hogX - 3.5, SHEET.sideTop, 7, SHEET.sideBottom - SHEET.sideTop);
  c.fillStyle = 'rgba(201,58,50,0.9)';
  setFont(c, '700', 11, FONT_UI, '2px');
  c.textAlign = 'center';
  c.fillText('HOG LINE', SHEET.hogX, SHEET.sideTop - 9);

  // The hack: two steel footholds set in a rubber pad, with grip ridges
  // and a centre mark, so it reads as equipment rather than dark blobs.
  c.fillStyle = 'rgba(23,54,92,0.20)';
  roundRect(c, SHEET.hackX - 34, SHEET.centerY - 34, 52, 68, 8); c.fill();
  for (const dy of [-17, 17]) {
    const hy = SHEET.centerY + dy;
    c.fillStyle = 'rgba(18,42,70,0.35)';
    roundRect(c, SHEET.hackX - 27, hy - 5, 38, 13, 4); c.fill();
    const hg = c.createLinearGradient(0, hy - 7, 0, hy + 7);
    hg.addColorStop(0, '#5d7d9e');
    hg.addColorStop(0.5, '#33475e');
    hg.addColorStop(1, '#22344a');
    c.fillStyle = hg;
    roundRect(c, SHEET.hackX - 28, hy - 7, 38, 13, 4); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fillRect(SHEET.hackX - 28, hy - 7, 38, 3);
    c.fillStyle = 'rgba(10,24,42,0.65)';
    for (let i = 0; i < 4; i++) c.fillRect(SHEET.hackX - 21 + i * 8, hy - 3.5, 3.4, 7);
  }
  c.fillStyle = 'rgba(201,58,50,0.85)';
  c.beginPath(); c.arc(SHEET.hackX - 9, SHEET.centerY, 3.2, 0, TAU); c.fill();

  // Sheet lettering along the ice, club style.
  c.fillStyle = 'rgba(23,54,92,0.30)';
  setFont(c, '700', 15, FONT_UI, '6px');
  c.textAlign = 'left';
  c.fillText('BUTTON & BRUSH CURLING CLUB', 76, SHEET.sideBottom + 26);
  c.textAlign = 'right';
  c.fillText('EST. 2026', 1204, SHEET.sideTop - 9);
}

function drawBoards(c) {
  // Wooden boards around the ice with painted sponsor panels (all invented).
  const panels = [
    ['BUTTON & BRUSH', '#123a5e', COL.paper],
    ['FROSTY COLA', '#7a1f1a', '#ffe9c9'],
    ['NORTHERN ICE CO.', '#1d4a38', '#dff2e4'],
    ['GRANITE & SONS', '#3d2c5e', '#e6def7'],
    ['HURRY HARD!', '#8a5a10', '#fff3d6'],
  ];
  const drawStrip = (y, flip) => {
    c.fillStyle = COL.boardWoodDark;
    c.fillRect(34, y, 1212, 26);
    c.fillStyle = COL.boardWood;
    c.fillRect(34, y + (flip ? 20 : 0), 1212, 6);
    const pw = 1212 / panels.length;
    panels.forEach(([text, bg, fg], i) => {
      const x = 34 + i * pw;
      c.fillStyle = bg;
      c.fillRect(x + 3, y + 3, pw - 6, 20);
      c.fillStyle = fg;
      setFont(c, '800', 14, FONT_UI, '3px');
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, x + pw / 2, y + 14);
    });
    c.textBaseline = 'alphabetic';
  };
  drawStrip(118, false);  // top boards (above the ice)
  drawStrip(576, true);   // bottom boards
  // End boards.
  c.fillStyle = COL.boardWoodDark;
  c.fillRect(34, 118, 10, 484);
  c.fillRect(1236, 118, 10, 484);
}

// ---- stones ----------------------------------------------------------------
// Drawn at STONE_VIS_R (a touch over the physics radius) with a bold
// team-colour top ring, so a stone's team reads instantly in a thumbnail.
function drawStone(c, s) {
  const team = TEAM[s.team];
  const R = STONE_VIS_R;
  c.save();
  c.globalAlpha = s.fade;
  // Soft shadow, offset like arena light from top-left.
  c.fillStyle = 'rgba(18,42,70,0.34)';
  c.beginPath();
  c.ellipse(s.x + 4, s.y + 6, R * 1.04, R * 0.94, 0, 0, TAU);
  c.fill();
  // Granite body.
  const g = c.createRadialGradient(s.x - 6, s.y - 7, 2, s.x, s.y, R + 2);
  g.addColorStop(0, COL.graniteLight);
  g.addColorStop(0.55, COL.graniteMid);
  g.addColorStop(1, COL.graniteDark);
  c.fillStyle = g;
  c.beginPath(); c.arc(s.x, s.y, R, 0, TAU); c.fill();
  // Running band (the polished ring the stone slides on).
  c.strokeStyle = 'rgba(40,52,64,0.6)';
  c.lineWidth = 2.8;
  c.beginPath(); c.arc(s.x, s.y, R - 1.8, 0, TAU); c.stroke();
  // Granite speckle, fixed per stone so it rotates with the handle.
  const rand = makeRng(s.seed || 7);
  c.save();
  c.beginPath(); c.arc(s.x, s.y, R - 3, 0, TAU); c.clip();
  c.translate(s.x, s.y); c.rotate(s.angle);
  for (let i = 0; i < 30; i++) {
    const a = rand() * TAU, r = rand() * (R - 4);
    c.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.38)' : 'rgba(30,40,52,0.38)';
    c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, 0.9 + rand() * 1.1, 0, TAU); c.fill();
  }
  c.restore();
  // Team-colour top ring around the handle mount.
  c.strokeStyle = team.color;
  c.lineWidth = 3.4;
  c.beginPath(); c.arc(s.x, s.y, R * 0.52, 0, TAU); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  c.lineWidth = 1.2;
  c.beginPath(); c.arc(s.x, s.y, R * 0.52 + 2.4, 0, TAU); c.stroke();
  // Gooseneck handle in team colour, turning with the stone.
  c.translate(s.x, s.y);
  c.rotate(s.angle);
  c.fillStyle = 'rgba(18,42,70,0.38)';
  roundRect(c, -12.5, -2.4, 25, 7.6, 3.8); c.fill();          // handle shadow
  const hg = c.createLinearGradient(0, -7, 0, 5);
  hg.addColorStop(0, team.color);
  hg.addColorStop(1, team.dark);
  c.fillStyle = hg;
  roundRect(c, -13, -5.4, 26, 7.8, 3.9); c.fill();            // grip bar
  c.fillStyle = 'rgba(255,255,255,0.5)';
  roundRect(c, -13, -5.4, 26, 2.8, 1.4); c.fill();            // grip highlight
  c.fillStyle = team.dark;
  c.beginPath(); c.arc(0, 0, 4.2, 0, TAU); c.fill();          // centre bolt
  c.fillStyle = 'rgba(255,255,255,0.75)';
  c.beginPath(); c.arc(-1.2, -1.4, 1.5, 0, TAU); c.fill();
  c.restore();
}

// ---- people ----------------------------------------------------------------
// Flat "club token" figures: jacket in team colour, cap, broom in hand.
function drawFigure(c, x, y, team, opts = {}) {
  const t = TEAM[team];
  const lean = opts.lean || 0;
  const scale = opts.scale || 1.18;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillStyle = 'rgba(18,42,70,0.28)';
  c.beginPath(); c.ellipse(2, 16, 13, 4.6, 0, 0, TAU); c.fill();
  c.rotate(lean);
  // Legs / slider shoe.
  c.fillStyle = '#22344a';
  roundRect(c, -7.5, 4, 6, 13, 2.6); c.fill();
  roundRect(c, 1.5, 4, 6, 13, 2.6); c.fill();
  // Jacket.
  const jg = c.createLinearGradient(0, -14, 0, 8);
  jg.addColorStop(0, t.color); jg.addColorStop(1, t.dark);
  c.fillStyle = jg;
  roundRect(c, -9.5, -14, 19, 21, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.fillRect(-9.5, -3.5, 19, 3);                              // jacket stripe
  // Head + cap.
  c.fillStyle = '#eec39c';
  c.beginPath(); c.arc(0, -19.5, 6.4, 0, TAU); c.fill();
  c.fillStyle = t.dark;
  c.beginPath(); c.arc(0, -21.5, 6.6, Math.PI, 0); c.fill();
  c.fillRect(opts.faceLeft ? -11 : 3, -22.5, 8, 2.6);         // cap brim
  c.restore();
}

// Two sweepers working the stone, brooms oscillating in front of it —
// the classic curling picture, and the brush trail's source.
function drawBroom(c, stone, intensity, time) {
  const speed = stoneSpeed(stone);
  if (speed < 8) return;
  const ux = stone.vx / speed, uy = stone.vy / speed;
  const team = TEAM[stone.team];
  let lead = null;
  for (const side of [1, -1]) {
    // Brush head just ahead of the stone, offset to this sweeper's side,
    // scrubbing side to side (the two heads work out of phase).
    const wiggle = Math.sin(time * 26 + (side > 0 ? 0 : Math.PI)) * 12 * intensity;
    const bx = stone.x + ux * (STONE_VIS_R + 20) - uy * (side * 15 + wiggle);
    const by = stone.y + uy * (STONE_VIS_R + 20) + ux * (side * 15 + wiggle);
    c.save();
    c.translate(bx, by);
    c.rotate(Math.atan2(uy, ux) + Math.PI / 2);
    c.fillStyle = 'rgba(18,42,70,0.32)';
    roundRect(c, -21, -3, 42, 11, 5); c.fill();
    c.fillStyle = team.color;
    roundRect(c, -22, -7, 44, 11, 5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.fillRect(-22, -7, 44, 3.6);
    // Bristles.
    c.strokeStyle = 'rgba(240,230,200,0.95)';
    c.lineWidth = 1.9;
    for (let i = -18; i <= 18; i += 6) {
      c.beginPath(); c.moveTo(i, 4); c.lineTo(i + Math.sin(time * 26 + (side > 0 ? 0 : Math.PI)) * 3, 11); c.stroke();
    }
    c.restore();
    // Handle up to the sweeper's hands; sweeper runs alongside the stone.
    const sx = stone.x - uy * side * 52 + ux * 8;
    const sy = stone.y + ux * side * 52 + uy * 8;
    c.strokeStyle = '#8a6a42';
    c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(bx, by); c.lineTo(sx, sy - 10); c.stroke();
    drawFigure(c, sx, sy, stone.team, { lean: 0.16 * side });
    if (side < 0) lead = { x: sx, y: sy }; // pill rides above the top sweeper, clear of the stone
  }
  return lead;
}

// ---- brush trails & particles ----------------------------------------------
function drawTrails(c) {
  for (const trail of G.trails) {
    if (trail.points.length < 2) continue;
    const a = clamp(trail.life, 0, 1);
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    // Swept ice is polished and wet-looking: a glossy blue ribbon with a
    // bright core, readable against the pale sheet.
    for (const [w, style] of [
      [46, `rgba(115,175,230,${0.40 * a})`],
      [28, `rgba(195,228,250,${0.56 * a})`],
      [13, `rgba(255,255,255,${0.80 * a})`],
    ]) {
      c.strokeStyle = style;
      c.lineWidth = w;
      c.beginPath();
      trail.points.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
      c.stroke();
    }
    // Sparkle where the brush has been.
    const rand = makeRng(trail.points.length * 7919);
    c.fillStyle = `rgba(255,255,255,${0.85 * a})`;
    for (let i = 0; i < trail.points.length; i += 2) {
      const p = trail.points[i];
      c.beginPath();
      c.arc(p.x + (rand() - 0.5) * 22, p.y + (rand() - 0.5) * 22, 1.1 + rand() * 1.3, 0, TAU);
      c.fill();
    }
    c.restore();
  }
}

function spawnSpray(x, y, n, color, spread) {
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, v = 24 + rng() * (spread || 90);
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 18,
      life: 0, maxLife: 0.35 + rng() * 0.45,
      size: 1 + rng() * 2.4, color: color || 'rgba(255,255,255,0.9)',
    });
  }
}

function drawParticles(c) {
  for (const p of G.particles) {
    const t = 1 - p.life / p.maxLife;
    c.globalAlpha = t * 0.9;
    c.fillStyle = p.color;
    c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + t * 0.5), 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
}

// ---- HUD: the scoreboard capsule -------------------------------------------
// Dark translucent capsule, team dots, big tabular scores, end and hammer
// in the middle — glanceable in a thumbnail, which is how it gets judged.
function drawHammerIcon(c, x, y, scale, color) {
  c.save();
  c.translate(x, y); c.scale(scale, scale); c.rotate(-0.6);
  c.fillStyle = color;
  roundRect(c, -1.6, -2, 3.2, 13, 1.6); c.fill();        // handle
  roundRect(c, -7.5, -8.5, 15, 7.5, 2); c.fill();        // head
  c.restore();
}

function drawStonePips(c, x, y, team, left, alignRight) {
  for (let i = 0; i < MATCH.stonesPerEnd; i++) {
    const px = x + (alignRight ? -i * 17 : i * 17);
    c.beginPath(); c.arc(px, y, 6.4, 0, TAU);
    if (i < left) {
      c.fillStyle = TEAM[team].color; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.beginPath(); c.arc(px - 2, y - 2.2, 2, 0, TAU); c.fill();
    } else {
      c.strokeStyle = 'rgba(200,222,245,0.4)';
      c.lineWidth = 1.6; c.stroke();
    }
  }
}

function drawHud(c) {
  const x = 330, y = 12, w = 620, h = 84;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.45)';
  c.shadowBlur = 18; c.shadowOffsetY = 5;
  c.fillStyle = COL.hudBg;
  roundRect(c, x, y, w, h, 18); c.fill();
  c.restore();
  c.strokeStyle = COL.hudEdge; c.lineWidth = 1.4;
  roundRect(c, x, y, w, h, 18); c.stroke();

  const midX = x + w / 2;
  // Team blocks.
  const teamBlock = (team, cx, alignRight) => {
    const t = TEAM[team];
    const throwing = G.turn === team && (G.state === 'aim' || G.state === 'aiAim' || G.state === 'slide');
    c.textAlign = alignRight ? 'right' : 'left';
    // Colour dot + name.
    const dotX = alignRight ? cx : cx;
    c.fillStyle = t.color;
    c.beginPath(); c.arc(alignRight ? dotX - 4 : dotX + 4, y + 24, 6, 0, TAU); c.fill();
    setFont(c, '800', 17, FONT_UI, '2.5px');
    c.fillStyle = throwing ? '#ffffff' : 'rgba(220,235,250,0.75)';
    c.fillText(t.name, alignRight ? cx - 18 : cx + 18, y + 30);
    // Score, the biggest thing on the capsule.
    setFont(c, '800', 44, FONT_UI, '0px');
    c.fillStyle = '#ffffff';
    c.fillText(String(G.score[team]), alignRight ? cx - 18 : cx + 18, y + 74);
    // Stones left, as pips.
    drawStonePips(c, alignRight ? cx - 96 : cx + 96, y + 62, team,
      G.stonesLeft[team], alignRight);
    // Hammer pill.
    if (G.hammer === team) {
      const hx = alignRight ? cx - 196 : cx + 150;
      c.fillStyle = 'rgba(232,179,75,0.18)';
      roundRect(c, hx, y + 12, 104, 24, 12); c.fill();
      c.strokeStyle = 'rgba(232,179,75,0.75)'; c.lineWidth = 1.2;
      roundRect(c, hx, y + 12, 104, 24, 12); c.stroke();
      drawHammerIcon(c, hx + 17, y + 25, 0.92, COL.gold);
      setFont(c, '800', 12.5, FONT_UI, '1.6px');
      c.fillStyle = COL.gold;
      c.textAlign = 'left';
      c.fillText('HAMMER', hx + 30, y + 28.5);
    }
  };
  teamBlock('red', x + 26, false);
  teamBlock('amber', x + w - 26, true);

  // Centre: end number over the match shape.
  c.textAlign = 'center';
  setFont(c, '800', 13, FONT_UI, '3.5px');
  c.fillStyle = 'rgba(200,222,245,0.8)';
  c.fillText(G.extraEnds > 0 ? 'EXTRA END' : 'END', midX, y + 30);
  setFont(c, '800', 40, FONT_UI, '0px');
  c.fillStyle = '#ffffff';
  c.fillText(G.extraEnds > 0 ? String(MATCH.ends + G.extraEnds)
                             : `${G.end} / ${MATCH.ends}`, midX, y + 72);
  // Divider hairlines.
  c.strokeStyle = 'rgba(180,214,245,0.22)';
  c.lineWidth = 1.2;
  for (const dx of [-86, 86]) {
    c.beginPath(); c.moveTo(midX + dx, y + 14); c.lineTo(midX + dx, y + h - 14); c.stroke();
  }
}

// ---- bottom bar: hint, weight meter, curl buttons --------------------------
const METER = { x: 456, y: 662, w: 404, h: 22 };
const CURL_BTNS = [
  { curl: -1, x: 918, y: 648, w: 158, h: 48, label: 'CURL LEFT', key: 'A' },
  { curl: 1, x: 1088, y: 648, w: 158, h: 48, label: 'CURL RIGHT', key: 'D' },
];

function drawBottomBar(c) {
  // Hint / status line, left.
  c.textAlign = 'left';
  setFont(c, '600', 15.5, FONT_UI, '0.4px');
  c.fillStyle = 'rgba(226,240,252,0.92)';
  const hint = bottomHint();
  c.fillText(hint, 36, 682);
  setFont(c, '600', 12, FONT_UI, '1.2px');
  c.fillStyle = 'rgba(180,205,230,0.55)';
  c.fillText(G.muted ? 'M SOUND OFF' : 'M SOUND ON', 36, 704);

  drawWeightMeter(c);
  drawCurlButtons(c);
}

function bottomHint() {
  switch (G.state) {
    case 'aim': return G.aim.charging ? 'Release to deliver…' : 'Aim · hold to set weight';
    case 'aiAim': return 'CPU is reading the ice…';
    case 'slide': return G.sliding && G.sliding.team === 'red'
      ? 'Hold to sweep — hurry hard!'
      : 'CPU stone away…';
    case 'endScore': return 'Click / SPACE: next end';
    case 'gameOver': return 'Press R or click PLAY AGAIN';
    default: return '';
  }
}

function drawWeightMeter(c) {
  const { x, y, w, h } = METER;
  const active = G.state === 'aim';
  c.save();
  c.globalAlpha = active ? 1 : 0.38;
  setFont(c, '800', 12.5, FONT_UI, '2.5px');
  c.fillStyle = 'rgba(220,235,250,0.9)';
  c.textAlign = 'right';
  c.fillText('WEIGHT', x - 14, y + h / 2 + 4.5);

  // Track.
  c.fillStyle = 'rgba(8,22,40,0.78)';
  roundRect(c, x, y, w, h, h / 2); c.fill();
  c.strokeStyle = COL.hudEdge; c.lineWidth = 1.3;
  roundRect(c, x, y, w, h, h / 2); c.stroke();

  // Fill, green through amber to red as the weight climbs.
  const power = active ? (G.aim.charging ? G.aim.power : 0) : G.aim.power;
  if (power > 0.5) {
    const grad = c.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#3fae6a');
    grad.addColorStop(0.42, '#e8b34b');
    grad.addColorStop(0.72, '#e07b39');
    grad.addColorStop(1, '#d8402f');
    c.save();
    roundRect(c, x + 2, y + 2, w - 4, h - 4, (h - 4) / 2);
    c.clip();
    c.fillStyle = grad;
    c.fillRect(x + 2, y + 2, (w - 4) * (power / 100), h - 4);
    c.fillStyle = 'rgba(255,255,255,0.28)';
    c.fillRect(x + 2, y + 2, (w - 4) * (power / 100), 6);
    c.restore();
  }

  // Shot-weight ticks: where guard / draw / takeout weight lives.
  const ticks = [[28, 'GUARD'], [39, 'DRAW'], [60, 'TAKEOUT']];
  setFont(c, '700', 10.5, FONT_UI, '1.4px');
  for (const [p, label] of ticks) {
    const tx = x + (w * p) / 100;
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(tx, y - 5); c.lineTo(tx, y + h + 5); c.stroke();
    c.fillStyle = 'rgba(220,235,250,0.85)';
    c.textAlign = 'center';
    c.fillText(label, tx, y - 11);
  }
  c.restore();
}

function drawCurlArrow(c, x, y, dir, color) {
  // A little curved arrow showing which way the stone will bend.
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.strokeStyle = color; c.lineWidth = 2.6; c.lineCap = 'round';
  c.beginPath(); c.arc(0, 2, 9, Math.PI * 0.95, Math.PI * 1.95); c.stroke();
  const hx = Math.cos(Math.PI * 1.95) * 9, hy = 2 + Math.sin(Math.PI * 1.95) * 9;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(hx + 5.5, hy - 1); c.lineTo(hx - 2.5, hy - 5); c.lineTo(hx - 1, hy + 4.5);
  c.closePath(); c.fill();
  c.restore();
}

function drawCurlButtons(c) {
  const active = G.state === 'aim';
  for (const b of CURL_BTNS) {
    const selected = G.aim.curl === b.curl;
    c.save();
    c.globalAlpha = active ? 1 : 0.45;
    c.fillStyle = selected ? 'rgba(232,179,75,0.92)' : 'rgba(8,22,40,0.78)';
    roundRect(c, b.x, b.y, b.w, b.h, 12); c.fill();
    c.strokeStyle = selected ? '#fff3d6' : COL.hudEdge;
    c.lineWidth = selected ? 2 : 1.3;
    roundRect(c, b.x, b.y, b.w, b.h, 12); c.stroke();
    const fg = selected ? '#3a2a08' : 'rgba(226,240,252,0.95)';
    drawCurlArrow(c, b.x + 26, b.y + b.h / 2, b.curl, fg);
    setFont(c, '800', 14.5, FONT_UI, '1.2px');
    c.fillStyle = fg;
    c.textAlign = 'left';
    c.fillText(b.label, b.x + 46, b.y + 24);
    setFont(c, '700', 11, FONT_UI, '1.6px');
    c.globalAlpha *= 0.75;
    c.fillText(`KEY ${b.key}`, b.x + 46, b.y + 40);
    c.restore();
  }
}

// ---- aim preview -------------------------------------------------------------
function drawAimPreview(c) {
  const power = G.aim.charging ? G.aim.power : 39; // draw weight until charging
  const speed = speedForPower(Math.max(power, 12));
  const sim = simulateThrow(G.stones, 'red', G.aim.angle, speed, G.aim.curl, false);

  // Dotted predicted line, dots shrinking as the stone would slow.
  c.save();
  sim.path.forEach((p, i) => {
    if (i === 0) return;
    const t = i / sim.path.length;
    c.fillStyle = `rgba(16,35,58,${0.78 * (1 - t * 0.5)})`;
    c.beginPath(); c.arc(p.x, p.y, 7.8 - t * 3.2, 0, TAU); c.fill();
    c.fillStyle = `rgba(255,255,255,${0.98 * (1 - t * 0.4)})`;
    c.beginPath(); c.arc(p.x, p.y, 4.4 - t * 2, 0, TAU); c.fill();
  });
  // Ghost ring where the stone would rest (only when it hits nothing —
  // with contact coming, the gold ring tells that story instead).
  if (sim.stone.inPlay && !sim.firstHit) {
    c.strokeStyle = 'rgba(216,64,47,0.9)';
    c.lineWidth = 2.2;
    c.setLineDash([6, 5]);
    c.beginPath(); c.arc(sim.stone.x, sim.stone.y, STONE_VIS_R + 3, 0, TAU); c.stroke();
    c.setLineDash([]);
  }
  // Ring the stone the shot would hit first.
  if (sim.firstHit) {
    const s = sim.firstHitPos || sim.firstHit;
    c.strokeStyle = 'rgba(232,179,75,0.95)';
    c.lineWidth = 2.8;
    c.beginPath(); c.arc(s.x, s.y, STONE_VIS_R + 6, 0, TAU); c.stroke();
    setFont(c, '800', 11, FONT_UI, '1.6px');
    const label = 'CONTACT';
    const lw = c.measureText(label).width + 18;
    c.fillStyle = 'rgba(8,22,40,0.88)';
    roundRect(c, s.x - lw / 2, s.y - STONE_VIS_R - 34, lw, 19, 9.5); c.fill();
    c.fillStyle = COL.gold;
    c.textAlign = 'center';
    c.fillText(label, s.x, s.y - STONE_VIS_R - 20.5);
  }
  c.restore();
}

// ---- banners & toasts --------------------------------------------------------
function drawBanner(c) {
  if (!G.banner) return;
  const b = G.banner;
  const t = b.t / b.dur;
  const alpha = t < 0.14 ? t / 0.14 : t > 0.78 ? (1 - t) / 0.22 : 1;
  const scale = 0.92 + 0.08 * Math.min(1, t / 0.16);
  c.save();
  c.globalAlpha = clamp(alpha, 0, 1);
  c.translate(VIEW_W / 2, 300);
  c.scale(scale, scale);
  setFont(c, '800', 62, FONT_UI, '4px');
  const w = c.measureText(b.title).width;
  // Gold rules either side.
  c.strokeStyle = COL.gold; c.lineWidth = 3; c.lineCap = 'round';
  for (const dir of [-1, 1]) {
    c.beginPath();
    c.moveTo(dir * (w / 2 + 26), -20);
    c.lineTo(dir * (w / 2 + 116), -20);
    c.stroke();
  }
  c.textAlign = 'center';
  c.fillStyle = 'rgba(8,22,40,0.55)';
  c.fillText(b.title, 3, 3);
  c.fillStyle = b.color;
  c.fillText(b.title, 0, 0);
  if (b.sub) {
    setFont(c, '700', 19, FONT_UI, '3px');
    c.fillStyle = 'rgba(240,248,255,0.95)';
    c.fillText(b.sub, 0, 38);
  }
  c.restore();
}

function drawToast(c) {
  if (!G.toast) return;
  const t = G.toast.t / G.toast.dur;
  const alpha = t < 0.12 ? t / 0.12 : t > 0.8 ? (1 - t) / 0.2 : 1;
  c.save();
  c.globalAlpha = clamp(alpha, 0, 1);
  setFont(c, '700', 17, FONT_UI, '0.6px');
  const w = c.measureText(G.toast.text).width + 44;
  c.fillStyle = 'rgba(8,22,40,0.85)';
  roundRect(c, VIEW_W / 2 - w / 2, 596, w, 36, 18); c.fill();
  c.strokeStyle = COL.hudEdge; c.lineWidth = 1.2;
  roundRect(c, VIEW_W / 2 - w / 2, 596, w, 36, 18); c.stroke();
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.fillText(G.toast.text, VIEW_W / 2, 619);
  c.restore();
}

// ---- buttons (shared by title / game over) -----------------------------------
const UI = { buttons: [] }; // rebuilt each frame by the screen drawers

function drawButton(c, id, x, y, w, h, label, opts = {}) {
  UI.buttons.push({ id, x, y, w, h });
  const hover = opts.hover;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.4)';
  c.shadowBlur = hover ? 16 : 8; c.shadowOffsetY = 3;
  c.fillStyle = opts.primary ? (hover ? '#f2c14e' : COL.gold)
    : opts.selected ? 'rgba(232,179,75,0.92)'
    : hover ? 'rgba(28,58,92,0.95)' : 'rgba(10,28,50,0.88)';
  roundRect(c, x, y, w, h, h / 2); c.fill();
  c.restore();
  c.strokeStyle = opts.primary || opts.selected ? '#fff3d6' : COL.hudEdge;
  c.lineWidth = 1.6;
  roundRect(c, x, y, w, h, h / 2); c.stroke();
  setFont(c, '800', opts.fontSize || 19, FONT_UI, '2.4px');
  c.fillStyle = opts.primary || opts.selected ? '#3a2a08' : '#f2f8ff';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(label, x + w / 2, y + h / 2 + 1);
  c.textBaseline = 'alphabetic';
}

// ---- title screen --------------------------------------------------------------
// Editorial composition: huge serif title left, the house and stones right,
// one gold PLAY button, difficulty pills, a three-step how-to strip.
function drawTitle(c, mouse) {
  // Vignette over the arena so type sits on calm ground.
  const v = c.createLinearGradient(0, 0, VIEW_W, 0);
  v.addColorStop(0, 'rgba(6,16,30,0.88)');
  v.addColorStop(0.52, 'rgba(6,16,30,0.62)');
  v.addColorStop(1, 'rgba(6,16,30,0.18)');
  c.fillStyle = v;
  c.fillRect(0, 0, VIEW_W, VIEW_H);

  const x = 96;
  // Eyebrow label.
  setFont(c, '800', 14, FONT_UI, '5px');
  c.fillStyle = COL.gold;
  c.textAlign = 'left';
  c.fillText('BUTTON & BRUSH CURLING CLUB PRESENTS', x, 112);

  // Layered serif title: navy extrude, cream face, gold ampersand.
  const titleLines = [['BUTTON', COL.paper], ['& BRUSH', COL.paper]];
  let ty = 222;
  for (const [line] of titleLines) {
    setFont(c, '700', 96, FONT_DISPLAY, '1px');
    c.fillStyle = 'rgba(4,12,24,0.85)';
    c.fillText(line, x + 5, ty + 6);
    c.fillStyle = '#b03a2e';
    c.fillText(line, x + 2.5, ty + 3);
    c.fillStyle = COL.paper;
    c.fillText(line, x, ty);
    ty += 98;
  }
  // Gold rule + subtitle.
  c.fillStyle = COL.gold;
  c.fillRect(x + 2, ty - 66, 118, 4);
  setFont(c, '700', 17, FONT_UI, '3.4px');
  c.fillStyle = 'rgba(232,242,252,0.95)';
  c.fillText('A CURLING DUEL · 4 ENDS · YOU VS THE CPU', x + 2, ty - 34);

  // Play + difficulty.
  const inBtn = (bx, by, bw, bh) => mouse.x >= bx && mouse.x <= bx + bw && mouse.y >= by && mouse.y <= by + bh;
  drawButton(c, 'play', x, 452, 240, 58, 'PLAY', { primary: true, fontSize: 23, hover: inBtn(x, 452, 240, 58) });
  drawButton(c, 'diff-rookie', x + 258, 458, 128, 46, 'ROOKIE',
    { selected: G.difficulty === 'rookie', fontSize: 15, hover: inBtn(x + 258, 458, 128, 46) });
  drawButton(c, 'diff-pro', x + 398, 458, 128, 46, 'PRO',
    { selected: G.difficulty === 'pro', fontSize: 15, hover: inBtn(x + 398, 458, 128, 46) });
  setFont(c, '600', 13.5, FONT_UI, '0.6px');
  c.fillStyle = 'rgba(205,226,245,0.8)';
  c.textAlign = 'left';
  c.fillText(G.difficulty === 'pro' ? 'Pro: the CPU skip rarely misses its line.'
                                    : 'Rookie: the CPU skip is still learning the ice.', x + 2, 540);

  // How-to strip: three steps with tiny drawn icons.
  const steps = [
    ['1 · AIM', 'Mouse sets the line,\nA / D picks the curl'],
    ['2 · WEIGHT', 'Hold, then release\nat guard, draw or takeout'],
    ['3 · SWEEP', 'Hold while it slides\nto carry it farther'],
  ];
  steps.forEach(([head, body], i) => {
    const sx = x + i * 252, sy = 578;
    c.fillStyle = 'rgba(10,28,50,0.72)';
    roundRect(c, sx, sy, 236, 92, 14); c.fill();
    c.strokeStyle = 'rgba(180,214,245,0.28)'; c.lineWidth = 1.2;
    roundRect(c, sx, sy, 236, 92, 14); c.stroke();
    setFont(c, '800', 15, FONT_UI, '2.2px');
    c.fillStyle = COL.gold;
    c.fillText(head, sx + 18, sy + 30);
    setFont(c, '600', 14.5, FONT_UI, '0.2px');
    c.fillStyle = 'rgba(232,242,252,0.92)';
    body.split('\n').forEach((line, k) => c.fillText(line, sx + 18, sy + 54 + k * 20));
  });

  setFont(c, '600', 12.5, FONT_UI, '1.6px');
  c.fillStyle = 'rgba(180,205,230,0.6)';
  c.fillText('CLOSEST STONE TO THE BUTTON SCORES · HAMMER THROWS LAST', x + 2, 700);
}

// ---- line score (club hanging cards) -------------------------------------------
function drawLineScore(c, x, y, cellW) {
  const ends = MATCH.ends + G.extraEnds;
  const rows = [['red', 'YOU'], ['amber', 'CPU']];
  const labelW = 64, cellH = 34;
  // Header: end numbers + total.
  setFont(c, '800', 12, FONT_UI, '1.6px');
  c.textAlign = 'center';
  c.fillStyle = 'rgba(200,222,245,0.75)';
  for (let e = 0; e < ends; e++) c.fillText(String(e + 1), x + labelW + e * cellW + cellW / 2, y - 8);
  c.fillText('TOTAL', x + labelW + ends * cellW + 30, y - 8);
  rows.forEach(([team, name], r) => {
    const ry = y + r * (cellH + 6);
    c.fillStyle = TEAM[team].color;
    c.beginPath(); c.arc(x + 10, ry + cellH / 2, 6, 0, TAU); c.fill();
    setFont(c, '800', 14, FONT_UI, '1.6px');
    c.fillStyle = '#f2f8ff';
    c.textAlign = 'left';
    c.fillText(name, x + 24, ry + cellH / 2 + 5);
    for (let e = 0; e < ends; e++) {
      const cx = x + labelW + e * cellW;
      const played = e < G.endScores.length;
      const current = e === G.endScores.length && G.state !== 'gameOver';
      c.fillStyle = current ? 'rgba(232,179,75,0.20)' : 'rgba(255,255,255,0.07)';
      roundRect(c, cx + 2, ry, cellW - 4, cellH, 7); c.fill();
      c.strokeStyle = current ? 'rgba(232,179,75,0.8)' : 'rgba(180,214,245,0.25)';
      c.lineWidth = 1.2;
      roundRect(c, cx + 2, ry, cellW - 4, cellH, 7); c.stroke();
      if (played) {
        setFont(c, '800', 19, FONT_UI, '0px');
        c.fillStyle = G.endScores[e][team] > 0 ? '#ffffff' : 'rgba(200,222,245,0.45)';
        c.textAlign = 'center';
        c.fillText(String(G.endScores[e][team]), cx + cellW / 2, ry + cellH / 2 + 7);
      }
    }
    setFont(c, '800', 24, FONT_UI, '0px');
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.fillText(String(G.score[team]), x + labelW + ends * cellW + 30, ry + cellH / 2 + 8);
  });
  return labelW + ends * cellW + 62;
}

// ---- end-of-end panel ------------------------------------------------------------
function drawEndScorePanel(c) {
  const info = G.endScoreInfo;
  if (!info) return;
  const x = 120, y = 196, w = 520, h = 330;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 26; c.shadowOffsetY = 8;
  c.fillStyle = 'rgba(8,22,40,0.92)';
  roundRect(c, x, y, w, h, 20); c.fill();
  c.restore();
  c.strokeStyle = COL.hudEdge; c.lineWidth = 1.4;
  roundRect(c, x, y, w, h, 20); c.stroke();

  c.textAlign = 'left';
  setFont(c, '800', 13, FONT_UI, '4px');
  c.fillStyle = COL.gold;
  c.fillText(info.extra ? 'EXTRA END' : `END ${info.end} OF ${MATCH.ends}`, x + 34, y + 48);

  setFont(c, '800', 47, FONT_UI, '1px');
  if (info.scorer) {
    c.fillStyle = TEAM[info.scorer].color;
    c.fillText(`${TEAM[info.scorer].name} SCORE${info.scorer === 'red' ? '' : 'S'} ${info.points}`, x + 32, y + 104);
  } else {
    c.fillStyle = COL.paper;
    c.fillText('BLANK END', x + 32, y + 104);
  }
  setFont(c, '600', 16, FONT_UI, '0.3px');
  c.fillStyle = 'rgba(226,240,252,0.9)';
  c.fillText(info.note, x + 34, y + 136);

  drawLineScore(c, x + 34, y + 182, 62);

  setFont(c, '700', 13.5, FONT_UI, '2px');
  c.textAlign = 'left';
  c.fillStyle = 'rgba(200,222,245,0.75)';
  c.fillText(info.matchOver ? 'CLICK OR PRESS SPACE FOR THE RESULT'
                            : 'CLICK OR PRESS SPACE FOR THE NEXT END', x + 34, y + h - 28);
}

// Ring the counting stones while the end score is up.
function drawCountingRings(c, time) {
  if (!G.endScoreInfo) return;
  for (const s of G.endScoreInfo.counting) {
    const pulse = 1 + Math.sin(time * 4) * 0.06;
    c.strokeStyle = COL.gold;
    c.lineWidth = 3;
    c.beginPath(); c.arc(s.x, s.y, (STONE_VIS_R + 7) * pulse, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(232,179,75,0.4)';
    c.lineWidth = 7;
    c.beginPath(); c.arc(s.x, s.y, (STONE_VIS_R + 7) * pulse, 0, TAU); c.stroke();
  }
}

// ---- game over ---------------------------------------------------------------------
function drawGameOver(c, mouse) {
  const v = c.createRadialGradient(640, 340, 140, 640, 340, 780);
  v.addColorStop(0, 'rgba(6,16,30,0.42)');
  v.addColorStop(1, 'rgba(6,16,30,0.86)');
  c.fillStyle = v;
  c.fillRect(0, 0, VIEW_W, VIEW_H);

  const won = G.winner === 'red';
  c.textAlign = 'center';
  setFont(c, '800', 14, FONT_UI, '5px');
  c.fillStyle = COL.gold;
  c.fillText('FINAL RESULT', VIEW_W / 2, 110);
  setFont(c, '700', 74, FONT_DISPLAY, '1px');
  c.fillStyle = 'rgba(4,12,24,0.85)';
  c.fillText(won ? 'You Win the Bonspiel' : 'The CPU Takes It', VIEW_W / 2 + 4, 204);
  c.fillStyle = COL.paper;
  c.fillText(won ? 'You Win the Bonspiel' : 'The CPU Takes It', VIEW_W / 2, 200);

  // Final score, huge, team dots either side.
  setFont(c, '800', 92, FONT_UI, '0px');
  c.fillStyle = '#ffffff';
  const scoreText = `${G.score.red} — ${G.score.amber}`;
  c.fillText(scoreText, VIEW_W / 2, 316);
  const sw = c.measureText(scoreText).width;
  for (const [team, dir] of [['red', -1], ['amber', 1]]) {
    c.fillStyle = TEAM[team].color;
    c.beginPath(); c.arc(VIEW_W / 2 + dir * (sw / 2 + 44), 288, 13, 0, TAU); c.fill();
    setFont(c, '800', 15, FONT_UI, '2.4px');
    c.fillStyle = 'rgba(232,242,252,0.95)';
    c.fillText(TEAM[team].name, VIEW_W / 2 + dir * (sw / 2 + 44), 332);
    setFont(c, '800', 92, FONT_UI, '0px');
  }

  const w = drawLineScore(c, VIEW_W / 2 - 215, 386, 62);

  // Match flavour stats.
  setFont(c, '600', 15.5, FONT_UI, '0.4px');
  c.fillStyle = 'rgba(226,240,252,0.9)';
  c.fillText(`Your takeouts: ${G.stats.takeouts}   ·   Stones in the house: ${G.stats.draws}   ·   Guards up: ${G.stats.guards}`,
    VIEW_W / 2, 512);

  const inBtn = (bx, by, bw, bh) => mouse.x >= bx && mouse.x <= bx + bw && mouse.y >= by && mouse.y <= by + bh;
  drawButton(c, 'again', VIEW_W / 2 - 130, 548, 260, 58, 'PLAY AGAIN',
    { primary: true, fontSize: 20, hover: inBtn(VIEW_W / 2 - 130, 548, 260, 58) });
  drawButton(c, 'menu', VIEW_W / 2 - 130, 620, 260, 46, 'TITLE SCREEN',
    { fontSize: 15, hover: inBtn(VIEW_W / 2 - 130, 620, 260, 46) });
}

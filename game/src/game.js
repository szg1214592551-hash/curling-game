// game.js: input, the match state machine and the main loop.
// Flow: title -> aim / aiAim -> slide (sweep!) -> settle -> next throw,
// and after the last stone of an end: endScore -> next end or gameOver.

'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const TIME_SCALE = clamp(parseFloat(params.get('fast') || '1') || 1, 1, 8);
G.shotMode = params.get('shot');

const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false };
let viewScale = 1, viewOffX = 0, viewOffY = 0;
let chargeTickZone = -1;
let preThrowHouse = [];   // opponent house stones before a throw (takeout watch)
let thrower = null;       // {x, team, alpha} delivery figure
let skipY = SHEET.centerY;
let ambient = null;       // title-screen sliding stone

// ---- canvas sizing -----------------------------------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewScale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  viewOffX = (window.innerWidth - VIEW_W * viewScale) / 2;
  viewOffY = (window.innerHeight - VIEW_H * viewScale) / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);

function toLogical(clientX, clientY) {
  return {
    x: (clientX - viewOffX) / viewScale,
    y: (clientY - viewOffY) / viewScale,
  };
}

// ---- match flow ----------------------------------------------------------------
function startMatch() {
  resetMatch();
  startEnd();
}

function startEnd() {
  G.stones = [];
  G.trails = [];
  G.particles = [];
  G.endScoreInfo = null;
  G.stonesLeft = { red: MATCH.stonesPerEnd, amber: MATCH.stonesPerEnd };
  G.turn = otherTeam(G.hammer); // hammer throws last, so the other team leads
  const label = G.extraEnds > 0 ? 'EXTRA END' : `END ${G.end}`;
  showBanner(label, `${TEAM[G.hammer].name} HAS THE HAMMER`, COL.paper, 1.9);
  setStatus(`${label}. ${TEAM[G.hammer].name} has the hammer.`);
  beginThrow();
}

function beginThrow() {
  if (G.stonesLeft.red === 0 && G.stonesLeft.amber === 0) { finishEnd(); return; }
  const team = G.turn;
  G.lastThrowTeam = team;
  preThrowHouse = G.stones.filter((s) => s.inPlay && s.team !== team && inHouse(s));
  if (team === 'red') {
    G.state = 'aim';
    G.aim.angle = 0;
    G.aim.power = 0;
    G.aim.charging = false;
    chargeTickZone = -1;
    thrower = { x: SHEET.hackX - 54, team, alpha: 1 };
  } else {
    G.state = 'aiAim';
    G.aiPlan = planAiShot();
    G.aiTimer = 1.05;
    thrower = { x: SHEET.hackX - 54, team, alpha: 1 };
  }
}

function throwStone(team, angle, speed, spin) {
  const s = makeStone(team, SHEET.hackX, SHEET.centerY);
  s.vx = Math.cos(angle) * speed;
  s.vy = Math.sin(angle) * speed;
  s.spin = spin;
  s.seed = (rng() * 1e9) | 0;
  s.moving = true;
  G.stones.push(s);
  G.stonesLeft[team]--;
  G.sliding = s;
  G.sweeping = false;
  G.sweepPower = 0;
  G.state = 'slide';
  sndRelease();
  setStatus(`${TEAM[team].name} delivers a stone.`);
}

function finishEnd() {
  const { scorer, points, counting } = scoreEnd(G.stones);
  G.endScores.push({
    red: scorer === 'red' ? points : 0,
    amber: scorer === 'amber' ? points : 0,
  });
  if (scorer) G.score[scorer] += points;

  const endsPlayed = G.endScores.length;
  const matchOver = endsPlayed >= MATCH.ends && G.score.red !== G.score.amber;
  const note = scorer
    ? (scorer === 'red'
        ? (points >= 3 ? 'A big end — the house is yours.' : 'Counting stones ringed in gold.')
        : (points >= 3 ? 'The CPU steals a big one.' : 'The CPU edges the end.'))
    : 'No stones counting. The hammer stays put.';
  G.endScoreInfo = {
    scorer, points, counting, note, matchOver,
    end: Math.min(G.end, MATCH.ends), extra: G.extraEnds > 0,
  };
  // Hammer passes to the team that did not score; a blank end keeps it.
  if (scorer) G.hammer = otherTeam(scorer);
  G.state = 'endScore';
  G.settleTimer = 0;
  if (scorer) sndScore(points);
  setStatus(scorer ? `${TEAM[scorer].name} scores ${points}.` : 'Blank end.');
}

function advanceAfterEnd() {
  const endsPlayed = G.endScores.length;
  if (endsPlayed < MATCH.ends) {
    G.end++;
    startEnd();
  } else if (G.score.red === G.score.amber) {
    G.extraEnds++;
    showBanner('TIED GAME', 'ONE MORE END DECIDES IT', COL.gold, 2.0);
    startEnd();
  } else {
    G.winner = G.score.red > G.score.amber ? 'red' : 'amber';
    G.state = 'gameOver';
    sndGameOver(G.winner === 'red');
    setStatus(G.winner === 'red' ? 'You win the bonspiel.' : 'The CPU takes it.');
  }
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

// ---- per-state updates -----------------------------------------------------------
function updateAim(dt) {
  if (G.aim.charging) {
    G.aim.power = clamp(G.aim.power + dt * (100 / 1.5), 0, 100);
    const zone = G.aim.power < 28 ? 0 : G.aim.power < 39 ? 1 : G.aim.power < 60 ? 2 : 3;
    if (zone !== chargeTickZone) { chargeTickZone = zone; sndChargeTick(G.aim.power); }
  }
  skipY = lerp(skipY, clamp(mouse.y, SHEET.sideTop + 30, SHEET.sideBottom - 30), dt * 6);
}

function updateAiAim(dt) {
  G.aiTimer -= dt;
  const shot = shotStone(G.stones);
  skipY = lerp(skipY, shot ? shot.y : SHEET.centerY, dt * 5);
  if (G.aiTimer <= 0 && G.aiPlan) {
    throwStone('amber', G.aiPlan.angle, G.aiPlan.speed, G.aiPlan.spin);
    G.aiPlan = null;
  }
}

function updateSlide(dt) {
  const stone = G.sliding;
  // Sweeping: the player brushes their own stone; the CPU brushes its own
  // when the stone looks light. Nobody brushes the opponent's stone here.
  let wantSweep = false;
  if (stone && stone.inPlay && stoneSpeed(stone) > 26) {
    if (stone.team === 'red') wantSweep = mouse.down || keys.has(' ');
    else wantSweep = aiWantsSweep(stone);
  }
  G.sweeping = wantSweep;
  G.sweepPower = clamp(G.sweepPower + (wantSweep ? dt * 5 : -dt * 3.4), 0, 1);

  // Physics in fixed substeps so collisions stay honest at any frame rate.
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const events = stepBoard(G.stones, h, G.sweeping ? stone : null);
    for (const e of events) {
      if (e.type === 'hit') {
        sndClack(e.strength);
        if (e.strength > 120) {
          G.impact = {
            x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2,
            age: 0, strength: e.strength, seed: (rng() * 1e9) | 0,
          };
        }
        if (e.strength > 130) {
          spawnSpray((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2,
            Math.min(16, 4 + e.strength / 26), 'rgba(255,255,255,0.95)', 130);
        }
      }
    }
  }

  // Brush trail: record the polished path while sweeping.
  if (G.sweeping && stone && stone.inPlay) {
    let trail = G.trails[G.trails.length - 1];
    if (!trail || trail.closed) {
      trail = { points: [], life: 1, closed: false };
      G.trails.push(trail);
    }
    const last = trail.points[trail.points.length - 1];
    if (!last || dist(stone.x, stone.y, last.x, last.y) > 9) {
      trail.points.push({ x: stone.x, y: stone.y });
    }
    if (rng() < 0.75) {
      spawnSpray(stone.x + 16, stone.y + (rng() - 0.5) * 26, 1,
        'rgba(255,246,214,0.95)', 36);
    }
  } else {
    const trail = G.trails[G.trails.length - 1];
    if (trail) trail.closed = true;
  }

  // Thrower slides out with the stone, then stands at the hog line.
  if (thrower && stone) {
    thrower.x = Math.min(stone.x - 42, SHEET.hogX - 26);
  }

  if (!boardMoving(G.stones)) {
    G.state = 'settle';
    G.settleTimer = 0.62;
    G.sweeping = false;
    settleThrow();
  }
}

// The delivered stone has stopped: apply the hog rule, call the shot.
function settleThrow() {
  const stone = G.sliding;
  const team = G.lastThrowTeam;
  if (stone && hogViolation(stone)) {
    stone.inPlay = false;
    stone.fade = 0.35;
    if (team === 'red') { G.stats.hogged++; showToast('Hog line — stone removed'); sndHog(); }
    else showToast('CPU hogs it — stone removed');
    G.sliding = null;
    return;
  }
  // Takeout watch: opponent house stones that are no longer in the house.
  const removed = preThrowHouse.filter((s) => !s.inPlay || !inHouse(s));
  const wasShot = preThrowHouse.length > 0 &&
    removed.includes(preThrowHouse.reduce((a, b) => (distToButton(a) < distToButton(b) ? a : b)));
  if (removed.length > 0) {
    if (team === 'red') {
      G.stats.takeouts += removed.length;
      showToast(wasShot ? 'Takeout! Shot stone gone' : 'Takeout!');
      sndCrowd(wasShot);
    } else {
      showToast('CPU takes yours out');
    }
  } else if (stone && stone.inPlay && inHouse(stone)) {
    if (team === 'red') G.stats.draws++;
    if (shotStone(G.stones) === stone) {
      showToast(team === 'red' ? 'Shot stone — closest to the button' : 'CPU sits shot stone');
    }
  } else if (stone && stone.inPlay && stone.x > SHEET.hogX &&
             stone.x < SHEET.teeX - SHEET.houseR[0] &&
             Math.abs(stone.y - SHEET.centerY) < 120) {
    if (team === 'red') { G.stats.guards++; showToast('Guard is up'); }
  } else if (stone && !stone.inPlay) {
    showToast(team === 'red' ? 'Through the house and gone' : 'CPU puts it through');
  }
  G.sliding = null;
}

function updateSettle(dt) {
  G.settleTimer -= dt;
  if (G.settleTimer > 0) return;
  G.turn = otherTeam(G.lastThrowTeam);
  // A team out of stones passes; the other keeps throwing (hammer end).
  if (G.stonesLeft[G.turn] === 0 && G.stonesLeft[otherTeam(G.turn)] > 0) {
    G.turn = otherTeam(G.turn);
  }
  beginThrow();
}

// ---- title ambient stone ---------------------------------------------------------
function updateAmbient(dt) {
  if (!ambient) {
    ambient = { stone: makeStone('red', 150, 428), trail: { points: [], life: 1, closed: false } };
    ambient.stone.vx = 205; ambient.stone.spin = 1; ambient.stone.seed = 42;
    G.trails = [ambient.trail];
  }
  const s = ambient.stone;
  stepStone(s, dt, s.x > 420 && s.x < 880);
  const last = ambient.trail.points[ambient.trail.points.length - 1];
  if (s.x > 420 && s.x < 900 && (!last || dist(s.x, s.y, last.x, last.y) > 9)) {
    ambient.trail.points.push({ x: s.x, y: s.y });
  }
  if (stoneSpeed(s) === 0 || s.x > 1180) ambient = null;
}

// ---- broadcast camera ------------------------------------------------------------
// The world layer (sheet, stones, figures) is drawn through a camera; the
// HUD and screens stay in screen space. Aiming keeps the full sheet
// (zoom 1, so mouse geometry is untouched); once a stone is away the
// camera pushes in and follows it to the house, like a TV rink shot.
function clampCam() {
  const halfW = VIEW_W / 2 / G.cam.zoom;
  const halfH = VIEW_H / 2 / G.cam.zoom;
  G.cam.x = clamp(G.cam.x, halfW - 50, VIEW_W - halfW + 50);
  G.cam.y = clamp(G.cam.y, halfH - 40, VIEW_H - halfH + 40);
}

function updateCamera(dt) {
  let tx = 640, ty = 360, tz = 1;
  if (G.state === 'title') { tx = 720; tz = 1.12; }
  else if (G.state === 'slide' && G.sliding) {
    const s = G.sliding;
    tx = s.x + 215;                       // look ahead toward the house
    ty = 360 + (s.y - 360) * 0.3;
    tz = s.x < SHEET.hogX ? 1.06 : 1.45;  // push in past the hog line
  } else if (G.state === 'settle') { tx = 850; tz = 1.32; }
  else if (G.state === 'endScore') { tx = 838; tz = 1.3; }
  const kp = 1 - Math.exp(-dt * 3.1);
  const kz = 1 - Math.exp(-dt * 2.2);
  G.cam.x = lerp(G.cam.x, tx, kp);
  G.cam.y = lerp(G.cam.y, ty, kp);
  G.cam.zoom = lerp(G.cam.zoom, tz, kz);
  clampCam();
}

// ---- rendering -------------------------------------------------------------------
function render() {
  ctx.save();
  ctx.translate(viewOffX, viewOffY);
  ctx.scale(viewScale, viewScale);
  UI.buttons = [];

  // World layer through the broadcast camera.
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(G.cam.zoom, G.cam.zoom);
  ctx.translate(-G.cam.x, -G.cam.y);
  ctx.drawImage(bgCanvas, 0, 0, VIEW_W, VIEW_H);
  drawTrails(ctx);

  if (G.state === 'aim') drawAimPreview(ctx);
  if (G.state === 'aiAim' && G.aiPlan) drawAiAimLine(ctx);

  // Skip figure at the house end, standing where the shot is called.
  if (G.state !== 'title' && G.state !== 'gameOver') {
    drawFigure(ctx, 1189, skipY, G.turn === 'red' ? 'red' : 'amber', { faceLeft: true });
  }
  // Thrower at the hack while aiming / just delivered.
  if (thrower && (G.state === 'aim' || G.state === 'aiAim' || G.state === 'slide')) {
    drawFigure(ctx, thrower.x, SHEET.centerY + 36, thrower.team, { lean: 0.22 });
  }
  // The stone about to be delivered, sitting in the hack.
  if (G.state === 'aim' || G.state === 'aiAim') {
    const s = makeStone(G.turn, SHEET.hackX, SHEET.centerY);
    s.angle = G.turn === 'red' ? G.aim.curl * 0.5 : (G.aiPlan ? G.aiPlan.spin * 0.5 : 0.5);
    s.seed = 99;
    drawStone(ctx, s);
  }

  // Stones, painter-sorted so overlaps look right.
  const sorted = [...G.stones].sort((a, b) => a.y - b.y);
  for (const s of sorted) if (s.fade > 0.02) drawStone(ctx, s);
  if (G.state === 'title' && ambient) drawStone(ctx, ambient.stone);

  if (G.sweeping && G.sliding && G.sliding.inPlay) {
    const sweeper = drawBroom(ctx, G.sliding, G.sweepPower, G.time);
    // The classic call, in a pill above the sweeper.
    if (sweeper) {
      setFont(ctx, '800', 14, FONT_UI, '2px');
      const label = 'HURRY HARD!';
      const lw = ctx.measureText(label).width + 26;
      ctx.fillStyle = 'rgba(8,22,40,0.88)';
      roundRect(ctx, sweeper.x - lw / 2, sweeper.y - 58, lw, 24, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(232,179,75,0.8)'; ctx.lineWidth = 1.2;
      roundRect(ctx, sweeper.x - lw / 2, sweeper.y - 58, lw, 24, 12); ctx.stroke();
      ctx.fillStyle = COL.gold;
      ctx.textAlign = 'center';
      ctx.fillText(label, sweeper.x, sweeper.y - 41.5);
    }
  }
  drawParticles(ctx);
  drawImpact(ctx);
  if (G.state === 'endScore') drawCountingRings(ctx, G.time);
  ctx.restore(); // end of camera world layer

  // Broadcast scrims: dark gradients top and bottom so the HUD and bottom
  // bar sit on calm ground even when the camera pushes in on the ice.
  const topScrim = ctx.createLinearGradient(0, 0, 0, 132);
  topScrim.addColorStop(0, 'rgba(6,16,30,0.85)');
  topScrim.addColorStop(1, 'rgba(6,16,30,0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, VIEW_W, 132);
  const botScrim = ctx.createLinearGradient(0, 556, 0, 640);
  botScrim.addColorStop(0, 'rgba(6,16,30,0)');
  botScrim.addColorStop(1, 'rgba(6,16,30,0.55)');
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, 556, VIEW_W, 84);
  // Lower-third bar behind the bottom UI, TV-graphics style: when the
  // camera pushes in, the boards slide behind it instead of colliding
  // with the hint, meter and curl buttons.
  const bar = ctx.createLinearGradient(0, 634, 0, VIEW_H);
  bar.addColorStop(0, 'rgba(6,16,30,0.72)');
  bar.addColorStop(1, 'rgba(4,12,24,0.95)');
  ctx.fillStyle = bar;
  ctx.fillRect(0, 634, VIEW_W, VIEW_H - 634);
  ctx.fillStyle = 'rgba(232,179,75,0.38)';
  ctx.fillRect(0, 634, VIEW_W, 1.6);

  if (G.state !== 'title') {
    drawHud(ctx);
    drawBottomBar(ctx);
  }
  drawBanner(ctx);
  drawToast(ctx);

  if (G.state === 'title') drawTitle(ctx, mouse);
  if (G.state === 'endScore') drawEndScorePanel(ctx);
  if (G.state === 'gameOver') drawGameOver(ctx, mouse);

  ctx.restore();
}

function drawAiAimLine(c) {
  // A faint dotted line while the CPU skip reads the ice.
  const a = G.aiPlan.angle;
  c.save();
  c.fillStyle = 'rgba(194,127,10,0.55)';
  for (let d = 40; d < 780; d += 34) {
    const x = SHEET.hackX + Math.cos(a) * d;
    const y = SHEET.centerY + Math.sin(a) * d;
    c.beginPath(); c.arc(x, y, 3, 0, TAU); c.fill();
  }
  c.restore();
}

// ---- input -------------------------------------------------------------------------
const keys = new Set();

function pressAction() {
  initAudio();
  if (G.shotMode) return;
  // Buttons first (title / game over).
  for (const b of UI.buttons) {
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) {
      sndClick();
      if (b.id === 'play') startMatch();
      else if (b.id === 'again') startMatch();
      else if (b.id === 'menu') { G.state = 'title'; ambient = null; }
      else if (b.id === 'diff-rookie') G.difficulty = 'rookie';
      else if (b.id === 'diff-pro') G.difficulty = 'pro';
      return;
    }
  }
  if (G.state === 'aim') {
    // Curl buttons are clickable too.
    for (const b of CURL_BTNS) {
      if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) {
        G.aim.curl = b.curl;
        sndClick();
        return;
      }
    }
    G.aim.charging = true;
    G.aim.power = 0;
    chargeTickZone = -1;
  } else if (G.state === 'endScore') {
    advanceAfterEnd();
  }
}

function releaseAction() {
  if (G.shotMode) return;
  if (G.state === 'aim' && G.aim.charging) {
    G.aim.charging = false;
    const speed = speedForPower(Math.max(G.aim.power, 6));
    throwStone('red', G.aim.angle, speed, G.aim.curl);
  }
}

canvas.addEventListener('mousemove', (e) => {
  const p = toLogical(e.clientX, e.clientY);
  mouse.x = p.x; mouse.y = p.y;
  if (G.state === 'aim' && !G.shotMode) {
    const a = Math.atan2(p.y - SHEET.centerY, Math.max(60, p.x - SHEET.hackX));
    G.aim.angle = clamp(a, -0.14, 0.14);
  }
});
canvas.addEventListener('mousedown', (e) => {
  const p = toLogical(e.clientX, e.clientY);
  mouse.x = p.x; mouse.y = p.y; mouse.down = true;
  pressAction();
});
window.addEventListener('mouseup', () => { mouse.down = false; releaseAction(); });
canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const t = e.touches[0];
  const p = toLogical(t.clientX, t.clientY);
  mouse.x = p.x; mouse.y = p.y; mouse.down = true;
  if (G.state === 'aim') {
    G.aim.angle = clamp(Math.atan2(p.y - SHEET.centerY, Math.max(60, p.x - SHEET.hackX)), -0.14, 0.14);
  }
  pressAction();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  const t = e.touches[0];
  const p = toLogical(t.clientX, t.clientY);
  mouse.x = p.x; mouse.y = p.y;
  if (G.state === 'aim' && !G.aim.charging) {
    G.aim.angle = clamp(Math.atan2(p.y - SHEET.centerY, Math.max(60, p.x - SHEET.hackX)), -0.14, 0.14);
  }
}, { passive: false });
canvas.addEventListener('touchend', (e) => {
  e.preventDefault();
  mouse.down = false;
  releaseAction();
}, { passive: false });

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.repeat) return;
  keys.add(k === ' ' ? ' ' : k);
  initAudio();
  if (G.shotMode) return;
  if (k === 'm') setMuted(!G.muted);
  if (G.state === 'aim') {
    if (k === 'a' || k === 'arrowleft') { G.aim.curl = -1; sndClick(); }
    if (k === 'd' || k === 'arrowright') { G.aim.curl = 1; sndClick(); }
    if (k === ' ' && !G.aim.charging) {
      e.preventDefault();
      G.aim.charging = true; G.aim.power = 0; chargeTickZone = -1;
    }
    if (k === 'arrowup') G.aim.angle = clamp(G.aim.angle - 0.004, -0.14, 0.14);
    if (k === 'arrowdown') G.aim.angle = clamp(G.aim.angle + 0.004, -0.14, 0.14);
  } else if (G.state === 'endScore' && (k === ' ' || k === 'enter')) {
    e.preventDefault();
    advanceAfterEnd();
  } else if (G.state === 'title' && (k === ' ' || k === 'enter')) {
    e.preventDefault();
    startMatch();
  } else if (G.state === 'gameOver' && k === 'r') {
    startMatch();
  }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k === ' ' ? ' ' : k);
  if (k === ' ' && G.state === 'aim' && G.aim.charging && !mouse.down) releaseAction();
});

// ---- screenshot scenes (?shot=cover|title|aim|score) -------------------------------
// Deterministic mid-game boards so the entry screenshots are real renders of
// this exact code, composed to show the whole game at a glance.
function placeStone(team, x, y, angle) {
  const s = makeStone(team, x, y);
  s.angle = angle || 0;
  s.seed = (x * 31 + y * 17) | 0;
  s.touched = true;
  G.stones.push(s);
  return s;
}

function setupShotScene(name) {
  resetMatch();
  G.time = 2.35; // frozen clock: broom phase, ring pulse, all deterministic
  if (name === 'title') {
    G.state = 'title';
    G.cam = { x: 720, y: 360, zoom: 1.12 };
    placeStone('amber', SHEET.teeX - 16, SHEET.teeY + 12, 0.7);
    placeStone('red', SHEET.teeX + 42, SHEET.teeY - 34, 2.1);
    placeStone('amber', SHEET.teeX - 62, SHEET.teeY - 58, 1.2);
    placeStone('red', SHEET.teeX - 190, SHEET.teeY - 6, 0.3);
    ambient = { stone: makeStone('red', 690, 438), trail: { points: [], life: 1, closed: false } };
    ambient.stone.vx = 150; ambient.stone.vy = -26; ambient.stone.spin = -1; ambient.stone.seed = 42;
    for (let i = 0; i <= 14; i++) {
      ambient.trail.points.push({ x: 470 + i * 16, y: 466 - i * 2.1 - Math.sin(i / 3) * 3 });
    }
    G.trails = [ambient.trail];
    return;
  }
  if (name === 'cover') {
    // End 3, hammer stone at takeout contact: the red stone has just
    // cracked into amber's shot stone, sweepers still working it, brush
    // trail curving in from the hog line. Camera pushed in on the house,
    // exactly where the follow-cam ends up in a real delivery.
    G.end = 3; G.score = { red: 3, amber: 2 };
    G.endScores = [{ red: 2, amber: 0 }, { red: 1, amber: 2 }];
    G.hammer = 'red'; G.turn = 'red';
    G.stonesLeft = { red: 1, amber: 0 };
    G.cam = { x: 800, y: 356, zoom: 1.28 };
    const shot = placeStone('amber', SHEET.teeX - 30, SHEET.teeY + 6, 0.7); // shot stone, just struck
    shot.vx = 168; shot.vy = -44; shot.moving = true;
    placeStone('red', SHEET.teeX + 58, SHEET.teeY - 38, 2.2);
    placeStone('amber', SHEET.teeX + 46, SHEET.teeY - 98, 1.1);
    placeStone('red', SHEET.teeX - 270, SHEET.teeY - 98, 0.4);    // corner guard
    placeStone('amber', SHEET.teeX - 150, SHEET.teeY + 110, 2.8);
    placeStone('amber', 602, 472, 1.9);                            // long guard, left frame
    const sliding = placeStone('red', 989, 373, 1.9);
    sliding.vx = 254; sliding.vy = -62; sliding.spin = -1; sliding.moving = true;
    G.sliding = sliding;
    G.lastThrowTeam = 'red';
    G.state = 'slide';
    G.sweeping = true; G.sweepPower = 1;
    G.impact = { x: 1003, y: 369, age: 0.2, strength: 260, seed: 777 };
    // Frozen spray off the contact point.
    const sprayRand = makeRng(4242);
    for (let i = 0; i < 16; i++) {
      const a = sprayRand() * TAU, d = 16 + sprayRand() * 46;
      G.particles.push({
        x: 1003 + Math.cos(a) * d, y: 369 + Math.sin(a) * d * 0.8,
        vx: 0, vy: 0, life: 0.1, maxLife: 0.8,
        size: 1 + sprayRand() * 2.1, color: 'rgba(255,255,255,0.95)',
      });
    }
    const trail = { points: [], life: 1, closed: false };
    for (let i = 0; i <= 34; i++) {
      const t = i / 34;
      trail.points.push({
        x: lerp(512, 982, t),
        y: lerp(324, 372, t) + Math.sin(t * Math.PI) * 16,
      });
    }
    G.trails = [trail];
    thrower = { x: SHEET.hogX - 26, team: 'red', alpha: 1 };
    skipY = SHEET.teeY - 8;
    return;
  }
  if (name === 'aim') {
    // End 2: lining up a takeout on the amber shot stone, weight charging.
    G.end = 2; G.score = { red: 2, amber: 1 };
    G.endScores = [{ red: 2, amber: 1 }];
    G.hammer = 'amber'; G.turn = 'red';
    G.stonesLeft = { red: 2, amber: 2 };
    G.cam = { x: 640, y: 360, zoom: 1 }; // full sheet while aiming
    placeStone('amber', SHEET.teeX - 12, SHEET.teeY + 16, 0.9);
    placeStone('red', SHEET.teeX + 52, SHEET.teeY + 44, 2.4);
    placeStone('amber', SHEET.teeX - 198, SHEET.teeY - 46, 0.2);
    placeStone('red', SHEET.teeX - 84, SHEET.teeY - 66, 1.6);
    G.state = 'aim';
    const target = G.stones[0];
    const solved = solveTakeout(target, -1, 1.3);
    G.aim.angle = solved.angle;
    G.aim.curl = -1;
    G.aim.charging = true;
    G.aim.power = 57;
    thrower = { x: SHEET.hackX - 54, team: 'red', alpha: 1 };
    skipY = SHEET.teeY + 14;
    return;
  }
  if (name === 'score') {
    // End 2 just scored: two red stones counting, ringed in gold, camera
    // settled on the house behind the panel.
    G.end = 2; G.score = { red: 2, amber: 2 };
    G.endScores = [{ red: 0, amber: 2 }, { red: 2, amber: 0 }];
    G.hammer = 'amber'; G.turn = 'red';
    G.stonesLeft = { red: 0, amber: 0 };
    G.cam = { x: 838, y: 360, zoom: 1.3 };
    const c1 = placeStone('red', SHEET.teeX - 10, SHEET.teeY + 8, 0.5);
    const c2 = placeStone('red', SHEET.teeX + 38, SHEET.teeY - 30, 2.0);
    placeStone('amber', SHEET.teeX - 72, SHEET.teeY + 40, 1.3);
    placeStone('amber', SHEET.teeX + 84, SHEET.teeY + 58, 2.9);
    placeStone('red', SHEET.teeX - 196, SHEET.teeY - 2, 0.1);
    G.endScoreInfo = {
      scorer: 'red', points: 2, counting: [c1, c2],
      note: 'Counting stones ringed in gold.',
      matchOver: false, end: 2, extra: false,
    };
    G.state = 'endScore';
    skipY = SHEET.teeY;
  }
}

// ---- main loop -----------------------------------------------------------------------
let lastTime = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastTime) / 1000) * TIME_SCALE;
  lastTime = now;

  if (!G.shotMode) {
    G.time += dt;
    if (G.state === 'title') updateAmbient(dt);
    else if (G.state === 'aim') updateAim(dt);
    else if (G.state === 'aiAim') updateAiAim(dt);
    else if (G.state === 'slide') updateSlide(dt);
    else if (G.state === 'settle') updateSettle(dt);
    updateCamera(dt);
    if (G.banner) { G.banner.t += dt; if (G.banner.t >= G.banner.dur) G.banner = null; }
    if (G.toast) { G.toast.t += dt; if (G.toast.t >= G.toast.dur) G.toast = null; }
    if (G.impact) { G.impact.age += dt; if (G.impact.age > 0.5) G.impact = null; }
    for (const trail of G.trails) if (trail.closed) trail.life -= dt / 22;
    G.trails = G.trails.filter((t) => t.life > 0);
    for (const p of G.particles) {
      p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt;
    }
    G.particles = G.particles.filter((p) => p.life < p.maxLife);
    for (const s of G.stones) if (!s.inPlay && s.fade > 0.35) s.fade = Math.max(0.35, s.fade - dt * 1.4);
  }
  // In shot mode nothing ages: the staged scene renders identically
  // whenever the screenshot is taken.

  const maxSpeed = G.stones.reduce((m, s) => Math.max(m, s.inPlay ? stoneSpeed(s) : 0), 0);
  updateLoops(maxSpeed, G.sweeping ? G.sweepPower : 0);

  // Letterbox surround.
  ctx.fillStyle = '#081426';
  ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
  render();
}

// ---- boot ------------------------------------------------------------------------------
buildBackground();
resize();
if (G.shotMode) setupShotScene(G.shotMode);
requestAnimationFrame(frame);

// Small handle for automated play-testing (state reads + forced throws).
window.BB = {
  G,
  startMatch,
  throwNow(power, angleDeg, curl) {
    if (G.state !== 'aim') return false;
    G.aim.curl = curl || 1;
    throwStone('red', (angleDeg || 0) * Math.PI / 180, speedForPower(power), G.aim.curl);
    return true;
  },
  summary() {
    return {
      state: G.state, end: G.end, score: { ...G.score },
      hammer: G.hammer, turn: G.turn,
      stonesLeft: { ...G.stonesLeft },
      stonesInPlay: G.stones.filter((s) => s.inPlay).length,
      winner: G.winner,
    };
  },
};

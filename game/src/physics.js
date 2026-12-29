// physics.js: how stones slide, curl, collide and score.
// One integrator (stepStone) drives the live game, the aim preview and the
// CPU's shot planning, so what the preview promises is what the ice does.

'use strict';

function makeStone(team, x, y) {
  return {
    x, y, vx: 0, vy: 0, team,
    spin: 1, angle: 0,          // handle rotation, radians
    inPlay: true, touched: false, moving: false,
    fade: 1, born: G.time,
  };
}

function stoneSpeed(s) { return Math.hypot(s.vx, s.vy); }
function distToButton(s) { return dist(s.x, s.y, SHEET.teeX, SHEET.teeY); }
function inHouse(s) { return s.inPlay && distToButton(s) <= SHEET.houseR[0] + STONE_R; }

// Advance one stone by dt. `sweeping` polishes the ice in front of it:
// less friction, straighter line — the whole point of the brush.
function stepStone(s, dt, sweeping) {
  const speed = stoneSpeed(s);
  if (speed <= 0) return;
  const ux = s.vx / speed, uy = s.vy / speed;

  // Curl: lateral acceleration, stronger as the stone slows (real ice
  // behaviour and the reason late sweeping can still bend a line).
  const curlAccel = (s.spin * PHYS.curlK) / (speed + PHYS.curlSoft) *
    (sweeping ? PHYS.sweepCurl : 1);
  // Perpendicular to travel; spin +1 curls right of the line (screen-clockwise).
  s.vx += -uy * curlAccel * dt;
  s.vy += ux * curlAccel * dt;

  // Friction opposes travel.
  const friction = PHYS.friction * (sweeping ? PHYS.sweepFriction : 1);
  const newSpeed = Math.max(0, speed - friction * dt);
  const sp2 = stoneSpeed(s);
  if (sp2 > 0) { s.vx *= newSpeed / sp2; s.vy *= newSpeed / sp2; }

  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.angle += s.spin * dt * (0.55 + speed / 900); // handle turns as it travels
  if (newSpeed < PHYS.stopSpeed && speed < 60) { s.vx = 0; s.vy = 0; }
}

// Equal-mass circle collision with a little energy loss. Returns impact
// strength (closing speed) for sound/particles, or 0 when they only touch.
function collidePair(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const minD = STONE_R * 2;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minD * minD || d2 === 0) return 0;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  // Separate the overlap so stones never interpenetrate.
  const push = (minD - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  // Exchange the normal component of velocity (equal masses).
  const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
  const closing = -(rvx * nx + rvy * ny);
  if (closing <= 0) return 0;
  const impulse = (closing * (1 + PHYS.restitution)) / 2;
  a.vx -= impulse * nx; a.vy -= impulse * ny;
  b.vx += impulse * nx; b.vy += impulse * ny;
  a.touched = b.touched = true;
  // A glancing hit spins the struck stone a touch.
  b.spin = clamp(b.spin + (rvx * ny - rvy * nx) * 0.002, -1.4, 1.4);
  return closing;
}

// A stone is out when it leaves the sheet sideways or past the back line.
function outOfBounds(s) {
  return s.y < SHEET.sideTop - STONE_R * 0.4 ||
         s.y > SHEET.sideBottom + STONE_R * 0.4 ||
         s.x > SHEET.backX + STONE_R;
}

// Step every stone in `stones` (the live game passes G.stones; planning
// passes a cloned board). `sweepStone` is the one being brushed, if any.
// Returns events: [{type:'hit', a, b, strength}] for sound and spray.
function stepBoard(stones, dt, sweepStone) {
  const events = [];
  for (const s of stones) {
    if (!s.inPlay) continue;
    stepStone(s, dt, s === sweepStone);
    if (outOfBounds(s)) { s.inPlay = false; s.vx = 0; s.vy = 0; events.push({ type: 'out', stone: s }); }
  }
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;
      const strength = collidePair(a, b);
      if (strength > 4) events.push({ type: 'hit', a, b, strength });
    }
  }
  return events;
}

function boardMoving(stones) {
  return stones.some((s) => s.inPlay && stoneSpeed(s) > 0);
}

// Hog-line rule: a delivered stone that stops short of the far hog line
// without touching anything is removed. Returns true when it must go.
function hogViolation(s) {
  return s.inPlay && !s.touched && s.x + STONE_R < SHEET.hogX;
}

// Who is shot stone (closest to the button, in the house) right now?
function shotStone(stones) {
  let best = null, bestD = Infinity;
  for (const s of stones) {
    if (!inHouse(s)) continue;
    const d = distToButton(s);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

// End scoring: the team with shot stone scores one per stone closer to the
// button than the opponent's best. Blank end when the house is empty.
function scoreEnd(stones) {
  const inH = stones.filter(inHouse)
    .map((s) => ({ s, d: distToButton(s) }))
    .sort((p, q) => p.d - q.d);
  if (inH.length === 0) return { scorer: null, points: 0, counting: [] };
  const scorer = inH[0].s.team;
  const counting = [];
  for (const { s } of inH) {
    if (s.team !== scorer) break;
    counting.push(s);
  }
  return { scorer, points: counting.length, counting };
}

// Simulate a delivery on a cloned board. Returns the resting board, the
// delivered stone's path (for the aim preview) and what it first touched.
// The CPU plans with this; the preview draws with it. `sweep` = brush the
// whole way (preview shows the unswept line; sweeping only helps).
function simulateThrow(stones, team, angle, speed, spin, sweep) {
  const board = stones.filter((s) => s.inPlay).map((s) => ({ ...s }));
  const stone = makeStone(team, SHEET.hackX, SHEET.centerY);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  board.push(stone);
  const path = [{ x: stone.x, y: stone.y }];
  let firstHit = null;
  let firstHitPos = null; // where the struck stone stood at contact
  const dt = 1 / 240;
  for (let t = 0; t < 9 && boardMoving(board); t += dt) {
    const events = stepBoard(board, dt, sweep ? stone : null);
    for (const e of events) {
      if (e.type === 'hit' && !firstHit && (e.a === stone || e.b === stone)) {
        firstHit = e.a === stone ? e.b : e.a;
        firstHitPos = { x: firstHit.x, y: firstHit.y };
      }
    }
    if (path.length === 0 || dist(stone.x, stone.y, path[path.length - 1].x, path[path.length - 1].y) > 26) {
      path.push({ x: stone.x, y: stone.y });
    }
  }
  if (hogViolation(stone)) stone.inPlay = false;
  return { board, stone, path, firstHit, firstHitPos };
}

// Release speed that stops a stone after travelling `distance` unswept.
function speedForDistance(distance) {
  return Math.sqrt(2 * PHYS.friction * Math.max(0, distance));
}
function powerForSpeed(speed) {
  return clamp(((speed - PHYS.powerMinSpeed) /
    (PHYS.powerMaxSpeed - PHYS.powerMinSpeed)) * 100, 0, 100);
}
function speedForPower(power) {
  return PHYS.powerMinSpeed +
    (clamp(power, 0, 100) / 100) * (PHYS.powerMaxSpeed - PHYS.powerMinSpeed);
}

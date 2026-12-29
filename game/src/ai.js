// ai.js: the CPU skip. It plans the way a curler does — look at the house,
// name a few candidate shots (draw, guard, takeout, freeze), simulate each
// on the real physics, score the board it leaves, play the best one with a
// human-sized error so it can be beaten.

'use strict';

// How good is this board for `team`? Counting stones and shot stone matter
// most; guards in front of the house are worth a little; being buried
// behind a guard is worth a little more.
function evaluateBoard(stones, team) {
  const foe = otherTeam(team);
  const { scorer, points } = scoreEnd(stones);
  let value = 0;
  if (scorer === team) value += 2.2 + points * 1.5;
  if (scorer === foe) value -= 2.2 + points * 1.5;

  for (const s of stones) {
    if (!s.inPlay) continue;
    const d = distToButton(s);
    const mine = s.team === team;
    if (inHouse(s)) {
      // Closer to the button is better, whoever holds shot.
      value += (mine ? 1 : -1) * (1.15 - d / (SHEET.houseR[0] + STONE_R)) * 0.9;
    } else if (s.x > SHEET.hogX && s.x < SHEET.teeX - SHEET.houseR[0] - 6 &&
               Math.abs(s.y - SHEET.centerY) < 120) {
      value += mine ? 0.34 : -0.34; // a guard on the centre line
    }
  }
  return value;
}

// Solve (angle, speed) to deliver a stone to rest near (tx, ty) with the
// given curl, by simulating and nudging. Curl bends the line, so the aim
// point sits off to the side; three passes get within a few pixels.
function solveDraw(tx, ty, spin) {
  let angle = Math.atan2(ty - SHEET.centerY, tx - SHEET.hackX);
  let speed = speedForDistance(dist(SHEET.hackX, SHEET.centerY, tx, ty));
  for (let i = 0; i < 4; i++) {
    const { stone } = simulateThrow([], 'amber', angle, speed, spin, false);
    const errY = ty - stone.y;
    const errX = tx - stone.x;
    angle += errY / Math.max(300, tx - SHEET.hackX);
    speed *= 1 + clamp(errX / Math.max(300, tx - SHEET.hackX), -0.08, 0.08) * 0.6;
  }
  return { angle, speed };
}

// Solve a takeout: hit `target` full enough to remove it. Aim through the
// stone with takeout weight; curl compensation comes from simulation.
function solveTakeout(target, spin, weight) {
  let angle = Math.atan2(target.y - SHEET.centerY, target.x - SHEET.hackX);
  const speed = speedForDistance(dist(SHEET.hackX, SHEET.centerY, target.x, target.y)) * weight;
  for (let i = 0; i < 4; i++) {
    const { path } = simulateThrow([], 'amber', angle, speed, spin, false);
    // Where does the path cross the target's x? Correct the line by that gap.
    let crossY = null;
    for (let k = 1; k < path.length; k++) {
      if (path[k - 1].x <= target.x && path[k].x >= target.x) {
        const t = (target.x - path[k - 1].x) / Math.max(1, path[k].x - path[k - 1].x);
        crossY = lerp(path[k - 1].y, path[k].y, t);
        break;
      }
    }
    if (crossY === null) break;
    angle += (target.y - crossY) / Math.max(300, target.x - SHEET.hackX);
  }
  return { angle, speed };
}

function planAiShot() {
  const team = 'amber';
  const foe = 'red';
  const stones = G.stones;
  const shot = shotStone(stones);
  const left = G.stonesLeft[team];
  const foeLeft = G.stonesLeft[foe];
  const lastStone = left === 1;
  const candidates = [];

  const addCandidate = (kind, angle, speed, spin) => {
    candidates.push({ kind, angle, speed, spin });
  };

  // Draws: to the button, behind it, and to either side of the 4-foot.
  const drawTargets = [
    [SHEET.teeX, SHEET.teeY],
    [SHEET.teeX + 34, SHEET.teeY],
    [SHEET.teeX - 6, SHEET.teeY - 44],
    [SHEET.teeX - 6, SHEET.teeY + 44],
    [SHEET.teeX - 52, SHEET.teeY],
  ];
  for (const [tx, ty] of drawTargets) {
    for (const spin of [1, -1]) {
      const { angle, speed } = solveDraw(tx, ty, spin);
      addCandidate('draw', angle, speed, spin);
    }
  }

  // Guards: centre line and corners, worth more with hammer / early stones.
  const guardTargets = [
    [SHEET.teeX - 196, SHEET.centerY],
    [SHEET.teeX - 168, SHEET.centerY - 86],
    [SHEET.teeX - 168, SHEET.centerY + 86],
  ];
  for (const [tx, ty] of guardTargets) {
    for (const spin of [1, -1]) {
      const { angle, speed } = solveDraw(tx, ty, spin);
      addCandidate('guard', angle, speed, spin);
    }
  }

  // Takeouts and freezes on every red stone that matters.
  for (const s of stones) {
    if (!s.inPlay || s.team !== foe) continue;
    const d = distToButton(s);
    const matters = inHouse(s) || (s.x > SHEET.hogX && Math.abs(s.y - SHEET.centerY) < 130);
    if (!matters) continue;
    for (const spin of [1, -1]) {
      const hit = solveTakeout(s, spin, 1.34);
      addCandidate('takeout', hit.angle, hit.speed, spin);
      const peel = solveTakeout(s, spin, 1.52);
      addCandidate('peel', peel.angle, peel.speed, spin);
    }
    if (inHouse(s) && d < 70) {
      // Freeze: draw right up against the shot stone.
      const fx = s.x - STONE_R * 2 - 3, fy = s.y;
      for (const spin of [1, -1]) {
        const { angle, speed } = solveDraw(fx, fy, spin);
        addCandidate('freeze', angle, speed, spin);
      }
    }
  }

  // Score every candidate by the board it leaves, with small situational
  // nudges: guards gain value early with hammer; on the last stone of the
  // end, only the score counts, so value it double.
  let best = null, bestValue = -Infinity;
  for (const c of candidates) {
    const { board } = simulateThrow(stones, team, c.angle, c.speed, c.spin, false);
    let value = evaluateBoard(board, team);
    if (c.kind === 'guard') {
      value += (G.hammer === team ? 0.22 : 0.05) + (left >= 3 ? 0.18 : 0);
      if (lastStone) value -= 0.8;
    }
    if ((c.kind === 'takeout' || c.kind === 'peel') && shot && shot.team === foe) value += 0.25;
    if (lastStone && foeLeft === 0) value *= 1.6;
    value += rng() * 0.05; // a little variety between equal plans
    if (value > bestValue) { bestValue = value; best = c; }
  }

  // Human error: rookie misses wider than pro. Angle error in radians,
  // weight error as a speed fraction.
  const err = G.difficulty === 'rookie'
    ? { angle: 0.0115, speed: 0.030 }
    : { angle: 0.0052, speed: 0.014 };
  best.angle += gauss() * err.angle;
  best.speed *= 1 + gauss() * err.speed;
  best.speed = clamp(best.speed, PHYS.powerMinSpeed, PHYS.powerMaxSpeed);
  return best;
}

// Should the CPU brush its sliding stone? Yes when the stone looks light
// for the house and is still short of it — same read a human sweeper makes.
function aiWantsSweep(stone) {
  if (!stone || stone.team !== 'amber') return false;
  const speed = stoneSpeed(stone);
  if (speed < 40 || stone.x > SHEET.teeX - 40) return false;
  const stopX = stone.x + (speed * speed) / (2 * PHYS.friction);
  return stopX < SHEET.teeX - 66 && stone.x > SHEET.hogX - 60;
}

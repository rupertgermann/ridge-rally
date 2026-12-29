import { gripRatio } from './physics.mjs';

const paper = '#fffae9', ink = '#101518', orange = '#ff5425', gold = '#ffcf38';
const green = '#87ffc6';
const clamp = n => Math.max(0, Math.min(1, n));

function clock(seconds) {
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
    + '.' + String(ms % 1000).padStart(3, '0');
}

function difference(seconds) {
  return (seconds < 0 ? '−' : '+') + Math.abs(seconds).toFixed(3);
}

function label(c, text, x, y, size, align = 'left', color = paper) {
  c.fillStyle = color;
  c.textAlign = align;
  c.font = '700 ' + size + 'px Arial, sans-serif';
  c.letterSpacing = size * .11 + 'px';
  c.fillText(text, x, y);
}

function numeral(c, text, x, y, size, align = 'left', color = paper) {
  c.save();
  c.translate(x, y);
  c.transform(.8, 0, -.18, 1, 0, 0);
  c.fillStyle = color;
  c.textAlign = align;
  c.font = '900 ' + size + 'px "Arial Black", Arial, sans-serif';
  c.letterSpacing = -size * .018 + 'px';
  c.fillText(text, 0, 0);
  c.restore();
}

function stripe(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x + h * .18, y);
  c.lineTo(x + h * .18 + w, y);
  c.lineTo(x + w, y + h);
  c.lineTo(x, y + h);
  c.fill();
}

function shade(c, x, y, w, h) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, '#060d12c0');
  gradient.addColorStop(.45, '#060d127c');
  gradient.addColorStop(.8, '#060d1218');
  gradient.addColorStop(1, '#060d1200');
  c.fillStyle = gradient;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function standings(c, g) {
  const r = g.player.race;
  function count(x, title, current, total) {
    label(c, title, x + 7, 11, 12);
    numeral(c, current, x, 61, 58);
    stripe(c, x + 36, 38, 3, 23, orange);
    numeral(c, total, x + 45, 61, 26);
  }
  if (g.mode === 'race') {
    count(0, 'POS', r.position, g.cars.length);
    count(93, 'LAP', r.lap, g.race.laps);
  } else {
    count(0, 'LAP', r.lap, g.race.laps);
    if (g.delta != null) {
      label(c, 'VS BEST', 92, 11, 12);
      numeral(c, difference(g.delta), 87, 52, 33, 'left', g.delta <= 0 ? green : gold);
    } else {
      count(93, 'SECTOR', (r.split || 0) + 1, 3);
    }
  }
}

function timing(c, g) {
  const r = g.player.race;
  const time = clock(g.time);
  numeral(c, time.slice(0, -4), -66, 33, 45, 'right');
  numeral(c, time.slice(-4), -5, 33, 32, 'right');
  const solo = g.mode === 'time';
  label(c, solo ? 'BEST' : 'LAP', -148, 60, 12);
  numeral(c, solo ? (g.best ? clock(g.best) : '—') : clock(r.lapTime), -3, 61, 24, 'right');
}

function instruments(c, car) {
  const speed = String(Math.round(car.speed * 3.6));
  const high = car.rpm >= 6900;
  numeral(c, speed, -77, -24, 84, 'right');
  stripe(c, -56, -84, 45, 44, high ? gold : orange);
  numeral(c, car.gear < 0 ? 'R' : car.gear, -30, -49, 37, 'center', ink);
  label(c, 'KM/H', -32, -23, 12, 'center');
  for (let i = 0; i < 30; i++) {
    const lit = i < 30 * car.rpm / 7600;
    const color = i >= 27 ? orange : paper;
    const height = 6 + i * .23;
    stripe(c, -214 + i * 7, -height, 5, height, lit ? color : color + '54');
  }
}

// Cache the fixed course outline. Markers use actual world positions, even off road.
const maps = new WeakMap();
export function courseMap(track) {
  if (maps.has(track)) return maps.get(track);
  const points = Array.from({length: 320}, (_, i) => track.at(track.length * i / 320));
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  const left = Math.min(...xs), bottom = Math.max(...zs);
  const width = Math.max(...xs) - left, height = bottom - Math.min(...zs);
  const scale = Math.min(178 / width, 134 / height);
  const x = p => (p.x - left) * scale, y = p => (p.z - bottom) * scale;
  const path = new Path2D();
  for (const p of points) path.lineTo(x(p), y(p));
  path.closePath();
  const map = {x, y, path, start: points[0], width: width * scale, height: height * scale};
  maps.set(track, map);
  return map;
}

function minimap(c, g) {
  const {x, y, path, start} = courseMap(g.track);
  c.lineJoin = 'round';
  c.lineWidth = 8;
  c.strokeStyle = '#101518b0';
  c.stroke(path);
  c.lineWidth = 3.5;
  c.strokeStyle = paper;
  c.stroke(path);
  c.save();
  c.translate(x(start), y(start));
  c.rotate(start.yaw);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? paper : ink;
      c.fillRect(i * 3 - 7.5, j * 3 - 3, 3, 3);
    }
  }
  c.restore();
  c.strokeStyle = ink;
  c.lineWidth = 2;
  for (const car of g.cars) {
    if (car === g.player || car.race.finished) continue;
    c.beginPath();
    c.arc(x(car), y(car), 5, 0, 2 * Math.PI);
    c.fillStyle = car.color;
    c.fill();
    c.stroke();
  }
  c.translate(x(g.player), y(g.player));
  c.rotate(g.player.yaw);
  c.beginPath();
  c.moveTo(0, -11);
  c.lineTo(8, 8);
  c.lineTo(0, 5);
  c.lineTo(-8, 8);
  c.closePath();
  c.lineWidth = 4;
  c.stroke();
  c.strokeStyle = paper;
  c.lineWidth = 2;
  c.stroke();
  c.fillStyle = orange;
  c.fill();
}

// Group sustained curvature into one call per bend. The angle sets the arrow
// shape, while the tightest radius sets the usual rally grade (1 tight, 6 fast).
const paceBooks = new WeakMap();
function paceBook(track) {
  const notes = [];
  let bend, jump;
  for (let s = 0; s < track.length; s++) {
    const a = track.at(s - 6), p = track.at(s), b = track.at(s + 6);
    const turn = (a.curvature + p.curvature + b.curvature) / 3;
    const dir = Math.sign(turn);
    if (Math.abs(turn) >= .018) {
      if (!bend || dir !== bend.dir || s - bend.end > 7) {
        bend = {s, dir, angle: 0, peak: 0, hold: 12};
        notes.push(bend);
      }
      bend.end = s;
      bend.angle += Math.abs(turn);
      bend.peak = Math.max(bend.peak, Math.abs(turn));
    }
    // At 26 m/s this much convexity over 12 m can unload the suspension.
    const crest = (2 * p.y - a.y - b.y) / 36;
    if (crest > .015) {
      if (!jump || s - jump.s > 16) {
        jump = {s, end: s, crest, hold: 3};
        notes.push(jump);
      } else if (crest > jump.crest) {
        jump.s = jump.end = s;
        jump.crest = crest;
      }
    }
  }
  const book = notes.filter(n => n.crest || n.angle > .42);
  for (const [i, note] of book.entries()) {
    const prev = book[(i + book.length - 1) % book.length];
    const gap = note.s + (i ? 0 : track.length) - prev.s;
    // For a bend just beyond a jump, hand off 12 m before takeoff so the
    // co-driver can finish the next call before turn-in.
    if (prev.crest && !note.crest && gap <= 30) {
      prev.hold = -12;
      note.lead = gap + 12;
    } else if (!prev.crest && !note.crest && gap < 40) {
      // Hand over as soon as the first arrow clears in a tight switchback.
      note.lead = gap - prev.hold;
    } else {
      note.lead = gap - .56 * (prev.end - prev.s) - 6;
    }
    if (!note.crest) {
      // Grade 1 is a ~17 m radius hairpin, grade 6 a 50 m sweeper.
      note.grade = 1 + Math.round(5 * clamp((.06 - note.peak) / .04));
      note.shape = note.angle > 2.15 ? 0 : note.angle > 1.1 ? 1 : 2;
    }
  }
  paceBooks.set(track, book);
  return book;
}

// Voice and HUD share the same call. Keep the target lap stable across the line.
export function paceCall(g) {
  if (g.phase !== 'racing' || g.time <= 1.1) return null;
  const {player, track} = g;
  const r = player.race;
  if (player.gear < 0 || r.finished || r.wrongWay || r.missed || r.hold > 0) return null;
  const book = paceBooks.get(track) || paceBook(track);
  const grip = gripRatio(track.wet), v = player.speed;
  for (const note of book) {
    const {hold} = note;
    const d = (note.s - r.s + track.length + hold) % track.length - hold;
    if (d >= note.lead || r.progress + d >= track.length * g.race.laps) continue;
    // Reaction time plus braking distance from the tyre model's wet grip.
    const target = note.crest ? Infinity : Math.sqrt(9.5 * grip / note.peak);
    const brakeAt = Math.max(0, v * v - target * target) / (16 * grip) + .4 * v;
    const lead = Math.min(note.lead, 32 + v * 1.35 + brakeAt);
    if (d >= lead) continue;
    const entering = clamp((lead - d) / 6);
    const lap = Math.round((r.progress + d - note.s) / track.length);
    return {
      id: track.id + ':' + lap + ':' + note.s,
      key: note.crest ? 'jump' : (note.dir > 0 ? 'R' : 'L') + note.grade,
      d, shape: note.shape, entering,
      alpha: entering * clamp((d + hold) / 5) * clamp((g.time - 1.1) * 5),
      brake: d > -3 && d < brakeAt && v > target + 1,
    };
  }
  return null;
}

let arrows;
function drawCall(c, call) {
  if (!call) return;
  const {key, d} = call;
  const jump = key === 'jump', grade = Number(key[1]);
  c.globalAlpha *= call.alpha;
  c.translate(0, (call.entering - 1) * 9);
  const color = jump ? gold : grade <= 2 ? orange : grade <= 4 ? gold : green;
  stripe(c, -97, -26, 185, 52, '#101518ed');
  stripe(c, -97, -26, 93, 52, color);
  if (jump) {
    numeral(c, 'JUMP', -49, 9, 25, 'center', ink);
  } else {
    arrows ??= [
      new Path2D('M-16 17V-4A14 14 0 0 1 12-4V3H19L8 17L-3 3H4V-4A6 6 0 0 0-8-4V17Z'),
      new Path2D('M-15 17V2Q-15-10-3-10H4V-17L19-6L4 5V-2H-2Q-7-2-7 3V17Z'),
      new Path2D('M-15 17V6L1-10L-5-16L15-17L14 3L7-4L-7 10V17Z'),
    ];
    c.save();
    c.translate(-67, 0);
    c.scale(key[0] === 'R' ? 1 : -1, 1);
    c.fillStyle = ink;
    c.fill(arrows[call.shape]);
    c.restore();
    numeral(c, grade, -30, 14, 40, 'center', ink);
  }
  if (d <= 3) numeral(c, 'NOW', 43, 10, 28, 'center');
  else {
    numeral(c, Math.round(d / 5) * 5, 58, 12, 34, 'right');
    label(c, 'M', 65, 12, 14);
  }
  if (call.brake) {
    stripe(c, -59, 26, 109, 23, orange);
    label(c, 'BRAKE', -3, 43, 14, 'center', ink);
  }
}

function cupIntro(c, g, x, y) {
  if (!g.cup || g.mode !== 'race' || g.phase !== 'countdown') return;
  c.save();
  c.globalAlpha *= clamp(g.countdown * 4);
  c.translate(x, y);
  stripe(c, 0, 0, 303, 32, '#101518ed');
  stripe(c, 0, 0, 78, 32, gold);
  label(c, 'CUP ' + g.cup.round + '/3', 42, 21, 13, 'center', ink);
  numeral(c, g.track.name.toUpperCase(), 92, 23, 19);
  label(c, g.weather.toUpperCase(), 290, 21, 11, 'right');
  c.restore();
}

function startLights(c, g) {
  if (g.phase === 'countdown') {
    stripe(c, -101, -30, 191, 60, '#101518f0');
    stripe(c, -110, -30, 5, 60, paper);
    stripe(c, 94, -30, 5, 60, paper);
    for (let i = 0; i < 3; i++) {
      const age = 3 - i - g.countdown;
      const x = 53 * (i - 1);
      const lens = c.createRadialGradient(x, -4, 0, x, 0, 20);
      lens.addColorStop(0, age >= 0 ? '#ffb452' : '#454d50');
      lens.addColorStop(.7, age >= 0 ? '#ff3b15' : '#32393b');
      lens.addColorStop(1, age >= 0 ? '#d11c06' : '#181e20');
      c.fillStyle = lens;
      c.beginPath();
      c.arc(x, 0, 19, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#090d0f';
      c.stroke();
      if (age >= 0) {
        c.lineWidth = 1.5;
        c.strokeStyle = '#ff8450';
        c.stroke();
        c.fillStyle = 'rgba(255,255,255,' + (.8 * clamp(1 - age * 5)) + ')';
        c.fill();
      }
    }
  } else {
    c.globalAlpha *= clamp((1.1 - g.time) * 3);
    const scale = 1 + .2 * clamp(1 - g.time * 4);
    c.scale(scale, scale);
    stripe(c, -88, -30, 165, 60, green);
    numeral(c, 'GO!', -4, 19, 53, 'center', ink);
  }
}

function message(c, g, w, margin) {
  const r = g.player.race;
  const reset = g.touch ? 'TAP RESET' : 'PRESS R TO RECOVER';
  if (r.hold > 0 || r.wrongWay || r.missed) {
    const title = r.hold > 0 ? 'RECOVERING  ' + r.hold.toFixed(1) : r.missed ? 'MISSED GATE' : 'WRONG WAY';
    stripe(c, -120, -20, 232, 40, gold);
    numeral(c, title, -2, 10, 28, 'center', ink);
    if (!(r.hold > 0)) {
      stripe(c, -106, 20, 207, 26, ink);
      label(c, reset, 0, 37, 12, 'center');
    }
    return;
  }
  const age = g.time - r.splitAt;
  if (!r.split || age >= 3) return;
  c.translate(w / 2 - margin - 114, w < 700 ? 0 : 68);
  c.globalAlpha *= clamp((3 - age) * 3);
  c.translate(0, -8 * clamp(1 - age * 6));
  stripe(c, -117, -17, 228, 34, '#101518e8');
  label(c, r.split === 3 ? 'LAP ' + (r.lap - 1) : 'SPLIT ' + r.split, -99, 5, 13);
  numeral(c, clock(r.splitTime), 93, 9, 26, 'right');
  if (r.splitDelta != null) {
    stripe(c, -73, 17, 141, 30, r.splitDelta <= 0 ? green : gold);
    numeral(c, difference(r.splitDelta), -2, 40, 24, 'center', ink);
  }
}

function shortcuts(c, g, w, h) {
  if (g.touch || w < 1100 || g.time > 8) return;
  c.globalAlpha *= clamp(8 - g.time);
  c.translate(w / 2, h - 38);
  stripe(c, -293, -18, 580, 36, '#101518c4');
  function hint(x, width, key, title) {
    stripe(c, x, -10, width, 20, paper);
    label(c, key, x + width / 2 + 2, 4, 11, 'center', ink);
    label(c, title, x + width + 10, 4, 11);
  }
  hint(-274, 48, 'WASD', 'DRIVE');
  hint(-157, 56, 'SPACE', 'HANDBRAKE');
  hint(12, 21, 'C', 'CAMERA');
  hint(113, 21, 'R', 'RESET');
  hint(201, 34, 'ESC', 'PAUSE');
}

export function drawHud(c, width, height, g) {
  const scale = Math.max(.65, Math.min(1.6, width / 1200, height / 680));
  const w = width / scale, h = height / scale;
  const margin = w < 780 || h < 600 ? 20 : 34;
  const bottom = h - margin - (g.touch ? 105 / scale : 0);
  c.save();
  c.scale(scale, scale);
  c.textBaseline = 'alphabetic';
  shade(c, 0, 0, 410, 225);
  shade(c, w, 0, 396, 222);
  shade(c, 0, bottom + margin, 365, 295);
  shade(c, w, bottom + margin, 405, 235);

  c.save();
  c.translate(margin, margin);
  standings(c, g);
  c.translate(w - 2 * margin, 0);
  timing(c, g);
  c.restore();

  c.save();
  c.translate(margin + 8, bottom - 8);
  if (w < 700 || bottom < 390) c.scale(.75, .75);
  minimap(c, g);
  c.restore();
  c.save();
  c.translate(w - margin, bottom);
  instruments(c, g.player);
  if (g.manual) {
    const shift = g.player.gear > 0 && g.player.gear < 6 && g.player.rpm >= 6900;
    stripe(c, -125, -112, 115, 21, shift ? gold : '#101518dc');
    label(c, shift ? 'SHIFT UP' : 'MANUAL', -64, -97, 12, 'center', shift ? ink : paper);
  }
  c.restore();

  c.save();
  const starting = g.phase === 'countdown' || (g.time < 1.1 && !(g.player.race.hold > 0));
  const narrow = w < 700;
  if (starting) {
    cupIntro(c, g, margin, narrow ? bottom - 157 : margin + 80);
    c.translate(w / 2, narrow ? 124 : Math.max(36, margin + 10));
    if (!narrow && h < 590) c.scale(.8, .8);
    startLights(c, g);
  } else {
    c.save();
    c.translate(narrow ? margin + 97 : w / 2, narrow ? 126 : margin + 27);
    drawCall(c, g.call === undefined ? paceCall(g) : g.call);
    c.restore();
    c.translate(w / 2, narrow ? 119 : margin + 30);
    message(c, g, w, margin);
  }
  c.restore();
  shortcuts(c, g, w, h);
  c.restore();
}

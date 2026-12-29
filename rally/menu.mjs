import { courseMap } from './hud.mjs';

const paper = '#fffae9', ink = '#101518', orange = '#ff5425', yellow = '#ffcf38';
const paths = new Map();

function path(d) {
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  return paths.get(d);
}

function shape(c, d, color) {
  c.fillStyle = color;
  c.fill(path(d), 'evenodd');
}

function text(c, value, x, y, size, color, { bold = false, tracking = 0, align = 'left', width } = {}) {
  c.save();
  c.translate(x, y);
  if (bold) c.transform(.91, 0, -.18, 1, 0, 0);
  c.font = bold ? `900 ${size}px "Arial Black", Arial, sans-serif` : `700 ${size}px Arial, sans-serif`;
  c.letterSpacing = tracking + 'px';
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = color;
  if (width) c.scale(width / c.measureText(value).width, 1);
  c.fillText(value, 0, 0);
  c.restore();
}

// The two rows share a 100-unit cap height. Cut the counters out of the paint.
const R = 'M0 0H67L83 16V52L69 66L88 100H55L37 68H29V100H0Z M29 24V45H51L54 42V27L51 24Z';
const L = 'M0 0H29V75H66V100H0Z';
const ridge = [
  [0, R], [91, 'M0 0H29V100H0Z'],
  [126, 'M0 0H65L84 19V81L65 100H0Z M29 25V75H49L55 69V31L49 25Z'],
  [216, 'M18 0H84V24H34L29 29V71L34 76H56V61H42V40H84V100H18L0 82V18Z'],
  [306, 'M0 0H77V24H29V38H71V61H29V76H77V100H0Z'],
];
const rally = [
  [0, R],
  [92, 'M0 100L24 0H65L89 100H59L56 83H33L30 100Z M37 61H52L44 21Z'],
  [184, L], [256, L],
  [295, 'M0 0H33L49 37L66 0H98L64 63V100H34V63Z'],
];

function wordmark(c, x, y, width) {
  c.save();
  c.translate(x, y + width * .033);
  c.scale(width / 430, width / 430);
  c.rotate(-.033);
  c.transform(1, 0, -.205, 1, 42, 0);
  for (const [dy, shadow] of [[6, true], [0, false]]) {
    for (const [row, top, color] of [[ridge, 0, paper], [rally, 106, orange]]) {
      for (const [left, d] of row) {
        c.save();
        c.translate(left, top + dy);
        shape(c, d, shadow ? '#101518ac' : color);
        c.restore();
      }
    }
  }
  c.restore();
}

function brand(c, x, y, scale, compact) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  shape(c, 'M0 14L21 -14L29 -2L35 -9L49 14H40L34 4L26 14H16L24 4L21 -1L10 14Z', orange);
  if (!compact) text(c, 'SLIMEWORLD', 60, 2, 14, paper, {tracking: 3});
  c.restore();
}

const icons = {
  start: 'M1 22L5 2H7L3 22Z M9 2H24L21.6 14H6.6Z M13.2 6H18.2L17.4 10H12.4Z M9 2H14L13.2 6H8.2Z M19 2H24L23.2 6H18.2Z M7.4 10H12.4L11.6 14H6.6Z M17.4 10H22.4L21.6 14H16.6Z',
  time: 'M9 0H15V2H9Z M18 5L20 3L22 5L20 7Z M12 4A9.5 9.5 0 1 1 11.99 4Z M12 6.5A7 7 0 1 0 12.01 6.5Z M11 8H13V14H11Z',
  resume: 'M5 2L22 12L5 22Z',
  restart: 'M3 3L6 6A9.5 9.5 0 1 1 3.2 16H6.5A6.5 6.5 0 1 0 8 8L11 11H3Z',
  menu: 'M2 4H22V7H2Z M2 11H22V14H2Z M2 18H22V21H2Z',
  replay: 'M1 3H23V21H1Z M9 7L17 12L9 17Z M3 5H5V8H3Z M3 11H5V14H3Z M3 17H5V19H3Z M19 5H21V8H19Z M19 11H21V14H19Z M19 17H21V19H19Z',
  cup: 'M5 1H19V3H24Q24 12 17 13Q16 15 13.5 16V19H18V22H6V19H10.5V16Q8 15 7 13Q0 12 0 3H5Z M5 5H2.5Q3 9 6 10Z M19 5L18 10Q21 9 21.5 5Z M12 4L13 6.5L16 7L14 9L14.5 12L12 10.5L9.5 12L10 9L8 7L11 6.5Z',
};

function clock(seconds) {
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
    + '.' + String(ms % 1000).padStart(3, '0');
}

function panel(c, w, h, active, border) {
  const edge = h * .19;
  c.beginPath();
  c.moveTo(edge, 0);
  c.lineTo(w, 0);
  c.lineTo(w - edge, h);
  c.lineTo(0, h);
  c.closePath();
  c.fillStyle = active ? orange : '#101518d9';
  c.fill();
  if (!active && border) {
    c.strokeStyle = '#fffae967';
    c.lineWidth = 1;
    c.stroke();
  }
}

function button(c, zone, active, detail, now, small) {
  const { x, y, w, h, label, action } = zone;
  c.save();
  c.translate(x, y);
  panel(c, w, h, active, true);
  const fg = active ? ink : paper;
  c.translate(0, h / 2);
  const u = Math.min(w / (small ? 190 : 378), h / 66);
  c.save();
  c.translate((small ? 18 : 26) * u, -13 * u);
  c.scale(1.1 * u, 1.1 * u);
  shape(c, icons[action === 'advance' ? 'start' : action], fg);
  c.restore();
  const size = small ? 22 : action === 'advance' ? 24 : 27;
  text(c, label.toUpperCase(), (small ? 51 : 67) * u, 2 * u, size * u, fg, {bold:true, tracking:-.45 * u});
  if (detail) text(c, detail, w - 57 * u, u, 13 * u, active ? ink : '#fffae9e0', {align:'right', tracking:.6 * u});
  if (active) {
    c.translate(w - (46 - 2 * Math.sin(now * 4)) * u, -9 * u);
    c.scale(u, u);
    shape(c, 'M0 0H6L12 9L6 18H0L6 9Z M10 0H16L22 9L16 18H10L16 9Z', ink);
  }
  c.restore();
}

function sound(c, zone, muted, active) {
  c.save();
  c.translate(zone.x + zone.w / 2, zone.y + zone.h / 2);
  c.scale(zone.w / 46, zone.h / 46);
  shape(c, 'M-17 -20H24L17 20H-24Z', active ? orange : '#101518c4');
  const fg = active ? ink : paper;
  shape(c, 'M-10 -4H-6L0 -9V9L-6 4H-10Z', fg);
  c.strokeStyle = fg;
  c.lineWidth = 2;
  c.stroke(path(muted ? 'M4 -4L12 4M4 4L12 -4' : 'M3 -4Q7 0 3 4M7 -7Q14 0 7 7'));
  c.restore();
}

function weatherIcon(c, weather, active) {
  const sun = active ? ink : yellow;
  if (weather === 'night') {
    shape(c, 'M-2 -11A11 11 0 1 0 11 3A9.5 9.5 0 0 1-2 -11Z', active ? ink : paper);
    shape(c, 'M7 -12L8.3 -8.3L12 -7L8.3 -5.7L7 -2L5.7 -5.7L2 -7L5.7 -8.3Z', sun);
  } else if (weather === 'storm') {
    shape(c, 'M-8 3A5 5 0 0 1-8 -7A7 7 0 0 1 5 -7A5 5 0 1 1 7 3H4L8 -2H-2L-5 3Z', active ? ink : paper);
    shape(c, 'M-1 0H5L1 5H5L-4 14L-1 7H-5Z', sun);
  } else if (weather === 'sunset') {
    shape(c, 'M-8 1A8 8 0 0 1 8 1Z M-12 3H12V5H-12Z M-8 7H8V9H-8Z', active ? ink : orange);
    shape(c, 'M-1 -13H1V-9H-1Z M-11 -7L-10 -9L-7 -6L-8 -4Z M11 -7L10 -9L7 -6L8 -4Z', sun);
  } else {
    shape(c, 'M0 -6A6 6 0 1 1 -.01 -6Z', sun);
    for (let i = 0; i < 8; i++) {
      c.fillRect(-1.1, -12, 2.2, 4);
      c.rotate(Math.PI / 4);
    }
  }
}

function selector(c, zone, value, active, compact, touch) {
  c.save();
  c.translate(zone.x, zone.y + zone.h * 3 / 46);
  panel(c, zone.w, zone.h * 40 / 46, active);
  c.translate(0, zone.h * 20 / 46);
  c.scale(zone.w / (compact ? 145 : 222), zone.h / 46);
  const level = ['rookie','club','pro'].indexOf(value);
  const headset = zone.action === 'codriver';
  const guide = zone.action === 'guide';
  const gears = zone.action === 'manual';
  const fg = active ? ink : paper;
  const accent = active ? ink : orange;
  if (zone.action === 'weather') {
    c.save();
    c.translate(26, 0);
    weatherIcon(c, value, active);
    c.restore();
  } else if (guide) {
    shape(c, 'M16 4L26 -3L36 4V10L26 3L16 10Z M16 -5L26 -12L36 -5V1L26 -6L16 1Z',
      active ? ink : value === 'on' ? '#87ffc6' : '#aeb8bf');
  } else if (headset) {
    shape(c, 'M15 5V-1A11 11 0 0 1 37 -1V6H31V-3H34A8.3 8.3 0 0 0 18 -3H21V6H15Z M33 5H35V7Q35 11 29 11H24V8H30Q33 8 33 5Z',
      value === 'on' ? accent : fg);
  } else if (gears) {
    shape(c, 'M16 -8H19V-1H25V-8H28V-1H34V-8H37V9H34V2H28V9H25V2H19V9H16Z', accent);
  } else if (level >= 0) {
    c.save();
    c.transform(1, 0, -.18, 1, 18, 8);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i <= level ? accent : active ? '#10151857' : '#fffae948';
      c.fillRect(i * 7, 0, 4.5, -6 - i * 5);
    }
    c.restore();
  } else {
    shape(c, 'M16 -8H37V6H16Z M18 -6V4H35V-6Z M21 8H32V10H21Z', accent);
  }
  const label = gears && value === 'manual' ? 'Z − / X +' : zone.label.toUpperCase();
  if (!compact) text(c, label, 47, 1, 11, fg, {tracking:1});
  const center = gears ? 145 : (compact ? 78 : 158) + (headset && touch ? 10 : 0);
  text(c, value.toUpperCase(), center, 1, 16, fg, {bold:true, align:'center'});
  c.translate(compact ? 122 : 197, 0);
  if (!headset && !gears && !guide) shape(c, 'M0 -6H4L9 0L4 6H0L5 0Z', accent);
  else if (!touch) {
    c.beginPath();
    c.roundRect(-9, -9, 18, 18, 3);
    c.strokeStyle = active ? ink : '#fffae990';
    c.lineWidth = 1;
    c.stroke();
    text(c, gears ? 'J' : guide ? 'L' : 'N', 0, .5, 11, fg, {align:'center'});
  }
  c.restore();
}

function course(c, zone, track, active) {
  const fg = active ? ink : paper;
  const accent = active ? ink : orange;
  c.save();
  c.translate(zone.x, zone.y);
  panel(c, zone.w, zone.h, active);
  c.translate(0, zone.h / 2);
  const u = zone.w / 378;
  c.scale(u, u);
  shape(c, 'M33 -8H28L21 0L28 8H33L26 0Z M345 -8H350L357 0L350 8H345L352 0Z', accent);
  const map = courseMap(track);
  c.save();
  c.translate(68, 0);
  c.scale(.225, .225);
  c.translate(-map.width / 2, map.height / 2);
  c.lineWidth = 10;
  c.lineJoin = 'round';
  c.strokeStyle = fg;
  c.stroke(map.path);
  c.restore();
  text(c, track.name.toUpperCase(), 105, 1, 19, fg, {tracking:1.3});
  text(c, Math.round(track.length) + ' M', 322, 1, 15, fg, {tracking:1, align:'right'});
  c.restore();
}

function shortcuts(c, x, y, w, game, action, compactGears) {
  const span = w - x * 2;
  const main = game.phase === 'menu', paused = game.phase === 'paused';
  const replay = !main && game.replayReady;
  const offset = replay ? 102 : 0;
  const scale = Math.min(1.2, span / ((main ? 495 : paused ? 620 : 370) + offset));
  const right = span / scale;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.strokeStyle = '#fffae990';
  function hint(left, key, label) {
    const box = key.length > 1 ? 54 : 23;
    c.beginPath();
    c.roundRect(left, -11, box, 22, 4);
    c.fillStyle = '#10151870';
    c.fill();
    c.lineWidth = 1;
    c.stroke();
    text(c, key, left + box / 2, 1, 12, paper, {align:'center'});
    text(c, label, left + box + 9, 1, 13, paper);
  }
  if (main) {
    hint(0, 'WASD', 'Drive');
    hint(121, 'Space', 'Handbrake');
    hint(278, 'C', 'Camera');
    if (right > 770) {
      const arrow = right > 900;
      hint(right - (arrow ? 459 : 314), 'B', 'Stage');
      hint(right - (arrow ? 361 : 216), 'F', 'Weather');
      if (arrow) hint(right - 251, '←  →', action === 'course' ? 'Stage' : action === 'weather' ? 'Weather' : 'Difficulty');
    }
  } else if (paused) {
    hint(0, 'S', 'Hold for reverse');
    hint(158, 'Space', 'Slide');
    hint(279, 'V', 'Look back');
    let end = right;
    if (end > 772 + offset) {
      hint(end - 106, 'Enter', 'Select');
      end -= 138;
    }
    if (replay) {
      hint(end - 76, 'E', 'Replay');
      end -= offset;
    }
    if (compactGears) {
      hint(end - 77, 'J', 'Gears');
      end -= 103;
    } else if (end > 634) {
      hint(end - 77, 'R', 'Restart');
      end -= 103;
    }
    hint(end - 114, 'Esc', 'Resume');
  } else {
    hint(0, 'Esc', 'Main menu');
    const next = game.cup ? 154 : 259;
    if (!game.cup) hint(154, 'R', 'Restart');
    if (replay) hint(next, 'E', 'Replay');
    hint(next + offset, 'M', 'Sound');
  }
  if (!paused && right > (main ? 490 : 480) + offset) hint(right - 106, 'Enter', 'Select');
  c.restore();
}

function backdrop(c, w, h, portrait, main) {
  const grad = portrait && main ? c.createLinearGradient(0, 0, 0, h) : c.createLinearGradient(0, 0, w, 0);
  if (portrait && main) {
    grad.addColorStop(0, '#081117cd');
    grad.addColorStop(.24, '#08111769');
    grad.addColorStop(.39, '#08111700');
    grad.addColorStop(.57, '#08111700');
    grad.addColorStop(.685, '#0811179d');
    grad.addColorStop(1, '#081117ed');
  } else if (portrait) {
    grad.addColorStop(0, '#081117d0');
    grad.addColorStop(1, '#081117a8');
  } else {
    grad.addColorStop(0, '#081117e8');
    grad.addColorStop(.28, main ? '#0811179c' : '#081117cb');
    grad.addColorStop(.67, main ? '#08111700' : '#0811176e');
    grad.addColorStop(1, main ? '#08111700' : '#0811174d');
  }
  c.fillStyle = grad;
  c.fillRect(0,0,w,h);
  const bottom = c.createLinearGradient(0, h * .8, 0, h);
  bottom.addColorStop(0, '#080d1100');
  bottom.addColorStop(1, '#080d11a0');
  c.fillStyle = bottom;
  c.fillRect(0, h * .8, w, h * .2);
}

function ordinal(place) {
  return place + (['','ST','ND','RD'][place] || 'TH');
}

function summary(c, x, bottom, width, game) {
  const {cup, player} = game;
  const r = player.race;
  const trial = game.mode === 'time';
  const event = cup ? 'CUP ' + cup.round + '/3' : 'RACE';
  const subtitle = trial ? 'TIME TRIAL' : event + '   /   ' + game.difficulty.toUpperCase();
  let title = ordinal(r.position) + ' PLACE';
  let color = orange;
  let rows = [['TOTAL TIME', clock(r.finishTime)], ['BEST LAP', clock(r.bestLap)]];
  if (game.phase === 'paused') {
    title = 'PAUSED';
    color = paper;
    rows = [['ELAPSED', clock(game.time)], ['LAP', r.lap + ' / ' + game.race.laps]];
  } else if (game.classifying) {
    title = 'FINISH';
    rows = [['STAGE TIME', clock(r.finishTime)], ['Classifying…', '']];
  } else if (trial) {
    title = game.newBest ? 'NEW BEST' : 'FINISH';
    const best = game.newBest ? ['PREVIOUS BEST', game.previousBest ? clock(game.previousBest) : '—'] :
      ['PERSONAL BEST', clock(game.best)];
    rows = [['YOUR TIME', clock(r.finishTime)], best];
  } else if (cup?.round === 3) {
    // Championship position is independent of this stage's finishing order.
    const index = cup.standings.findIndex(row => row.id === player.id);
    title = index === 0 ? 'CUP WINNER' : ordinal(index + 1) + ' OVERALL';
    if (index === 0) color = yellow;
    rows = [['STAGE ' + cup.round + '   /   ' + ordinal(r.position), clock(r.finishTime)],
      ['CUP POINTS', String(cup.standings[index].points)]];
  }
  c.save();
  c.translate(x, bottom);
  c.scale(width / 378, width / 378);
  text(c, game.track.name.toUpperCase() + '   /   ' + subtitle, 4, -208, 15, paper, {tracking:1.75});
  text(c, title, 0, -141, 86, color, {bold:true, width:385, tracking:-3});
  for (const [i, [key, value]] of rows.entries()) {
    const y = -69 + i * 44;
    c.fillStyle = '#fffae958';
    c.fillRect(0, y - 22, 378, 1);
    text(c, key, 3, y, 14, paper, {tracking:1.4});
    text(c, value, 375, y + 1, 24, i === 0 && game.newBest ? yellow : paper, {align:'right',bold:true});
  }
  c.restore();
}

function standings(c, x, y, width, game) {
  const {cup} = game;
  const order = cup ? cup.standings : game.race.order;
  c.save();
  c.translate(x, y);
  c.scale(width / 378, width / 378);
  c.fillStyle = '#101518e8';
  c.fillRect(0, 0, 378, 206);
  c.save();
  if (cup) {
    c.translate(21, 9);
    shape(c, icons.cup, yellow);
  } else {
    c.transform(1, 0, -.18, 1, 19, 10);
    c.fillStyle = orange;
    for (let i = 0; i < 6; i++) {
      for (let j = i % 2; j < 4; j += 2) c.fillRect(i * 5, j * 5, 5, 5);
    }
  }
  c.restore();
  text(c, cup ? 'RIDGE CUP' : 'STANDINGS', 61, 21, 14, paper, {tracking:1.75});
  if (cup) text(c, 'STAGE', 273, 21, 12, paper, {tracking:1.15, align:'right'});
  text(c, cup ? 'TOTAL' : 'TIME', 360, 21, 12, paper, {tracking:1.15, align:'right'});
  order.forEach((car, i) => {
    const cy = 61 + i * 41;
    const player = car.id === game.player.id;
    const fg = player ? ink : paper;
    c.fillStyle = player ? paper : '#fffae90b';
    c.fillRect(0, cy - 20, 378, 39);
    c.fillStyle = car.color;
    c.fillRect(44, cy - 10, 5, 20);
    text(c, String(i + 1), 22, cy + 1, 20, fg, {bold:true, align:'center'});
    text(c, car.name.toUpperCase(), 62, cy + 1, 16, fg, {tracking:1});
    if (cup) text(c, '+' + car.earned, 273, cy + 1, 16, player ? ink : yellow, {align:'right'});
    const result = cup ? car.points + ' PTS' : car.race.finished ? clock(car.race.finishTime) : 'DNF';
    text(c, result, 360, cy + 1, 19, fg, {bold:true, align:'right'});
  });
  c.restore();
}

// Toolbar actions come after the main choices in controller navigation.
function toolbar(c, w, headerY, margin, width, game, zones, focused) {
  const main = game.phase === 'menu', paused = game.phase === 'paused';
  const notes = paused && typeof game.codriver === 'boolean';
  const size = Math.min(54, Math.max(42, width * .12));
  const mute = {x:w - margin - size, y:headerY - size/2, w:size, h:size, action:'mute', label:game.muted ? 'Unmute' : 'Mute'};
  const brandScale = Math.min(1.25, Math.max(.77, width / 410));
  const space = size * .15;
  const wide = size * 222 / 46, narrow = size * 145 / 46;
  const settings = [];
  if (main) {
    settings.push(['weather','Weather',game.weather], ['difficulty','Difficulty',game.difficulty]);
  } else if (paused) {
    settings.push(['quality','Graphics',game.quality]);
    const room = mute.x - margin - 195 * brandScale - 28;
    if (!game.touch && typeof game.manual === 'boolean' && room >= (notes ? 3 : 2) * (wide + space)) {
      settings.push(['manual','Gears',game.manual ? 'manual' : 'auto']);
    }
    if (notes) settings.push(['codriver','Co-driver',game.codriver ? 'on' : 'off']);
    settings.push(['guide','Race line',game.guide ? 'on' : 'off']);
  }
  const available = mute.x - margin - 56 - space * settings.length;
  const compact = main ? available < wide+narrow : available < settings.length * wide * .83;
  const widths = settings.map(([action]) => Math.min(
    compact || action === 'weather' ? narrow : wide,
    main && !compact ? available : available / settings.length));
  let x = mute.x - widths.reduce((total, width) => total + width + space, 0);
  brand(c, margin, headerY, brandScale, x < margin + 195 * brandScale);
  for (const [i, [action, label, value]] of settings.entries()) {
    const setting = {x, y:mute.y, w:widths[i], h:size, action, label};
    selector(c, setting, value, focused === zones.length, compact || action === 'weather', game.touch);
    zones.push(setting);
    x += widths[i] + space;
  }
  sound(c, mute, game.muted, focused === zones.length);
  zones.push(mute);
}

function choices(game) {
  if (game.phase === 'menu') return [
    ['start','Race','3 LAPS'],
    ['time','Time Trial',game.best ? 'PB ' + clock(game.best) : '1 LAP'],
    ['cup','Ridge Cup','3 STAGES'],
  ];
  if (game.classifying) return [];
  const {cup} = game;
  const actions = [];
  if (game.phase === 'paused') actions.push(['resume','Resume'], ['restart','Restart']);
  else if (!cup) actions.push(['restart',game.mode === 'time' ? 'Try Again' : 'Race Again']);
  else if (cup.round < 3) actions.push(['advance','Next Stage',cup.next.toUpperCase()]);
  else actions.push(['cup','New Cup']);
  actions.push(['menu','Main Menu']);
  if (game.replayReady) actions.push(['replay','Watch Replay']);
  return actions;
}

export function drawMenu(c, w, h, game) {
  const zones = [];
  const main = game.phase === 'menu', paused = game.phase === 'paused';
  const portrait = w < h;
  const focused = game.classifying ? -1 : game.hover >= 0 ? game.hover : game.selection || 0;
  const headerY = Math.max(26, Math.min(58, h * .075));
  const margin = w * .064;
  const short = h < 480 && main && !portrait;
  const ranking = game.phase === 'finished' && game.mode === 'race' && !game.classifying;
  const replay = !main && game.replayReady;
  const split = replay && (h < 520 || portrait && ranking);
  const width = portrait ? Math.min(w * .85, h * (ranking || main ? .45 : .50)) :
    short ? Math.min(w * .38, h * .69) : Math.min(Math.max(w * .344, Math.min(290, w * .39)), h * .56);
  const x = portrait ? (w - width) / 2 : margin;
  const maxHeight = main ? (portrait ? .068 : short ? .102 : .092) :
    paused && replay && !split ? .086 : portrait ? .094 : .108;
  const height = Math.min(h * maxHeight, Math.max(48, width * (main ? .152 : .174)));
  const gap = height * (main ? .13 : .16);
  const actions = choices(game);
  const rows = game.classifying ? 3 : actions.length - (split ? 1 : 0);
  const stack = rows * (height + gap) - gap;
  c.save();
  backdrop(c, w, h, portrait, main);
  let top;
  if (main) {
    const logoWidth = portrait ? Math.min(w * .86, h * .37) : Math.min(width * 1.12, h * (short ? .5 : .57));
    const intro = logoWidth * .52 + width * (short ? .225 : .255);
    const logoY = portrait ? headerY + h * .048 : (h - stack - intro) / 2;
    wordmark(c, portrait ? (w - logoWidth) / 2 : x, logoY, logoWidth);
    top = portrait ? h * .953 - stack : logoY + intro;
  } else {
    const extra = portrait && ranking ? width * .60 : 0;
    top = (h + width * .67 + extra - stack) / 2;
    summary(c, x, top - width * .075 - extra, width, game);
    if (ranking) {
      const table = portrait ? width : Math.min(Math.max(width * .86, 300), w * .34);
      standings(c, portrait ? x : w - margin - table, portrait ? top - extra : (h - table * .545) / 2, table, game);
    }
  }
  for (const [i,[action,label,detail]] of actions.entries()) {
    const small = split && (action === 'menu' || action === 'replay');
    const right = small && action === 'replay';
    const buttonWidth = small ? (width - gap) / 2 : width;
    const zone = {
      x:right ? x + buttonWidth + gap : x, y:top + (right ? i - 1 : i) * (height + gap),
      w:buttonWidth, h:height, action, label:small ? (right ? 'Replay' : 'Menu') : label,
    };
    zones.push(zone);
    button(c, zone, i === focused, detail, game.now, small);
  }
  if (main) {
    const strip = Math.min(width * .135, h * (portrait ? .058 : short ? .097 : .083));
    const stage = {x, y:top - strip - gap, w:width, h:strip, action:'course', label:game.track.name};
    course(c, stage, game.track, focused === zones.length);
    zones.push(stage);
  }
  toolbar(c, w, headerY, margin, width, game, zones, focused);
  if (!portrait && !game.touch && !game.classifying && h >= 400) {
    const compactGears = paused && typeof game.manual === 'boolean' && !zones.some(z => z.action === 'manual');
    shortcuts(c, margin, h - headerY * .83, w, game, zones[focused]?.action, compactGears);
  }
  c.restore();
  return zones;
}

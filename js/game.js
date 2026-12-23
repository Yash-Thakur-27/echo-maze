(function () {
'use strict';
var D = [[0,-1],[1,0],[0,1],[-1,0]], MID = [[.5,0],[1,.5],[.5,1],[0,.5]];
var $ = function (id) { return document.getElementById(id); };
var cv = $('c'), ctx = cv.getContext('2d');
var W = 0, H = 0, dpr = 1, cell = 1, ox = 0, oy = 0, cols = 0, rows = 0, maze = null, L, G, p, exit, cfg;
var foes = [], shards = [], waves = [];
var level = 1, lives = 3, left = 0, cd = 0, state = 'menu', held = [], ac = null, onGo = null, onGo2 = null, toastT = 0, last = 0, warned = false, previewT = 0, soundOn = true, levelTime = 0, maxLevel = 1, bests = {}, lastClear = '';

function size() {
  dpr = window.devicePixelRatio || 1; W = cv.clientWidth; H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); layout();
}
function layout() {
  if (!cols) return;
  cell = Math.min(W / cols, H / rows); ox = (W - cell * cols) / 2; oy = (H - cell * rows) / 2;
}
window.addEventListener('resize', size);

function gen(c, r, loops) {
  var g = [], seen = new Uint8Array(c * r), st = [0], i, k, n;
  for (i = 0; i < c * r; i++) g.push([1, 1, 1, 1]);
  seen[0] = 1;
  while (st.length) {
    i = st[st.length - 1];
    var x = i % c, y = (i / c) | 0, o = [];
    for (k = 0; k < 4; k++) {
      var nx = x + D[k][0], ny = y + D[k][1];
      if (nx >= 0 && ny >= 0 && nx < c && ny < r && !seen[ny * c + nx]) o.push(k);
    }
    if (!o.length) { st.pop(); continue; }
    k = o[Math.floor(Math.random() * o.length)];
    var ni = (y + D[k][1]) * c + x + D[k][0];
    g[i][k] = 0; g[ni][(k + 2) % 4] = 0; seen[ni] = 1; st.push(ni);
  }
  for (n = 0; n < c * r * loops; n++) {
    var lx = Math.floor(Math.random() * (c - 1)), ly = Math.floor(Math.random() * (r - 1));
    k = Math.random() < .5 ? 1 : 2;
    var li = (ly + D[k][1]) * c + lx + D[k][0];
    g[ly * c + lx][k] = 0; g[li][(k + 2) % 4] = 0;
  }
  return g;
}
function bfs(s) {
  var dist = new Int16Array(cols * rows).fill(-1), prev = new Int16Array(cols * rows).fill(-1), q = [s];
  dist[s] = 0;
  for (var h = 0; h < q.length; h++) {
    var i = q[h];
    for (var k = 0; k < 4; k++) {
      if (maze[i][k]) continue;
      var j = i + D[k][1] * cols + D[k][0];
      if (dist[j] < 0) { dist[j] = dist[i] + 1; prev[j] = i; q.push(j); }
    }
  }
  return { dist: dist, prev: prev };
}

function tone(f1, f2, dur, type, vol) {
  if (!soundOn) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.resume) ac.resume();
    var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(t + dur);
  } catch (e) {}
}
function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function toast(t, ms) {
  var el = $('toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, ms || 2600);
}
function hud() {
  var got = shards.filter(function (s) { return s.got; }).length;
  $('lv').textContent = level + '/' + TOTAL_LEVELS;
  $('sh').textContent = shards.length ? got + '/' + shards.length : '-';
  $('pc').textContent = isFinite(left) ? left : '\u221E';
  $('lf').textContent = lives;
}
function showMsg(title, text, small, b1, f1, b2, f2) {
  $('mh').textContent = title; $('mt').textContent = text; $('ms').textContent = small || ''; $('go3').classList.add('hide');
  $('go').textContent = b1; onGo = f1;
  $('go2').classList.toggle('hide', !b2); if (b2) $('go2').textContent = b2; onGo2 = f2 || null;
  $('msg').classList.remove('hide');
}
function hideMsg() { $('msg').classList.add('hide'); }
function exitOpen() { return shards.every(function (s) { return s.got; }); }

function startLevel() {
  cfg = levelConfig(level);
  var n = cfg.size;
  if (W >= H) { cols = n; rows = Math.max(7, Math.round(n * H / W)); }
  else { rows = n; cols = Math.max(7, Math.round(n * W / H)); }
  maze = gen(cols, rows, cfg.loops);
  L = new Float32Array(cols * rows * 4); G = new Float32Array(cols * rows); layout();
  p = { x: 0, y: 0, cx: 0, cy: 0, mv: null };
  var dist = bfs(0).dist, far = 0, i;
  for (i = 0; i < dist.length; i++) if (dist[i] > dist[far]) far = i;
  exit = { x: far % cols, y: Math.floor(far / cols), lit: 0 };
  var used = {}; used[0] = 1; used[far] = 1;
  function pick(min) {
    var c = [];
    for (var j = 0; j < dist.length; j++) if (dist[j] >= min && !used[j]) c.push(j);
    if (!c.length) return -1;
    var v = c[Math.floor(Math.random() * c.length)]; used[v] = 1; return v;
  }
  shards = []; foes = []; waves = []; warned = false; held = [];
  for (i = 0; i < cfg.shards; i++) {
    var s = pick(5); if (s >= 0) shards.push({ x: s % cols, y: Math.floor(s / cols), lit: 0, got: false });
  }
  for (i = 0; i < cfg.foes; i++) {
    var f = pick(8);
    if (f >= 0) foes.push({ x: f % cols, y: Math.floor(f / cols), cx: f % cols, cy: Math.floor(f / cols),
      path: [], alert: false, lit: 0, stalk: 0, pause: 0, last: -1, stalker: cfg.stalkers && i % 2 === 0 });
  }
  levelTime = 0; $('tm').textContent = '0.0'; previewT = cfg.preview; L.fill(1); exit.lit = 1; shards.forEach(function (s) { s.lit = 1; });
  left = cfg.maxPings; cd = 0; $('ping').classList.remove('wait');
  ping(false); hud();
  toast(lastClear + (cfg.preview ? 'Memorize the maze. ' : '') + 'Level ' + level + ': ' + cfg.name + (cfg.shards ? ' - collect ' + cfg.shards + ' shard' + (cfg.shards > 1 ? 's' : '') : ' - find the exit'), 3200); lastClear = '';
}

function setPath(f, prev, fi) {
  var path = [], j = prev[fi];
  while (j !== -1) { path.push(j); j = prev[j]; }
  if (path.length) { f.path = path; f.alert = true; f.stalk = f.stalker ? 2 : 0; f.pause = 0; }
}
function alertFoes(range, b) {
  b = b || bfs(p.cy * cols + p.cx);
  foes.forEach(function (f) {
    var fi = f.cy * cols + f.cx;
    if (b.dist[fi] >= 0 && b.dist[fi] <= range) setPath(f, b.prev, fi);
  });
}
function ping(real) {
  var b = bfs(p.cy * cols + p.cx);
  if (real) {
    if (state !== 'play' || cd > 0 || left <= 0) return;
    cd = 1.4; if (isFinite(left)) left--;
    $('ping').classList.add('wait'); tone(900, 350, .6, 'sine', .18);
    alertFoes(cfg.hearing, b); hud();
  }
  waves.push({ dist: b.dist, t: 0, seen: new Uint8Array(cols * rows) });
}

function want() { return held.length ? held[held.length - 1] : -1; }
function stepPlayer(dt) {
  if (!p.mv) {
    var d = want();
    if (d >= 0 && !maze[p.cy * cols + p.cx][d]) p.mv = { d: d, t: 0, fx: p.cx, fy: p.cy };
  }
  if (p.mv) {
    p.mv.t += dt * 4.6;
    var t = Math.min(1, p.mv.t), v = D[p.mv.d];
    p.x = p.mv.fx + v[0] * t; p.y = p.mv.fy + v[1] * t;
    if (t >= 1) { p.cx = p.mv.fx + v[0]; p.cy = p.mv.fy + v[1]; p.x = p.cx; p.y = p.cy; p.mv = null; }
  }
}
function stepFoe(f, dt) {
  if (f.pause > 0) { f.pause -= dt; return; }
  if (!f.path.length) {
    var fi = f.cy * cols + f.cx;
    if (f.alert && f.stalk > 0) {
      var s = f.stalk - 1, r = bfs(p.cy * cols + p.cx);
      setPath(f, r.prev, fi); f.stalk = s; f.pause = 1; return;
    }
    f.alert = false;
    var o = [], k;
    for (k = 0; k < 4; k++) if (!maze[fi][k]) o.push(fi + D[k][1] * cols + D[k][0]);
    var o2 = o.filter(function (c) { return c !== f.last; });
    if (o2.length) o = o2;
    f.last = fi; f.path = [o[Math.floor(Math.random() * o.length)]];
  }
  var ti = f.path[0], tx = ti % cols, ty = Math.floor(ti / cols);
  var dx = tx - f.x, dy = ty - f.y, dist = Math.hypot(dx, dy), s2 = (f.alert ? cfg.chase : cfg.wander) * dt;
  if (dist <= s2) { f.x = tx; f.y = ty; f.cx = tx; f.cy = ty; f.path.shift(); }
  else { f.x += dx / dist * s2; f.y += dy / dist * s2; }
}

function update(dt) {
  var i, k;
  if (cd > 0) { cd -= dt; if (cd <= 0) $('ping').classList.remove('wait'); }
  if (previewT > 0) {
    previewT -= dt; L.fill(1); exit.lit = 1; shards.forEach(function (s) { s.lit = 1; });
    if (previewT <= 0) { L.fill(.5); exit.lit = .5; shards.forEach(function (s) { s.lit = .5; }); }
  } else { stepPlayer(dt); levelTime += dt; $('tm').textContent = levelTime.toFixed(1); }
  foes.forEach(function (f) {
    if (previewT <= 0) {
      stepFoe(f, dt);
      if (!f.alert && Math.hypot(p.x - f.x, p.y - f.y) < 1.6) alertFoes(4);
    }
    f.lit = Math.max(0, f.lit - dt * 1.2);
  });
  for (i = 0; i < L.length; i++) if (L[i] > 0) L[i] = Math.max(0, L[i] - dt * .45);
  for (i = 0; i < G.length; i++) if (G[i] > 0) G[i] = Math.max(0, G[i] - dt * 3);
  shards.forEach(function (s) { s.lit = Math.max(0, s.lit - dt * .8); });
  exit.lit = Math.max(0, exit.lit - dt * .8);
  var pi = p.cy * cols + p.cx;                       // you can feel the walls around you
  for (k = 0; k < 4; k++) if (maze[pi][k]) L[pi * 4 + k] = Math.max(L[pi * 4 + k], .3);
  waves.forEach(function (w) {
    w.t += dt * 16;                                   // sound travels along corridors, not through walls
    for (var c = 0; c < w.dist.length; c++) {
      var d = w.dist[c];
      if (d < 0 || d > cfg.range || d > w.t || w.seen[c]) continue;
      w.seen[c] = 1; G[c] = 1;
      for (var q = 0; q < 4; q++) if (maze[c][q]) L[c * 4 + q] = 1;
      foes.forEach(function (f) { if (Math.round(f.y) * cols + Math.round(f.x) === c) f.lit = 1; });
      shards.forEach(function (s) { if (!s.got && s.y * cols + s.x === c) s.lit = 1; });
      if (exit.y * cols + exit.x === c) exit.lit = 1;
    }
  });
  waves = waves.filter(function (w) { return w.t < cfg.range + 2; });
  for (i = 0; i < shards.length; i++) {
    var s = shards[i];
    if (!s.got && Math.hypot(p.x - s.x, p.y - s.y) < .4) {
      s.got = true; if (isFinite(left)) left += 2;
      tone(700, 1200, .3, 'triangle', .15); hud();
      if (exitOpen()) toast('Exit unlocked', 2000);
    }
  }
  for (i = 0; i < foes.length; i++) if (Math.hypot(p.x - foes[i].x, p.y - foes[i].y) < .55) { lose(); return; }
  if (Math.hypot(p.x - exit.x, p.y - exit.y) < .4) {
    if (exitOpen()) nextLevel();
    else if (!warned) { warned = true; toast('The exit is sealed. Collect every shard first.', 2400); }
  }
}

function nextLevel() {
  var t = Math.round(levelTime * 10) / 10, nb = !bests[level] || t < bests[level];
  if (nb) { bests[level] = t; save('echoMazeBest', bests); }
  lastClear = 'Cleared in ' + t + 's' + (nb ? ' (best!). ' : '. ');
  tone(500, 900, .35, 'triangle', .15);
  if (level >= TOTAL_LEVELS) { win(); return; }
  level++;
  if (level > maxLevel) { maxLevel = level; save('echoMazeMax', maxLevel); }
  if ((level - 1) % 9 === 0) { lives = 3; try { localStorage.setItem('echoMazeCP', level); } catch (e) {} }
  startLevel();
}
function win() {
  state = 'over';
  showMsg('You escaped', 'All ' + TOTAL_LEVELS + ' levels cleared. The dark lets you go.', '', 'Play again', function () { begin(1); });
}
function lose() {
  state = 'over'; tone(140, 40, .9, 'sawtooth', .25); lives--;
  if (lives > 0) {
    showMsg('Caught', lives + (lives === 1 ? ' life' : ' lives') + ' left. The maze reshapes itself.', '', 'Retry level', function () { state = 'play'; startLevel(); });
  } else {
    level = 1 + 9 * Math.floor((level - 1) / 9); lives = 3;
    showMsg('Lost in the dark', 'You return to level ' + level + '.', 'Each zone start is a checkpoint.', 'Restart', function () { state = 'play'; startLevel(); });
  }
}
function openSelect() {
  var g = $('grid'); g.innerHTML = '';
  for (var n = 1; n <= TOTAL_LEVELS; n++) {
    var b = document.createElement('button');
    b.innerHTML = n + '<small>' + (bests[n] ? bests[n] + 's' : (n <= maxLevel ? '-' : 'locked')) + '</small>';
    b.disabled = n > maxLevel;
    (function (n) { b.addEventListener('click', function () { closeSelect(false); hideMsg(); begin(n); }); })(n);
    g.appendChild(b);
  }
  $('sel').classList.remove('hide');
}
function closeSelect(resume) {
  $('sel').classList.add('hide');
  if (resume && maze && state === 'paused') state = 'play';
}
function begin(n) { level = n; lives = 3; state = 'play'; startLevel(); }

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#03070c'; ctx.fillRect(0, 0, W, H);
  if (!maze) return;
  var wc = ZONES[cfg.zone].wall, now = performance.now(), i, k;
  ctx.save(); ctx.translate(ox, oy); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, cell * .08);
  for (i = 0; i < cols * rows; i++) {
    var x = i % cols, y = Math.floor(i / cols), X = x * cell, Y = y * cell, C = cell;
    if (G[i] > .02) { ctx.fillStyle = 'rgba(' + wc + ',' + G[i] * .08 + ')'; ctx.fillRect(X, Y, C, C); }
    for (k = 0; k < 4; k++) {
      var a = L[i * 4 + k];
      if (a < .02 || !maze[i][k]) continue;
      if ((k === 1 && x < cols - 1) || (k === 2 && y < rows - 1)) continue;
      ctx.strokeStyle = 'rgba(' + wc + ',' + a + ')'; ctx.beginPath();
      if (k === 0) { ctx.moveTo(X, Y); ctx.lineTo(X + C, Y); }
      if (k === 1) { ctx.moveTo(X + C, Y); ctx.lineTo(X + C, Y + C); }
      if (k === 2) { ctx.moveTo(X, Y + C); ctx.lineTo(X + C, Y + C); }
      if (k === 3) { ctx.moveTo(X, Y); ctx.lineTo(X, Y + C); }
      ctx.stroke();
    }
  }
  var open = exitOpen(), ex = (exit.x + .5) * cell, ey = (exit.y + .5) * cell;
  var ea = Math.min(1, (cfg.hints ? .3 : 0) + .1 * Math.sin(now / 350) * (cfg.hints ? 1 : 0) + exit.lit * .7);
  if (ea > .02) {
    ctx.strokeStyle = 'rgba(255,209,102,' + ea + ')'; ctx.fillStyle = 'rgba(255,209,102,' + (open ? ea : ea * .15) + ')';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ex, ey, cell * .26, 0, 7); ctx.fill(); ctx.stroke();
  }
  shards.forEach(function (s) {
    if (s.got) return;
    var al = Math.min(1, (cfg.hints ? .22 : 0) + s.lit), sx = (s.x + .5) * cell, sy = (s.y + .5) * cell, r = cell * .2;
    if (al < .03) return;
    ctx.fillStyle = 'rgba(255,240,170,' + al + ')'; ctx.beginPath();
    ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r * .7, sy); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r * .7, sy); ctx.closePath(); ctx.fill();
  });
  foes.forEach(function (f) {
    if (f.lit <= 0) return;
    var fx = (f.x + .5) * cell, fy = (f.y + .5) * cell;
    ctx.fillStyle = 'rgba(255,90,77,' + f.lit * .25 + ')'; ctx.beginPath(); ctx.arc(fx, fy, cell * .6, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,77,' + f.lit + ')'; ctx.beginPath(); ctx.arc(fx, fy, cell * .28, 0, 7); ctx.fill();
  });
  var px = (p.x + .5) * cell, py = (p.y + .5) * cell;
  ctx.fillStyle = 'rgba(211,236,241,.18)'; ctx.beginPath(); ctx.arc(px, py, cell * .5, 0, 7); ctx.fill();
  ctx.fillStyle = '#d3ecf1'; ctx.beginPath(); ctx.arc(px, py, cell * .2, 0, 7); ctx.fill();
  ctx.restore();
  var m = 99; foes.forEach(function (f) { m = Math.min(m, Math.hypot(p.x - f.x, p.y - f.y)); });
  if (m < 4) {
    var al2 = (1 - m / 4) * (.25 + .15 * Math.sin(now / 120));
    var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .7);
    g.addColorStop(0, 'rgba(255,90,77,0)'); g.addColorStop(1, 'rgba(255,90,77,' + al2 + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

function loop(t) {
  var dt = Math.min(.05, (t - last) / 1000); last = t;
  try { if (state === 'play') update(dt); draw(); } catch (e) { if (window.console) console.error(e); }
  requestAnimationFrame(loop);
}

var KM = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
window.addEventListener('keydown', function (e) {
  if (e.code === 'Space') { if (state === 'play') { e.preventDefault(); ping(true); } return; }
  if (e.code in KM) { e.preventDefault(); var d = KM[e.code]; if (held.indexOf(d) < 0) held.push(d); }
});
window.addEventListener('keyup', function (e) {
  if (e.code in KM) { var d = KM[e.code]; held = held.filter(function (x) { return x !== d; }); }
});
Array.prototype.forEach.call(document.querySelectorAll('.pad button'), function (b) {
  var d = +b.dataset.d;
  b.addEventListener('pointerdown', function (e) { e.preventDefault(); if (held.indexOf(d) < 0) held.push(d); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) {
    b.addEventListener(n, function () { held = held.filter(function (x) { return x !== d; }); });
  });
});
$('ping').addEventListener('pointerdown', function (e) { e.preventDefault(); ping(true); });
$('go').addEventListener('click', function () { hideMsg(); if (onGo) onGo(); });
$('go2').addEventListener('click', function () { hideMsg(); if (onGo2) onGo2(); });

$('lvbtn').addEventListener('click', function () { if (state === 'play') state = 'paused'; openSelect(); });
$('selclose').addEventListener('click', function () { closeSelect(true); });
$('go3').addEventListener('click', openSelect);
$('snd').addEventListener('click', function () {
  soundOn = !soundOn; save('echoMazeSnd', soundOn); $('snd').textContent = 'Sound: ' + (soundOn ? 'On' : 'Off'); $('snd').blur();
});

size();
var cp = 1; try { cp = +localStorage.getItem('echoMazeCP') || 1; } catch (e) {}
soundOn = load('echoMazeSnd', true); bests = load('echoMazeBest', {}); maxLevel = Math.max(load('echoMazeMax', 1), cp);
$('snd').textContent = 'Sound: ' + (soundOn ? 'On' : 'Off');
var intro = 'You cannot see the walls. Ping to send sound through the corridors and light them up for a moment. Monsters hear every ping and come for you.';
var help = 'Arrow keys or WASD to move, Space to ping. Collect shards to unlock the exit.';
if (cp > 1) showMsg('Echo Maze', intro, help, 'Continue from level ' + cp, function () { begin(cp); }, 'New game', function () { begin(1); });
else showMsg('Echo Maze', intro, help, 'Start', function () { begin(1); });
$('go3').classList.remove('hide');
requestAnimationFrame(loop);
})();
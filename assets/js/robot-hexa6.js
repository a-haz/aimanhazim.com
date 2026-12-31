/*
 * robot-hexa6.js
 *
 * A six-legged walker, drawn in 3D and then snapped to a grid of small
 * square cells, a bit like a terminal drawing. It walks on a floor of dots
 * it cannot see until its sensor sweeps over it. Warm spots in the floor
 * show up in the one accent colour; the counter in the corner keeps track
 * of how many it has found.
 *
 * The head follows the pointer (or whatever link you hover). A click or a
 * tap sends out a ping that lights up the whole floor for a moment.
 *
 * No libraries. Pauses when the tab is hidden. Reduced motion gets one
 * still frame.
 *
 * <canvas data-robot data-mode="home|lost"> plus optional
 * [data-robot-count] and [data-robot-state] elements on the page, and an
 * optional [data-robot-avoid] element whose box is kept quiet behind text.
 */
function startHexa6Robot(listen) {
  'use strict';

  var canvas = document.querySelector('canvas[data-robot]');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d', { alpha: false });
  var mode = canvas.getAttribute('data-mode') || 'home';
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = !!(mq && mq.matches);
  var html = document.documentElement;

  /* ------------------------------------------------------------ helpers */
  function smooth(v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rng(seed) {
    var s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function hash(a, b) {
    var h = (a * 374761393 + b * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function parseColor(s) {
    s = (s || '').trim();
    if (s[0] === '#') {
      if (s.length === 4) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    }
    var m = s.match(/[\d.]+/g);
    return m ? [+m[0], +m[1], +m[2]] : [20, 20, 20];
  }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function css(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a == null ? 1 : a) + ')'; }

  /* ---------------------------------------------------------- materials */
  var M_PLAIN = 0, M_SEAM = 1, M_JOINT = 2, M_LENS = 3, M_VENT = 4, M_FOOT = 5, M_DARK = 6;
  var K_ROBOT = 1, K_FLOOR = 2, K_WALL = 3, K_HEAT = 4, K_HAZE = 5;

  /* A point set: local positions, normals and a material per point. */
  function PointSet(n) {
    this.n = 0;
    this.p = new Float32Array(n * 3);
    this.q = new Float32Array(n * 3);
    this.m = new Uint8Array(n);
  }
  PointSet.prototype.add = function (x, y, z, nx, ny, nz, m) {
    var i = this.n++, k = i * 3;
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z;
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    this.q[k] = nx / l; this.q[k + 1] = ny / l; this.q[k + 2] = nz / l;
    this.m[i] = m;
  };

  /* Fibonacci sphere directions, mapped onto a rounded box (superellipsoid). */
  function roundedBox(count, a, b, c, e, matFn) {
    var s = new PointSet(count), ga = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < count; i++) {
      var y = 1 - (i + 0.5) / count * 2, r = Math.sqrt(1 - y * y), th = ga * i;
      var dx = Math.cos(th) * r, dy = y, dz = Math.sin(th) * r;
      var f = Math.pow(Math.pow(Math.abs(dx), e) + Math.pow(Math.abs(dy), e) + Math.pow(Math.abs(dz), e), 1 / e);
      var ux = dx / f, uy = dy / f, uz = dz / f;
      var nx = Math.sign(ux) * Math.pow(Math.abs(ux), e - 1) / a;
      var ny = Math.sign(uy) * Math.pow(Math.abs(uy), e - 1) / b;
      var nz = Math.sign(uz) * Math.pow(Math.abs(uz), e - 1) / c;
      s.add(ux * a, uy * b, uz * c, nx, ny, nz, matFn ? matFn(ux, uy, uz) : M_PLAIN);
    }
    return s;
  }
  /* A unit tube along +x from 0 to 1 with a radius profile. */
  function tube(along, around, r0, r1, mat) {
    var s = new PointSet(along * around);
    for (var i = 0; i < along; i++) {
      var t = (i + 0.5) / along, r = lerp(r0, r1, t);
      for (var j = 0; j < around; j++) {
        var a = (j + (i % 2) * 0.5) / around * Math.PI * 2;
        s.add(t, Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a), Math.sin(a), (i === 2 || i === along - 3) && j % 2 ? M_SEAM : mat);
      }
    }
    return s;
  }
  function sphere(count, r, mat) { return roundedBox(count, r, r, r, 2, function () { return mat; }); }

  /* ------------------------------------------------------------- the robot */
  var BODY = roundedBox(2600, 0.62, 0.15, 0.36, 4.2, function (x, y, z) {
    if (Math.abs(y) < 0.18 && Math.abs(x) < 0.85) {
      if (Math.abs(Math.abs(z) - 0.98) < 0.06 && Math.abs(x) < 0.6 && ((x * 14) | 0) % 2 === 0) return M_VENT;
    }
    if (Math.abs(Math.abs(x) - 0.35) < 0.035 && y > -0.2) return M_SEAM;
    if (Math.abs(y + 0.55) < 0.06) return M_SEAM;
    if (y < -0.7) return M_DARK;
    return M_PLAIN;
  });
  var DECK = roundedBox(900, 0.38, 0.05, 0.24, 3, function (x, y, z) {
    if (y > 0.6 && Math.abs(z) < 0.15) return M_SEAM;
    return M_PLAIN;
  });
  var HEAD = roundedBox(1500, 0.2, 0.12, 0.22, 3.6, function (x, y, z) {
    if (x > 0.72 && Math.abs(y) < 0.32 && Math.abs(z) < 0.72) return M_LENS;
    if (x > 0.55 && Math.abs(y) < 0.5) return M_DARK;
    if (Math.abs(x) < 0.08) return M_SEAM;
    return M_PLAIN;
  });
  var NECK = tube(8, 12, 0.055, 0.05, M_DARK);
  var FEMUR = tube(26, 10, 0.05, 0.038, M_PLAIN);
  var TIBIA = tube(34, 9, 0.036, 0.018, M_PLAIN);
  var KNEE = sphere(140, 0.062, M_JOINT);
  var HIP = sphere(140, 0.075, M_JOINT);
  var FOOT = sphere(50, 0.03, M_FOOT);
  var L1 = 0.56, L2 = 0.8, HEIGHT = 0.56;

  // hip mounts (body local) and neutral foot spots (body local, on the floor)
  var LEGS = [];
  [[0.44, 0.33], [0, 0.38], [-0.44, 0.33]].forEach(function (h, i) {
    [1, -1].forEach(function (side) {
      LEGS.push({
        hx: h[0], hz: h[1] * side, side: side,
        fx: h[0] * 1.55 + (i === 0 ? 0.12 : i === 2 ? -0.12 : 0), fz: (h[1] + 0.62) * side,
        group: (i + (side > 0 ? 0 : 1)) % 2,
        foot: [0, 0, 0], knee: [0, 0, 0], hip: [0, 0, 0]
      });
    });
  });

  /* -------------------------------------------------------------- the world */
  var R = rng(7);
  var FLOOR_X = 5.2, FLOOR_Z = 3.4, SP = 0.2;
  var floor = [];
  for (var fx = -FLOOR_X; fx < FLOOR_X; fx += SP) {
    for (var fz = -FLOOR_Z; fz <= FLOOR_Z + 1e-6; fz += SP) {
      floor.push({ x: fx + (R() - 0.5) * 0.06, z: fz + (R() - 0.5) * 0.06, seen: 0, j: R() });
    }
  }
  var heats = [], walls = [];
  function newHeat(x) {
    var side = R() < 0.5 ? -1 : 1;
    return { x: x, z: side * (0.4 + R() * 2.4), r: 0.22 + R() * 0.2, found: false, glow: 0 };
  }
  function newWall(x) {
    var side = R() < 0.5 ? -1 : 1, w = 0.3 + R() * 0.7, d = 0.25 + R() * 0.5, h = 0.25 + R() * 0.9;
    var z = side * (1.5 + R() * 1.6), pts = [], st = 0.11;
    for (var a = -w / 2; a <= w / 2 + 1e-6; a += st) {
      for (var y = st / 2; y <= h; y += st) {
        pts.push([a, y, -d / 2], [a, y, d / 2]);
      }
    }
    for (var b = -d / 2 + st; b < d / 2; b += st) {
      for (var y2 = st / 2; y2 <= h; y2 += st) pts.push([-w / 2, y2, b], [w / 2, y2, b]);
    }
    for (var a2 = -w / 2; a2 <= w / 2 + 1e-6; a2 += st) for (var b2 = -d / 2; b2 <= d / 2 + 1e-6; b2 += st) pts.push([a2, h, b2]);
    return { x: x, z: z, pts: pts, seen: new Float32Array(pts.length) };
  }
  for (var hi = 0; hi < 5; hi++) heats.push(newHeat(-FLOOR_X + (hi + 0.5) * (2 * FLOOR_X / 5) + (R() - 0.5)));
  for (var wi = 0; wi < 3; wi++) walls.push(newWall(-FLOOR_X + (wi + 0.6) * (2 * FLOOR_X / 3)));
  var haze = [];
  var pings = [];
  var found = 0;

  /* ------------------------------------------------------------- the state */
  var t = 0, phase = 0, speed = 0.5, speedTarget = 0.5;
  var stateName = 'explore', stateUntil = 9;
  var headYaw = 0, headPitch = -0.25, hyV = 0, hpV = 0;
  var camYaw = 0.62, camPitch = 0.34, camYawT = 0.62, camPitchT = 0.34;
  var pointer = { x: 0, y: 0, active: false, at: -99, target: null };
  var crouch = 0;

  /* --------------------------------------------------------------- layout */
  var W = 0, H = 0, dpr = 1, cell = 10, cols = 0, rows = 0, scale = 100, cx = 0, cy = 0;
  var zbuf, lum, kind, mat, heatv, nxs, nys;
  var dimv = null, safeBottom = 0, bounds = null, disposed = false;
  var avoidEls = document.querySelectorAll('[data-robot-avoid], header.top');
  var countEl = document.querySelector('[data-robot-count]');
  var stateEl = document.querySelector('[data-robot-state]');
  var colors = {}, atlas = null, glyphs = '.:-=+*x#%@o/\\|', glyphIndex = {};
  for (var gi = 0; gi < glyphs.length; gi++) glyphIndex[glyphs[gi]] = gi;
  var LEVELS = 14;
  var G_DOT = 0, G_COLON = 1, G_DASH = 2, G_PLUS = 4, G_STAR = 5, G_X = 6, G_HASH = 7, G_AT = 9, G_O = 10, G_SLASH = 11, G_BACK = 12, G_BAR = 13;

  function readColors() {
    var cs = getComputedStyle(html);
    colors.bg = parseColor(cs.getPropertyValue('--bg'));
    colors.fg = parseColor(cs.getPropertyValue('--fg'));
    colors.accent = parseColor(cs.getPropertyValue('--accent'));
    colors.light = html.getAttribute('data-theme') === 'light';
    colors.shade = [];
    for (var i = 0; i < LEVELS; i++) {
      var k = i / (LEVELS - 1);
      colors.shade.push(css(mix(colors.bg, colors.fg, colors.light ? 0.08 + k * 0.78 : 0.06 + k * 0.84)));
    }
    colors.heat = [];
    for (var j = 0; j < 4; j++) colors.heat.push(css(mix(colors.bg, colors.accent, 0.35 + j * 0.22)));
    buildAtlas();
  }

  // glyphs drawn once into a strip, then copied per cell
  function buildAtlas() {
    var gs = Math.round(cell * dpr);
    atlas = document.createElement('canvas');
    atlas.width = gs * glyphs.length; atlas.height = gs * 3;
    var g = atlas.getContext('2d');
    g.font = Math.round(gs * 0.92) + 'px "Geist Mono", ui-monospace, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    var tones = [
      css(colors.bg, colors.light ? 0.9 : 0.85),
      css(colors.fg, 0.75),
      css(colors.light ? colors.bg : mix(colors.bg, colors.accent, 0.25), 0.95)
    ];
    for (var r = 0; r < 3; r++) {
      g.fillStyle = tones[r];
      for (var i = 0; i < glyphs.length; i++) g.fillText(glyphs[i], i * gs + gs / 2, r * gs + gs / 2 + gs * 0.04);
    }
    atlas.gs = gs;
  }

  function layout() {
    var r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    var narrow = W < 700;
    cell = narrow ? 6 : (W > 1700 ? 9 : 8);
    cols = Math.ceil(W / cell); rows = Math.ceil(H / cell);
    var n = cols * rows;
    zbuf = new Float32Array(n); lum = new Float32Array(n); kind = new Uint8Array(n);
    mat = new Uint8Array(n); heatv = new Float32Array(n); nxs = new Float32Array(n); nys = new Float32Array(n);
    if (mode === 'lost') {
      scale = Math.min(W * (narrow ? 0.28 : 0.14), H * 0.25);
      cx = W * (narrow ? 0.5 : 0.62); cy = H * (narrow ? 0.36 : 0.42);
    } else if (narrow) {
      scale = Math.min(W * 0.3, H * 0.19);
      cx = W * 0.54; cy = H * 0.33;
    } else {
      scale = Math.min(W * 0.155, H * 0.27);
      cx = W * 0.6; cy = H * 0.4;
    }
    dimv = new Float32Array(n).fill(1);
    safeBottom = H - cell;
    var pad = cell * 4;
    for (var e = 0; e < avoidEls.length; e++) {
      var a = avoidEls[e].getBoundingClientRect();
      if (!a.width || !a.height) continue;
      var x0 = a.left - r.left - 8, y0 = a.top - r.top - 8;
      var x1 = a.right - r.left + 8, y1 = a.bottom - r.top + 8;
      safeBottom = Math.min(safeBottom, y0 - pad);
      for (var yy = 0; yy < rows; yy++) for (var xx = 0; xx < cols; xx++) {
        var px = (xx + 0.5) * cell, py = (yy + 0.5) * cell;
        var d = Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(y0 - py, 0, py - y1));
        var k = smooth(d / pad);
        if (k < dimv[yy * cols + xx]) dimv[yy * cols + xx] = k;
      }
    }
    // Size and centre the scene within the area above the caption.
    scale = Math.min(scale, Math.max(40, (safeBottom - cell * 2) / 1.85));
    cy = safeBottom * 0.5 - cell * 3;
    readColors();
  }

  /* --------------------------------------------------------------- camera */
  var cam = { x: 0, y: 0, z: 0, rx: [1, 0, 0], ry: [0, 1, 0], rz: [0, 0, 1], dist: 5.4, focal: 1 };
  var light = [0, 0, 0];
  var TARGET = [0, 0.42, 0];
  function setCamera() {
    var cp = Math.cos(camPitch), sp = Math.sin(camPitch), cyw = Math.cos(camYaw), syw = Math.sin(camYaw);
    // forward points from the camera to the target
    var fwd = [-cp * syw, -sp, -cp * cyw];
    cam.x = TARGET[0] - fwd[0] * cam.dist; cam.y = TARGET[1] - fwd[1] * cam.dist; cam.z = TARGET[2] - fwd[2] * cam.dist;
    var right = [cyw, 0, -syw];
    var up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    cam.rx = right; cam.ry = [-up[0], -up[1], -up[2]]; cam.rz = fwd;
    cam.focal = scale * cam.dist / 1.0;
    // light from the upper left, a little toward the viewer
    var lx = -0.55 * right[0] - 0.45 * fwd[0];
    var ly = 0.8 - 0.45 * fwd[1];
    var lz = -0.55 * right[2] - 0.45 * fwd[2];
    var ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
    light[0] = lx / ll; light[1] = ly / ll; light[2] = lz / ll;
  }
  // world point to cell; returns depth or -1
  var PX = 0, PY = 0;
  function project(x, y, z) {
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var zc = dx * cam.rz[0] + dy * cam.rz[1] + dz * cam.rz[2];
    if (zc < 0.3) return -1;
    var xc = dx * cam.rx[0] + dy * cam.rx[1] + dz * cam.rx[2];
    var yc = dx * cam.ry[0] + dy * cam.ry[1] + dz * cam.ry[2];
    PX = cx + cam.focal * xc / zc;
    PY = cy + cam.focal * yc / zc;
    return zc;
  }
  // screen point to the floor (y = 0)
  function unproject(sx, sy) {
    var xc = (sx - cx) / cam.focal, yc = (sy - cy) / cam.focal;
    var d = [cam.rz[0] + xc * cam.rx[0] + yc * cam.ry[0], cam.rz[1] + xc * cam.rx[1] + yc * cam.ry[1], cam.rz[2] + xc * cam.rx[2] + yc * cam.ry[2]];
    if (d[1] > -0.02) {
      var l = Math.sqrt(d[0] * d[0] + d[2] * d[2]) || 1;
      return [cam.x + d[0] / l * 6, 0.9 + d[1] * 4, cam.z + d[2] / l * 6, true];
    }
    var k = -cam.y / d[1];
    return [cam.x + d[0] * k, 0, cam.z + d[2] * k, false];
  }

  /* ------------------------------------------------------------- raster */
  function plot(ix, iy, z, l, k, m, h, nx, ny) {
    if (ix < 0 || iy < 0 || ix >= cols || iy >= rows) return;
    var i = iy * cols + ix;
    if (z >= zbuf[i]) return;
    zbuf[i] = z; lum[i] = l; kind[i] = k; mat[i] = m; heatv[i] = h; nxs[i] = nx; nys[i] = ny;
  }

  // transform a point set by a 3x3 basis (columns a, b, c) and origin o
  function drawSet(set, a, b, c, o) {
    var p = set.p, q = set.q, mm = set.m, n = set.n, inv = 1 / cell;
    for (var i = 0; i < n; i++) {
      var k = i * 3, lx = p[k], ly = p[k + 1], lz = p[k + 2];
      var wx = o[0] + a[0] * lx + b[0] * ly + c[0] * lz;
      var wy = o[1] + a[1] * lx + b[1] * ly + c[1] * lz;
      var wz = o[2] + a[2] * lx + b[2] * ly + c[2] * lz;
      var qx = q[k], qy = q[k + 1], qz = q[k + 2];
      var nx = a[0] * qx + b[0] * qy + c[0] * qz;
      var ny = a[1] * qx + b[1] * qy + c[1] * qz;
      var nz = a[2] * qx + b[2] * qy + c[2] * qz;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (nx * (cam.x - wx) + ny * (cam.y - wy) + nz * (cam.z - wz) < 0) continue;
      var z = project(wx, wy, wz);
      if (z < 0) continue;
      var d = nx * light[0] + ny * light[1] + nz * light[2];
      var l = 0.16 + 0.7 * (d > 0 ? d : 0) + 0.14 * (ny > 0 ? ny : 0);
      var m = mm[i];
      if (m === M_DARK) l *= 0.55;
      else if (m === M_JOINT) l = 0.3 + l * 0.75;
      // screen-space normal for the outline characters
      var sx = nx * cam.rx[0] + ny * cam.rx[1] + nz * cam.rx[2];
      var sy = nx * cam.ry[0] + ny * cam.ry[1] + nz * cam.ry[2];
      var f = pendingCount++ * 7;
      if (f + 7 > pending.length) {
        var grown = new Float32Array(Math.max(8192, pending.length * 2));
        grown.set(pending); pending = grown;
      }
      pending[f] = PX; pending[f + 1] = PY; pending[f + 2] = z; pending[f + 3] = l;
      pending[f + 4] = m; pending[f + 5] = sx; pending[f + 6] = sy;
      if (PX < minX) minX = PX;
      if (PX > maxX) maxX = PX;
      if (PY < minY) minY = PY;
      if (PY > maxY) maxY = PY;
    }
  }

  // The collected points include the body, head and every leg.
  var pending = new Float32Array(0), pendingCount = 0;
  var minX = 0, maxX = 0, minY = 0, maxY = 0;
  function finishRobot() {
    var dx = 0, dy = 0;
    if (pendingCount) {
      if (maxY > safeBottom - cell) dy = Math.floor(safeBottom - cell - maxY);
      else if (minY < cell) dy = Math.ceil(cell - minY);
      if (minX < cell) dx = Math.ceil(cell - minX);
      else if (maxX > W - cell) dx = Math.floor(W - cell - maxX);
    }
    // Move the floor with the robot so its feet stay on the ground.
    var sx = Math.round(dx / cell), sy = Math.round(dy / cell);
    if (sx || sy) {
      var arrays = [zbuf, lum, kind, mat, heatv, nxs, nys];
      var copies = arrays.map(function (a) { return a.slice(); });
      zbuf.fill(1e9); kind.fill(0);
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var fromX = x - sx, fromY = y - sy;
        if (fromX < 0 || fromY < 0 || fromX >= cols || fromY >= rows) continue;
        var to = y * cols + x, from = fromY * cols + fromX;
        for (var a = 0; a < arrays.length; a++) arrays[a][to] = copies[a][from];
      }
    }
    var outX0 = Infinity, outY0 = Infinity, outX1 = -Infinity, outY1 = -Infinity;
    for (var n = 0; n < pendingCount; n++) {
      var f = n * 7;
      var gx = Math.floor((pending[f] + dx) / cell), gy = Math.floor((pending[f + 1] + dy) / cell);
      plot(gx, gy, pending[f + 2], pending[f + 3], K_ROBOT, pending[f + 4], 0, pending[f + 5], pending[f + 6]);
      outX0 = Math.min(outX0, gx * cell); outY0 = Math.min(outY0, gy * cell);
      outX1 = Math.max(outX1, (gx + 1) * cell); outY1 = Math.max(outY1, (gy + 1) * cell);
    }
    bounds = { minX: outX0, minY: outY0, maxX: outX1, maxY: outY1, limit: safeBottom };
  }

  var IDENT_A = [1, 0, 0], IDENT_B = [0, 1, 0], IDENT_C = [0, 0, 1];
  function segBasis(A, B) {
    var a = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    var len = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
    var u = [a[0] / len, a[1] / len, a[2] / len];
    var ref = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    var v = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]];
    var vl = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); v = [v[0] / vl, v[1] / vl, v[2] / vl];
    var w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    return [a, v, w];
  }

  /* ----------------------------------------------------------- simulate */
  var body = { y: HEIGHT, pitch: 0, roll: 0 };
  function rotY(v, ang) { var c = Math.cos(ang), s = Math.sin(ang); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; }
  function bodyBasis() {
    // small pitch about z, roll about x
    var cp = Math.cos(body.pitch), sp = Math.sin(body.pitch), cr = Math.cos(body.roll), sr = Math.sin(body.roll);
    var a = [cp, sp, 0];
    var b = [-sp * cr, cp * cr, sr];
    var c = [sp * sr, -cp * sr, cr];
    return [a, b, c];
  }
  function toWorld(B, o, lx, ly, lz) {
    return [o[0] + B[0][0] * lx + B[1][0] * ly + B[2][0] * lz, o[1] + B[0][1] * lx + B[1][1] * ly + B[2][1] * lz, o[2] + B[0][2] * lx + B[1][2] * ly + B[2][2] * lz];
  }

  var shownKey = '';
  function setState(name, dur) { stateName = name; stateUntil = t + dur; }
  function label(force) {
    if (!stateEl) return;
    var key = reduce ? 'still' : (pointer.active && t - pointer.at < 3 && mode !== 'lost' ? 'follow' : stateName);
    if (key === shownKey && !force) return;
    shownKey = key;
    stateEl.textContent = key;
  }
  function bump() { found++; if (countEl) countEl.textContent = (found < 10 ? '0' : '') + (found % 100); }

  function step(dt) {
    t += dt;
    var following = pointer.active && t - pointer.at < 3;
    if (mode === 'lost') {
      speedTarget = 0;
      if (stateName !== 'idle') setState('idle', 1e9);
    } else if (t > stateUntil) {
      if (stateName === 'explore') { setState('idle', 4 + R() * 3); }
      else setState('explore', 9 + R() * 7);
    }
    if (mode !== 'lost') speedTarget = stateName === 'idle' ? 0 : (following ? 0.32 : 0.5);
    label();
    speed += (speedTarget - speed) * Math.min(1, dt * 1.2);
    crouch += ((stateName === 'idle' ? 1 : 0) - crouch) * Math.min(1, dt * 1.5);

    // gait: a tripod, half the legs on the floor at any time
    var freq = 0.95;
    phase = (phase + dt * freq) % 1;
    var stride = speed / (2 * freq), lift = 0.16 * clamp(speed / 0.25, 0, 1);
    body.y = HEIGHT - crouch * 0.07 + 0.018 * Math.sin(phase * Math.PI * 4) * clamp(speed / 0.3, 0, 1) + 0.006 * Math.sin(t * 1.7);
    body.roll = 0.03 * Math.sin(phase * Math.PI * 2) * clamp(speed / 0.3, 0, 1);
    body.pitch = -0.02 - crouch * 0.03 + 0.012 * Math.sin(t * 0.9);

    // the world slides back under the robot
    var dx = speed * dt;
    for (var i = 0; i < floor.length; i++) {
      var f = floor[i];
      f.x -= dx;
      if (f.x < -FLOOR_X) { f.x += 2 * FLOOR_X; f.seen = 0; }
      f.seen *= Math.exp(-dt * 0.35);
    }
    for (var h = 0; h < heats.length; h++) {
      heats[h].x -= dx; heats[h].glow *= Math.exp(-dt * 0.25);
      if (heats[h].x < -FLOOR_X - 0.5) heats[h] = newHeat(FLOOR_X + R() * 1.5);
    }
    for (var w = 0; w < walls.length; w++) {
      var wl = walls[w];
      wl.x -= dx;
      for (var s = 0; s < wl.seen.length; s++) wl.seen[s] *= Math.exp(-dt * 0.3);
      if (wl.x < -FLOOR_X - 1) walls[w] = newWall(FLOOR_X + 0.6 + R() * 2);
    }
    for (var z = haze.length - 1; z >= 0; z--) {
      var hz = haze[z]; hz.y += dt * hz.v; hz.x -= dx; hz.life -= dt;
      if (hz.life <= 0) haze.splice(z, 1);
    }
    for (var p = pings.length - 1; p >= 0; p--) { pings[p].r += dt * 3.2; if (pings[p].r > 7) pings.splice(p, 1); }

    // where the head wants to look
    var ty, tp;
    var headPos = [0.6, body.y + 0.26, 0];
    if (following && pointer.target) {
      var tg = pointer.target;
      ty = Math.atan2(-(tg[2] - headPos[2]), tg[0] - headPos[0]);
      tp = Math.atan2(tg[1] - headPos[1], Math.sqrt(Math.pow(tg[0] - headPos[0], 2) + Math.pow(tg[2] - headPos[2], 2)));
    } else if (stateName === 'idle') {
      ty = Math.sin(t * 0.7) * 1.05; tp = -0.32 + 0.12 * Math.sin(t * 0.43);
    } else {
      ty = Math.sin(t * 0.37) * 0.6 + Math.sin(t * 0.13) * 0.25; tp = -0.3 + 0.08 * Math.sin(t * 0.5);
    }
    ty = clamp(ty, -1.5, 1.5); tp = clamp(tp, -0.7, 0.45);
    // a spring, so it settles instead of snapping
    var k = 26, damp = 9;
    hyV += (k * (ty - headYaw) - damp * hyV) * dt; headYaw += hyV * dt;
    hpV += (k * (tp - headPitch) - damp * hpV) * dt; headPitch += hpV * dt;

    // camera drifts, and leans a little toward the pointer
    var px = pointer.active ? (pointer.x / W - 0.5) : 0, py = pointer.active ? (pointer.y / H - 0.5) : 0;
    camYawT = 0.62 + 0.28 * Math.sin(t * 0.045) + px * 0.35;
    camPitchT = 0.36 + 0.05 * Math.sin(t * 0.07) + py * 0.12;
    camYaw += (camYawT - camYaw) * Math.min(1, dt * 1.4);
    camPitch += (camPitchT - camPitch) * Math.min(1, dt * 1.4);

    sense(dt, headPos);
  }

  // the sensor: a cone from the head, plus any ping rings
  function sense(dt, headPos) {
    var dirYaw = headYaw, dirPitch = headPitch;
    var dxh = Math.cos(dirPitch) * Math.cos(dirYaw), dyh = Math.sin(dirPitch), dzh = -Math.cos(dirPitch) * Math.sin(dirYaw);
    var cosCone = Math.cos(0.36), reach = 4.6;
    function seeAmount(x, y, z) {
      var vx = x - headPos[0], vy = y - headPos[1], vz = z - headPos[2];
      var d = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (d > reach || d < 0.05) return 0;
      var c = (vx * dxh + vy * dyh + vz * dzh) / d;
      if (c < cosCone) return 0;
      return (1 - d / reach) * clamp((c - cosCone) / (1 - cosCone) * 3, 0, 1);
    }
    for (var i = 0; i < floor.length; i++) {
      var f = floor[i], s = seeAmount(f.x, 0, f.z);
      for (var p = 0; p < pings.length; p++) {
        var rr = Math.sqrt(f.x * f.x + f.z * f.z), dd = Math.abs(rr - pings[p].r);
        if (dd < 0.25) s = Math.max(s, (1 - dd / 0.25) * (1 - pings[p].r / 7.5));
      }
      if (s > f.seen) f.seen = Math.min(1, f.seen + (s - f.seen) * Math.min(1, dt * 8));
    }
    for (var w = 0; w < walls.length; w++) {
      var wl = walls[w];
      for (var j = 0; j < wl.pts.length; j++) {
        var q = wl.pts[j], x = wl.x + q[0], z = wl.z + q[2], s2 = seeAmount(x, q[1], z);
        for (var p2 = 0; p2 < pings.length; p2++) {
          var r2 = Math.sqrt(x * x + z * z), d2 = Math.abs(r2 - pings[p2].r);
          if (d2 < 0.3) s2 = Math.max(s2, (1 - d2 / 0.3) * (1 - pings[p2].r / 7.5));
        }
        if (s2 > wl.seen[j]) wl.seen[j] = Math.min(1, wl.seen[j] + (s2 - wl.seen[j]) * Math.min(1, dt * 8));
      }
    }
    for (var h = 0; h < heats.length; h++) {
      var ht = heats[h], s3 = seeAmount(ht.x, 0, ht.z);
      for (var p3 = 0; p3 < pings.length; p3++) {
        var r3 = Math.sqrt(ht.x * ht.x + ht.z * ht.z);
        if (Math.abs(r3 - pings[p3].r) < 0.35) s3 = Math.max(s3, 0.8);
      }
      if (s3 > 0.15) {
        ht.glow = Math.min(1, ht.glow + dt * 3);
        if (!ht.found && ht.glow > 0.5) { ht.found = true; bump(); }
        if (!reduce && R() < dt * 14) haze.push({ x: ht.x + (R() - 0.5) * ht.r * 1.4, y: 0.05, z: ht.z + (R() - 0.5) * ht.r * 1.4, v: 0.25 + R() * 0.3, life: 1.4 + R() });
      }
    }
  }

  /* ------------------------------------------------------------- render */
  function render() {
    if (disposed) return;
    pendingCount = 0;
    minX = minY = Infinity; maxX = maxY = -Infinity;
    setCamera();
    zbuf.fill(1e9); kind.fill(0);
    var inv = 1 / cell;

    // floor dots, walls and heat
    for (var i = 0; i < floor.length; i++) {
      var f = floor[i];
      var z = project(f.x, 0, f.z);
      if (z < 0) continue;
      var heat = 0;
      for (var h = 0; h < heats.length; h++) {
        var ht = heats[h], ddx = f.x - ht.x, ddz = f.z - ht.z, dd = ddx * ddx + ddz * ddz;
        if (dd < ht.r * ht.r * 2.2) heat = Math.max(heat, ht.glow * (1 - dd / (ht.r * ht.r * 2.2)));
      }
      var edge = 1 - clamp((Math.abs(f.x) - FLOOR_X * 0.55) / (FLOOR_X * 0.45), 0, 1);
      edge *= 1 - clamp((Math.abs(f.z) - FLOOR_Z * 0.5) / (FLOOR_Z * 0.5), 0, 1);
      var base = 0.06 + 0.07 * edge;
      var l = (base + f.seen * 0.75) * edge;
      if (l < 0.03 && heat < 0.05) continue;
      plot((PX * inv) | 0, (PY * inv) | 0, z + 0.5, l, heat > 0.08 ? K_HEAT : K_FLOOR, 0, heat, f.j, f.seen);
    }
    for (var w = 0; w < walls.length; w++) {
      var wl = walls[w];
      for (var j = 0; j < wl.pts.length; j++) {
        var s = wl.seen[j];
        if (s < 0.04) continue;
        var q = wl.pts[j], zz = project(wl.x + q[0], q[1], wl.z + q[2]);
        if (zz < 0) continue;
        plot((PX * inv) | 0, (PY * inv) | 0, zz + 0.2, s * 0.62, K_WALL, 0, 0, hash(w, j), s);
      }
    }
    for (var k = 0; k < haze.length; k++) {
      var hz = haze[k], z3 = project(hz.x, hz.y, hz.z);
      if (z3 < 0) continue;
      plot((PX * inv) | 0, (PY * inv) | 0, z3, clamp(hz.life, 0, 1), K_HAZE, 0, clamp(hz.life, 0, 1), 0, 0);
    }

    // the robot: legs first, from the body frame
    var B = bodyBasis(), O = [0, body.y, 0];
    drawSet(BODY, B[0], B[1], B[2], O);
    drawSet(DECK, B[0], B[1], B[2], toWorld(B, O, -0.05, 0.17, 0));
    var stride = speed / (2 * 0.95), lift = 0.16 * clamp(speed / 0.25, 0, 1);
    for (var g = 0; g < LEGS.length; g++) {
      var L = LEGS[g];
      var ph = (phase + L.group * 0.5) % 1, fx, fy = 0;
      if (ph < 0.5) { fx = L.fx + stride / 2 - stride * (ph / 0.5); }
      else { var sw = (ph - 0.5) / 0.5, e = sw * sw * (3 - 2 * sw); fx = L.fx - stride / 2 + stride * e; fy = lift * Math.sin(Math.PI * sw); }
      var fz = L.fz + (L.side * crouch * 0.05);
      var hip = toWorld(B, O, L.hx, -0.03, L.hz);
      var foot = [fx, fy + 0.03, fz];
      // two link inverse kinematics in the vertical plane through hip and foot
      var vx = foot[0] - hip[0], vz = foot[2] - hip[2], vy = foot[1] - hip[1];
      var d = Math.sqrt(vx * vx + vz * vz), r = Math.min(L1 + L2 - 0.01, Math.sqrt(d * d + vy * vy));
      var a1 = Math.atan2(vy, d) + Math.acos(clamp((L1 * L1 + r * r - L2 * L2) / (2 * L1 * r), -1, 1));
      var hxn = vx / (d || 1), hzn = vz / (d || 1);
      var knee = [hip[0] + hxn * Math.cos(a1) * L1, hip[1] + Math.sin(a1) * L1, hip[2] + hzn * Math.cos(a1) * L1];
      var fb = segBasis(hip, knee), tb = segBasis(knee, foot);
      drawSet(FEMUR, fb[0], fb[1], fb[2], hip);
      drawSet(TIBIA, tb[0], tb[1], tb[2], knee);
      drawSet(HIP, IDENT_A, IDENT_B, IDENT_C, hip);
      drawSet(KNEE, IDENT_A, IDENT_B, IDENT_C, knee);
      drawSet(FOOT, IDENT_A, IDENT_B, IDENT_C, foot);
    }
    // neck and head
    var neckBase = toWorld(B, O, 0.46, 0.13, 0), neckTop = toWorld(B, O, 0.6, 0.33, 0);
    var nb = segBasis(neckBase, neckTop);
    drawSet(NECK, nb[0], nb[1], nb[2], neckBase);
    var cyh = Math.cos(headYaw), syh = Math.sin(headYaw), cph = Math.cos(headPitch), sph = Math.sin(headPitch);
    var ha = [cph * cyh, sph, -cph * syh];
    var hb = [-sph * cyh, cph, sph * syh];
    var hc = [syh, 0, cyh];
    drawSet(HEAD, ha, hb, hc, [neckTop[0] + ha[0] * 0.05, neckTop[1] + 0.05, neckTop[2] + ha[2] * 0.05]);

    finishRobot();
    paint();
  }

  function paint() {
    var c = ctx, s = cell * dpr, gap = Math.max(1, Math.round(dpr)), sz = s - gap;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = css(colors.bg);
    c.fillRect(0, 0, canvas.width, canvas.height);
    var tick = (t * 6) | 0, gs = atlas.gs;
    var buckets = [];
    for (var b = 0; b < LEVELS; b++) buckets.push([]);
    var hot = [[], [], [], []], glyph = [];
    for (var iy = 0; iy < rows; iy++) {
      for (var ix = 0; ix < cols; ix++) {
        var i = iy * cols + ix, kd = kind[i];
        if (!kd) continue;
        var dv = dimv[i];
        if (dv <= 0) continue;
        var l = lum[i];
        if (dv < 1) l *= kd === K_ROBOT ? 0.25 + 0.75 * dv : 0.15 + 0.85 * dv;
        if (kd === K_FLOOR) {
          var seen = nys[i];
          if (seen < 0.25) {
            // a faint dot, not a full cell
            var lv = clamp((l * 2.2 * (LEVELS - 1)) | 0, 0, LEVELS - 1);
            buckets[lv].push(ix, iy, 1);
          } else {
            buckets[clamp((l * (LEVELS - 1)) | 0, 0, LEVELS - 1)].push(ix, iy, 0);
            if (seen > 0.5 && nxs[i] < 0.35) glyph.push(ix, iy, nxs[i] < 0.12 ? G_PLUS : G_DOT, 1);
          }
        } else if (kd === K_HEAT || kd === K_HAZE) {
          var hv = heatv[i] * dv;
          if (hv < 0.1) continue;
          hot[clamp((hv * 4) | 0, 0, 3)].push(ix, iy);
          if (kd === K_HEAT && hv > 0.55 && hash(ix, iy + tick) < 0.35) glyph.push(ix, iy, hash(ix, iy) < 0.5 ? G_STAR : G_PLUS, 2);
        } else if (kd === K_WALL) {
          buckets[clamp((l * (LEVELS - 1)) | 0, 0, LEVELS - 1)].push(ix, iy, 0);
          if (nxs[i] < 0.4) glyph.push(ix, iy, nxs[i] < 0.15 ? G_HASH : G_COLON, 1);
        } else {
          var m = mat[i];
          if (m === M_LENS) { hot[3].push(ix, iy); if (hash(ix, iy + tick) < 0.3) glyph.push(ix, iy, G_DASH, 2); continue; }
          // silhouette: a neighbour with nothing, or something much further away
          var z0 = zbuf[i];
          var up = iy > 0 ? i - cols : -1, dn = iy < rows - 1 ? i + cols : -1, lf = ix > 0 ? i - 1 : -1, rt = ix < cols - 1 ? i + 1 : -1;
          var oU = up < 0 || kind[up] !== K_ROBOT || zbuf[up] > z0 + 0.3;
          var oD = dn < 0 || kind[dn] !== K_ROBOT || zbuf[dn] > z0 + 0.3;
          var oL = lf < 0 || kind[lf] !== K_ROBOT || zbuf[lf] > z0 + 0.3;
          var oR = rt < 0 || kind[rt] !== K_ROBOT || zbuf[rt] > z0 + 0.3;
          // a thin rim of light on top edges, a touch of shadow underneath
          if (oU) l = Math.min(1, l + 0.22); else if (oD) l *= 0.7;
          else if (oL || oR) l = Math.min(1, l + 0.08);
          buckets[clamp((l * (LEVELS - 1)) | 0, 0, LEVELS - 1)].push(ix, iy, 0);
          var hsh = hash(ix * 7 + (tick >> 3), iy);
          if (m === M_VENT && hsh < 0.7) glyph.push(ix, iy, G_COLON, 0);
          else if (m === M_SEAM && hsh < 0.35) glyph.push(ix, iy, Math.abs(nxs[i]) > Math.abs(nys[i]) ? G_BAR : G_DASH, 0);
        }
      }
    }
    for (var lv2 = 0; lv2 < LEVELS; lv2++) {
      var arr = buckets[lv2];
      if (!arr.length) continue;
      c.fillStyle = colors.shade[lv2];
      for (var a = 0; a < arr.length; a += 3) {
        if (arr[a + 2]) { var ds = Math.max(1.5, s * 0.22); c.fillRect(arr[a] * s + (s - ds) / 2, arr[a + 1] * s + (s - ds) / 2, ds, ds); }
        else c.fillRect(arr[a] * s, arr[a + 1] * s, sz, sz);
      }
    }
    for (var hl = 0; hl < 4; hl++) {
      var hr = hot[hl];
      if (!hr.length) continue;
      c.fillStyle = colors.heat[hl];
      for (var e = 0; e < hr.length; e += 2) c.fillRect(hr[e] * s, hr[e + 1] * s, sz, sz);
    }
    for (var q = 0; q < glyph.length; q += 4) {
      var gi2 = glyph[q + 2];
      // tone row: 0 dark ink on light cells, 1 light ink, 2 for accent cells
      var row = glyph[q + 3];
      if (row === 0 && lum[glyph[q + 1] * cols + glyph[q]] < 0.5) row = 1;
      c.drawImage(atlas, gi2 * gs, row * gs, gs, gs, glyph[q] * s, glyph[q + 1] * s, gs, gs);
    }
  }

  /* --------------------------------------------------------------- loop */
  var raf = 0, last = 0, running = false;
  function frame(now) {
    raf = 0;
    if (!running) return;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    step(dt);
    render();
    raf = requestAnimationFrame(frame);
  }
  function start() { if (disposed || document.hidden || reduce || running) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

  function still() {
    // a settled, readable pose: the floor partly mapped, one warm spot found
    t = 0; phase = 0.18; speed = 0; crouch = 0.4;
    stateName = 'idle';
    headYaw = 0.55; headPitch = -0.3;
    camYaw = 0.6; camPitch = 0.36;
    pings = [{ r: 2.4 }];
    for (var i = 0; i < 40; i++) {
      var hp = [0.6, HEIGHT + 0.2, 0];
      sense(0.1, hp);
      pings[0].r += 0.08;
    }
    pings = [];
    speed = 0.0001;
    render();
    label(true);
  }

  function retarget() {
    if (!pointer.active) return;
    pointer.target = unproject(pointer.x, pointer.y);
  }

  function boot() {
    layout();
    if (reduce) { still(); }
    else {
      // warm up so the first frame is not empty
      for (var i = 0; i < 90; i++) step(1 / 30);
      render();
      start();
    }
    label();
    if (countEl) countEl.textContent = (found < 10 ? '0' : '') + (found % 100);
    canvas.classList.add('is-on');
  }

  var host = canvas.closest('[data-robot-host]') || document;
  listen(host, 'pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; pointer.active = true; pointer.at = t;
    var link = e.target.closest && e.target.closest('a, button');
    if (link) {
      var lr = link.getBoundingClientRect();
      pointer.x = lr.left + lr.width / 2 - r.left; pointer.y = lr.top + lr.height / 2 - r.top;
    }
    retarget();
  }, { passive: true });
  listen(document, 'pointerleave', function () { pointer.active = false; });
  listen(host, 'pointerdown', function (e) {
    if (e.target.closest && e.target.closest('a, button, input, label, summary, nav, header')) return;
    var r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; pointer.active = true; pointer.at = t;
    retarget();
    if (reduce) return;
    pings.push({ r: 0.4 });
    if (stateName === 'idle' && mode !== 'lost') setState('explore', 8 + R() * 5);
  }, { passive: true });
  listen(document, 'focusin', function (e) {
    var a = e.target.closest && e.target.closest('a, button');
    if (!a || reduce) return;
    var r = canvas.getBoundingClientRect(), lr = a.getBoundingClientRect();
    pointer.x = lr.left + lr.width / 2 - r.left; pointer.y = lr.top + lr.height / 2 - r.top; pointer.active = true; pointer.at = t;
    retarget();
  });

  listen(document, 'visibilitychange', function () { if (document.hidden) stop(); else start(); });
  var rt = 0, observer = null;
  function scheduleLayout() {
    clearTimeout(rt);
    rt = setTimeout(function () { if (!disposed) { layout(); if (reduce) still(); else render(); } }, 80);
  }
  if (window.ResizeObserver) {
    observer = new ResizeObserver(scheduleLayout);
    avoidEls.forEach(function (el) { observer.observe(el); });
  }
  listen(window, 'resize', scheduleLayout);
  listen(document, 'ah:theme', function () { readColors(); if (reduce || !running) render(); });
  if (mq && mq.addEventListener) listen(mq, 'change', function (e) { reduce = e.matches; if (reduce) { stop(); still(); } else start(); });

  // for screenshots and debugging
  window.AH_ROBOT = { ping: function () { pings.push({ r: 0.4 }); }, step: function (n) { for (var i = 0; i < n; i++) step(1 / 60); render(); }, stop: stop, start: start, state: function () { return { t: t, found: found, state: stateName, bounds: bounds }; } };

  boot();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () {
    if (!disposed) { readColors(); render(); }
  });
  return function () {
    disposed = true;
    stop();
    clearTimeout(rt);
    if (observer) observer.disconnect();
  };
}

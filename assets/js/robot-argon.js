// Top-down glyph walker: four articulated legs, orange core and a scanning head.
function startArgonRobot(listen) {
  'use strict';

  var canvas = document.querySelector('canvas[data-robot]');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var html = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = !!(mq && mq.matches);
  var avoidEls = document.querySelectorAll('[data-robot-avoid], header.top');
  var countEl = document.querySelector('[data-robot-count]');
  var stateEl = document.querySelector('[data-robot-state]');
  var W = 0, H = 0, dpr = 1, CELL = 11, cols = 0, rows = 0, limit = 0;
  var cells = new Map(), collecting = false, robotCells = [], pal, fades = [], dim = null;
  var traces = [], ripples = [], beacon = null;
  var t = 0, found = 0, direction = 1, initialized = false, disposed = false;
  var raf = 0, last = 0, running = false, rt = 0, observer = null;
  var pointer = { active: false, x: 0, y: 0, at: -99 };
  var r = { x: 0, y: 0, angle: 0.12, turretAngle: 0, gaitPhase: 0.5, scanPhase: 0, scanning: 0, tx: 0, ty: 0, step: 0 };
  var bounds = null, bodyEnd = 0;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function parse(v) {
    v = (v || '').trim();
    if (v[0] === '#') {
      var h = v.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16); });
    }
    var m = v.match(/[\d.]+/g);
    return m && m.length >= 3 ? m.slice(0, 3).map(Number) : [20, 20, 20];
  }
  function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k; }); }
  function css(c) { return 'rgb(' + c.map(Math.round).join(',') + ')'; }

  function readPalette() {
    var st = getComputedStyle(html);
    var bg = parse(st.getPropertyValue('--bg'));
    var fg = parse(st.getPropertyValue('--fg'));
    var ac = parse(st.getPropertyValue('--accent'));
    pal = {
      bg: css(bg),
      c1: css(mix(bg, fg, 0.07)), c2: css(mix(bg, fg, 0.14)),
      c3: css(mix(bg, fg, 0.27)), c4: css(mix(bg, fg, 0.40)),
      c5: css(mix(bg, fg, 0.62)), c6: css(mix(bg, fg, 0.84)),
      o1: css(mix(bg, ac, 0.70)), o2: css(ac), o3: css(mix(ac, fg, 0.25)),
      b1: css(mix(bg, fg, 0.28)), inkDark: css(bg),
      inkLight: css(fg), inkMuted: css(mix(bg, fg, 0.46)),
      inkFaint: css(mix(bg, fg, 0.18))
    };
  }

  // Glyphs need contrast against the colour behind them, in every palette.
  function luminance(c) {
    var v = parse(c).map(function (n) {
      n /= 255;
      return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  var contrastCache = {};

  function plotCell(x, y, fill, ch, color, alpha) {
    x |= 0; y |= 0;
    if (collecting) {
      robotCells.push({ x: x, y: y, fill: fill, ch: ch, color: color, alpha: alpha == null ? 1 : alpha });
      return;
    }
    store(x, y, fill, ch, color, alpha);
  }
  function store(x, y, fill, ch, color, alpha) {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    var key = y * cols + x, c = cells.get(key);
    if (!c) { c = { x: x, y: y, fill: null, ch: null, color: null, alpha: 1 }; cells.set(key, c); }
    if (fill != null) c.fill = fill;
    if (ch != null) c.ch = ch;
    if (color != null) c.color = color;
    c.alpha = alpha == null ? 1 : alpha;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function toWorld(rx, ry, cosA, sinA, lx, ly) {
    return {
      x: Math.round(rx + lx * cosA - ly * sinA),
      y: Math.round(ry + lx * sinA + ly * cosA)
    };
  }

  function drawGridLine(x0, y0, x1, y1, fill, ch, chColor, alpha) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var steps = Math.max(Math.abs(dx), Math.abs(dy));
    if (steps === 0) {
      plotCell(x0, y0, fill, ch, chColor, alpha);
      return;
    }
    for (var i = 0; i <= steps; i++) {
      var t = i / steps;
      plotCell(
        Math.round(x0 + dx * t),
        Math.round(y0 + dy * t),
        fill,
        ch,
        chColor,
        alpha
      );
    }
  }

  function plotBlock2x2(gx, gy, fill, ch, chColor, alpha) {
    plotCell(gx, gy, fill, ch, chColor, alpha);
    plotCell(gx + 1, gy, fill, ch, chColor, alpha);
    plotCell(gx, gy + 1, fill, ch, chColor, alpha);
    plotCell(gx + 1, gy + 1, fill, ch, chColor, alpha);
  }

  function directionalSlash(angle) {
    var a = normalizeAngle(angle);
    var absA = Math.abs(a);
    if (absA < 0.35 || absA > 2.79) return "-";
    if (Math.abs(absA - Math.PI / 2) < 0.35) return "|";
    return (a > 0 && a < Math.PI / 2) || (a < -Math.PI / 2) ? "\\" : "/";
  }

  // Render Robot Kind 1: Heavy Articulated 4-Legged Walker (distinct spider/quadruped robotics silhouette)
  function drawQuadruped(r, pal) {
    var cosA = Math.cos(r.angle);
    var sinA = Math.sin(r.angle);

    // 1. Four wide-stance mechanical legs (hip servo -> knee actuator -> 2x2 foot pad)
    var legConfigs = [
      { lx: 5.0, ly: -2.8, reachX: 4.5, reachY: -7.5, side: -1, phaseOffset: 0 },
      { lx: 5.0, ly: 2.8, reachX: 4.5, reachY: 7.5, side: 1, phaseOffset: Math.PI },
      { lx: -5.0, ly: -2.8, reachX: -4.5, reachY: -7.5, side: -1, phaseOffset: Math.PI },
      { lx: -5.0, ly: 2.8, reachX: -4.5, reachY: 7.5, side: 1, phaseOffset: 0 }
    ];

    for (var i = 0; i < legConfigs.length; i++) {
      var lc = legConfigs[i];
      var p = r.gaitPhase + lc.phaseOffset;
      var stride = Math.sin(p) * 3.0;
      var lift = Math.max(0, Math.cos(p));

      var hip = toWorld(r.x, r.y, cosA, sinA, lc.lx, lc.ly);
      var knee = toWorld(
        r.x,
        r.y,
        cosA,
        sinA,
        lc.lx + lc.reachX * 0.45 + stride * 0.45,
        lc.reachY * (0.68 - lift * 0.08)
      );
      var foot = toWorld(
        r.x,
        r.y,
        cosA,
        sinA,
        lc.lx + lc.reachX * 0.75 + stride,
        lc.reachY * (1.05 - lift * 0.1)
      );

      // Thick 2-link mechanical leg struts
      drawGridLine(hip.x, hip.y, knee.x, knee.y, pal.c3, "/", pal.inkLight, 0.96);
      drawGridLine(hip.x + 1, hip.y, knee.x + 1, knee.y, pal.c2, "X", pal.inkMuted, 0.92);
      drawGridLine(knee.x, knee.y, foot.x, foot.y, pal.c4, ":", pal.inkDark, 0.96);

      // Knee servo housing (warm orange actuator highlight on front knees)
      var kneeColor = lc.lx > 0 ? pal.o2 : pal.c5;
      plotBlock2x2(knee.x, knee.y, kneeColor, "S", pal.inkDark, 1);

      // 2x2 articulated foot pad
      var footFill = lift > 0.35 ? pal.c6 : pal.c2;
      plotBlock2x2(foot.x, foot.y, footFill, "o", lift > 0.35 ? pal.inkDark : pal.inkLight, 1);
    }

    // 2. Segmented mechanical chassis with narrow articulated waist (-7..+6)
    for (var lx = -7; lx <= 6; lx++) {
      // Hourglass mechanical chassis: wide at front/rear hip mounts, narrow waist at lx = -1..0
      var halfW = 3;
      if (lx === -1 || lx === 0) halfW = 1;
      else if (lx === -7 || lx === 6) halfW = 2;

      for (var ly = -halfW; ly <= halfW; ly++) {
        var wp = toWorld(r.x, r.y, cosA, sinA, lx, ly);
        var fill = pal.c4;
        var ch = "X";
        var chCol = pal.inkDark;

        if (lx === -1 || lx === 0) {
          // Exposed spine universal joint
          fill = pal.c2;
          ch = "=";
          chCol = pal.inkLight;
        } else if (Math.abs(ly) === halfW) {
          fill = pal.c2;
          ch = "S";
          chCol = pal.inkLight;
        } else if (lx >= 2 && lx <= 4 && Math.abs(ly) <= 1) {
          // Thermal processor core (burnt orange)
          fill = (lx + ly) % 2 === 0 ? pal.o2 : pal.o1;
          ch = lx === 3 && ly === 0 ? "8" : "%";
          chCol = pal.inkDark;
        } else if (lx <= -3 && Math.abs(ly) <= 1) {
          // Rear battery & compute module
          fill = (lx + ly) % 2 === 0 ? pal.c6 : pal.c5;
          ch = "S";
          chCol = pal.inkDark;
        }
        plotCell(wp.x, wp.y, fill, ch, chCol, 1);
      }
    }

    // 3. Pivoting sensor turret head (lx = 7..10)
    var headAngle = r.angle + r.turretAngle;
    var hCos = Math.cos(headAngle);
    var hSin = Math.sin(headAngle);
    var neckPos = toWorld(r.x, r.y, cosA, sinA, 6.8, 0);

    for (var hx = 0; hx <= 3; hx++) {
      var hHalf = hx === 0 || hx === 3 ? 1 : 2;
      for (var hy = -hHalf; hy <= hHalf; hy++) {
        var hp = toWorld(neckPos.x, neckPos.y, hCos, hSin, hx, hy);
        var hFill = pal.c5;
        var hCh = "X";
        var hCol = pal.inkDark;

        if (hx === 2 && Math.abs(hy) === 2) {
          // Wide-baseline stereo camera lenses
          hFill = pal.c6;
          hCh = "o";
          hCol = pal.inkDark;
        } else if (hx === 2 && hy === 0) {
          // Thermal camera aperture
          hFill = pal.o2;
          hCh = "8";
          hCol = pal.inkDark;
        } else if (hx === 1 && hy === -1) {
          hFill = pal.b1;
          hCh = "%";
          hCol = pal.inkLight;
        }
        plotCell(hp.x, hp.y, hFill, hCh, hCol, 1);
      }
    }

    bodyEnd = robotCells.length;

    // 4. Sweeping thermal scan cone ahead of sensor turret
    var coneLen = r.scanning > 0 ? 13 : 9;
    var sweep = Math.sin(r.scanPhase * 3.0) * 0.28;
    var leftEdge = headAngle + sweep - 0.36;
    var rightEdge = headAngle + sweep + 0.36;
    for (var d = 4; d <= coneLen; d += 2) {
      var lxRay = Math.round(neckPos.x + Math.cos(leftEdge) * d);
      var lyRay = Math.round(neckPos.y + Math.sin(leftEdge) * d);
      var rxRay = Math.round(neckPos.x + Math.cos(rightEdge) * d);
      var ryRay = Math.round(neckPos.y + Math.sin(rightEdge) * d);
      plotCell(lxRay, lyRay, null, directionalSlash(leftEdge), pal.inkMuted, 0.72);
      plotCell(rxRay, ryRay, null, directionalSlash(rightEdge), pal.inkMuted, 0.72);

      // Arc sample points inside the thermal frustum
      var midX = Math.round(neckPos.x + Math.cos(headAngle + sweep) * d);
      var midY = Math.round(neckPos.y + Math.sin(headAngle + sweep) * d);
      plotCell(
        midX,
        midY,
        d === coneLen - 1 && r.scanning > 0 ? pal.o1 : null,
        ":",
        r.scanning > 0 ? pal.o2 : pal.inkFaint,
        0.75
      );
    }
  }


  function safeLimit(cell) {
    var rect = canvas.getBoundingClientRect(), bottom = H - cell;
    fades = [];
    for (var i = 0; i < avoidEls.length; i++) {
      var b = avoidEls[i].getBoundingClientRect();
      if (!b.width || !b.height) continue;
      var f = { x0: b.left - rect.left - 8, y0: b.top - rect.top - 8,
                x1: b.right - rect.left + 8, y1: b.bottom - rect.top + 8 };
      fades.push(f);
      bottom = Math.min(bottom, f.y0 - cell * 4);
    }
    return bottom;
  }

  function layout() {
    var rect = canvas.getBoundingClientRect();
    var oldW = W, oldH = H, oldCell = CELL;
    W = Math.max(1, Math.round(rect.width)); H = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var available = safeLimit(8);
    // Original desktop grain is 11 px. Scale down only as far as the viewport needs.
    CELL = Math.max(4, Math.min(11, Math.floor((W - 24) / 39), Math.floor((available - 16) / 29)));
    limit = safeLimit(CELL);
    cols = Math.ceil(W / CELL); rows = Math.ceil(H / CELL);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    dim = new Float32Array(cols * rows).fill(1);
    var pad = CELL * 4;
    for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
      var px = (x + 0.5) * CELL, py = (y + 0.5) * CELL;
      for (var i = 0; i < fades.length; i++) {
        var f = fades[i];
        var d = Math.hypot(Math.max(f.x0 - px, 0, px - f.x1), Math.max(f.y0 - py, 0, py - f.y1));
        var k = clamp(d / pad, 0, 1);
        k = k * k * (3 - 2 * k);
        dim[y * cols + x] = Math.min(dim[y * cols + x], k);
      }
    }
    if (!initialized) {
      initialized = true;
      r.x = W * (W < 700 ? 0.46 : 0.57) / CELL;
      r.y = limit * 0.48 / CELL;
      chooseTarget();
    } else {
      var sx = oldW && oldH ? W / oldW : 1, sy = oldW && oldH ? H / oldH : 1;
      var mapx = function (x) { return x * oldCell * sx / CELL; };
      var mapy = function (y) { return y * oldCell * sy / CELL; };
      r.x = mapx(r.x); r.y = mapy(r.y);
      traces.length = 0; ripples.length = 0;
      chooseTarget();
    }
  }

  function chooseTarget() {
    direction *= -1;
    r.tx = (direction > 0 ? W * (W < 700 ? 0.53 : 0.66) : W * (W < 700 ? 0.43 : 0.40)) / CELL;
    r.ty = (limit * (0.43 + Math.random() * 0.12)) / CELL;
    beacon = {
      x: Math.round(clamp(r.tx + direction * 17, 3, cols - 4)),
      y: Math.round(clamp(r.ty, 3, Math.floor(limit / CELL) - 4))
    };
  }

  function update(dt) {
    t += dt;
    r.scanPhase += dt;
    for (var i = traces.length - 1; i >= 0; i--) {
      traces[i].life -= dt * 0.4;
      if (traces[i].life <= 0) traces.splice(i, 1);
    }
    for (var j = ripples.length - 1; j >= 0; j--) {
      ripples[j].r += dt * 4;
      if (ripples[j].r >= ripples[j].max) ripples.splice(j, 1);
    }
    var following = pointer.active && (pointer.mouse || t - pointer.at < 4);
    var tx = following ? pointer.x : r.tx;
    var ty = following ? pointer.y : r.ty;
    var dx = tx - r.x, dy = ty - r.y, dist = Math.hypot(dx, dy);
    if (r.scanning > 0) {
      r.scanning -= dt;
      r.turretAngle = Math.sin(r.scanPhase * 5) * 0.45;
      if (r.scanning <= 0) {
        r.scanning = 0;
        chooseTarget();
      }
    } else if (dist > 2) {
      var desired = Math.atan2(dy, dx);
      var diff = normalizeAngle(desired - r.angle);
      r.angle = normalizeAngle(r.angle + clamp(diff, -1.65 * dt, 1.65 * dt));
      var look = diff;
      if (following) look = Math.atan2(pointer.y - r.y, pointer.x - r.x) - r.angle;
      r.turretAngle += (clamp(normalizeAngle(look), -0.65, 0.65) - r.turretAngle) * Math.min(1, dt * 6);
      var speed = 5.2 * clamp(dist / 4, 0.3, 1) * (1 - Math.min(0.55, Math.abs(diff) * 0.35));
      var travel = Math.min(dist, speed * dt);
      r.x += Math.cos(r.angle) * travel;
      r.y += Math.sin(r.angle) * travel;
      r.gaitPhase += travel * 0.85;
      r.step += travel;
      if (r.step >= 2.2) {
        r.step = 0;
        var side = Math.floor(r.gaitPhase) % 2 === 0 ? 1 : -1;
        var fp = toWorld(r.x, r.y, Math.cos(r.angle), Math.sin(r.angle), -5.5, side * 6.5);
        traces.push({ x: fp.x, y: fp.y, life: 1 });
        if (traces.length > 80) traces.shift();
      }
    } else if (following) {
      r.turretAngle += (0 - r.turretAngle) * Math.min(1, dt * 6);
    } else {
      r.scanning = 1.15;
      if (beacon) ripples.push({ x: beacon.x, y: beacon.y, r: 1.5, max: 8 });
      found++;
      if (countEl) countEl.textContent = (found < 10 ? '0' : '') + found % 100;
      beacon = null;
    }
  }

  function label() {
    var value = reduce ? 'still' : r.scanning > 0 ? 'scan' :
      (pointer.active && (pointer.mouse || t - pointer.at < 4) ? 'follow' : 'walk');
    if (stateEl && stateEl.textContent !== value) stateEl.textContent = value;
  }

  function render() {
    if (disposed) return;
    cells.clear();
    for (var i = 0; i < traces.length; i++) {
      var tr = traces[i];
      store(tr.x | 0, tr.y | 0, null, '.', pal.inkFaint, tr.life * 0.78);
    }
    for (var j = 0; j < ripples.length; j++) {
      var rp = ripples[j], steps = Math.max(12, Math.floor(rp.r * 5.5));
      for (var s = 0; s < steps; s++) {
        var a = s / steps * Math.PI * 2;
        store(Math.round(rp.x + Math.cos(a) * rp.r), Math.round(rp.y + Math.sin(a) * rp.r),
          null, directionalSlash(a), pal.o2, (1 - rp.r / rp.max) * 0.75);
      }
    }
    if (beacon) {
      store(beacon.x, beacon.y, pal.o2, '8', pal.inkDark, 0.95);
    }

    // Capture the body and legs separately from the projected sensor cone.
    robotCells = [];
    collecting = true;
    drawQuadruped(r, pal);
    collecting = false;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var n = 0; n < bodyEnd; n++) {
      var c = robotCells[n];
      x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y);
      x1 = Math.max(x1, c.x + 1); y1 = Math.max(y1, c.y + 1);
    }
    var dx = 0, dy = 0;
    if ((y1 * CELL) > limit) dy = Math.floor(limit / CELL) - y1;
    else if (y0 < 1) dy = 1 - y0;
    if (x0 < 1) dx = 1 - x0;
    else if (x1 > Math.floor(W / CELL) - 1) dx = Math.floor(W / CELL) - 1 - x1;
    if (dx || dy) {
      r.x += dx; r.y += dy;
      // Sliding along an edge: steer toward the target without accumulating
      // an unreachable position outside the visible area.
    }
    bounds = { minX: (x0 + dx) * CELL, minY: (y0 + dy) * CELL,
               maxX: (x1 + dx) * CELL, maxY: (y1 + dy) * CELL, limit: limit };

    for (var k = 0; k < robotCells.length; k++) {
      var p = robotCells[k];
      var px = p.x + dx, py = p.y + dy;
      if (k >= bodyEnd && ((py + 1) * CELL > limit)) continue;
      store(px, py, p.fill, p.ch, p.color, p.alpha);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.font = '400 ' + Math.max(4, CELL * 8.5 / 11) + 'px "Geist Mono", ui-monospace, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    cells.forEach(function (c, idx) {
      var d = dim[idx];
      if (d <= 0) return;
      ctx.globalAlpha = c.alpha * d;
      var color = c.color || pal.inkLight;
      if (c.fill) {
        ctx.fillStyle = c.fill;
        ctx.fillRect(c.x * CELL, c.y * CELL, CELL - 1, CELL - 1);
        var ck = c.fill;
        if (!contrastCache[ck]) {
          var lbg = luminance(pal.bg), lfg = luminance(pal.inkLight), lf = luminance(c.fill);
          var cb = (Math.max(lbg, lf) + 0.05) / (Math.min(lbg, lf) + 0.05);
          var cf = (Math.max(lfg, lf) + 0.05) / (Math.min(lfg, lf) + 0.05);
          contrastCache[ck] = cb >= cf ? pal.bg : pal.inkLight;
        }
        color = contrastCache[ck];
      }
      if (c.ch) {
        ctx.fillStyle = color;
        ctx.fillText(c.ch, c.x * CELL + (CELL - 1) / 2, c.y * CELL + (CELL - 1) / 2);
      }
    });
    ctx.globalAlpha = 1;
    label();
  }

  function frame(now) {
    raf = 0;
    if (!running || disposed) return;
    var dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
    last = now;
    update(dt);
    render();
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (disposed || document.hidden || reduce || running) return;
    running = true; last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function point(e, mouse) {
    var rect = canvas.getBoundingClientRect();
    pointer.x = clamp(e.clientX - rect.left, 0, W) / CELL;
    pointer.y = clamp(e.clientY - rect.top, 0, limit) / CELL;
    // Targets also stay within the area where the whole walker fits.
    pointer.x = clamp(pointer.x, Math.min(cols / 2, 15), Math.max(cols / 2, cols - 15));
    pointer.y = clamp(pointer.y, Math.min(limit / CELL / 2, 11), Math.max(limit / CELL / 2, limit / CELL - 11));
    pointer.active = true; pointer.mouse = mouse; pointer.at = t;
  }
  var host = canvas.closest('[data-robot-host]') || document;
  listen(host, 'pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    point(e, true);
  });
  listen(host, 'pointerleave', function () { pointer.active = false; });
  listen(host, 'pointerdown', function (e) {
    if (e.target.closest && e.target.closest('a, button, input, label, summary, nav, header, [data-robot-avoid]')) return;
    point(e, false);
    if (!reduce) {
      ripples.push({ x: pointer.x, y: pointer.y, r: 1.5, max: 8 });
      if (ripples.length > 12) ripples.shift();
    }
  });
  function scheduleLayout() {
    clearTimeout(rt);
    rt = setTimeout(function () { if (!disposed) { layout(); render(); } }, 80);
  }
  listen(window, 'resize', scheduleLayout);
  if (window.ResizeObserver) {
    observer = new ResizeObserver(scheduleLayout);
    avoidEls.forEach(function (el) { observer.observe(el); });
  }
  listen(document, 'ah:theme', function () { readPalette(); render(); });
  listen(document, 'visibilitychange', function () { if (document.hidden) stop(); else start(); });
  if (mq && mq.addEventListener) listen(mq, 'change', function (e) {
    reduce = e.matches;
    if (reduce) { stop(); render(); } else start();
  });

  readPalette();
  layout();
  if (countEl) countEl.textContent = '00';
  render();
  start();
  canvas.classList.add('is-on');

  window.AH_ROBOT = {
    step: function (n) { for (var i = 0; i < n; i++) update(1 / 60); render(); },
    stop: stop, start: start,
    state: function () { return { t: t, found: found, state: stateEl && stateEl.textContent, bounds: bounds }; }
  };
  return function () {
    disposed = true;
    stop();
    clearTimeout(rt);
    if (observer) observer.disconnect();
  };
}

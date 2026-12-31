/*
 * site.js
 * Theme, the small-screen menu, and the lists that come from assets/data.
 */
(function () {
  'use strict';
  var html = document.documentElement;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fire(name, detail) { var ev; try { ev = new CustomEvent(name, { detail: detail }); } catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent(name, false, false, detail); } document.dispatchEvent(ev); }

  // Text settings are a private dev option: open aimanhazim.com/?dev=1 once to show them on this browser, ?dev=0 to hide.
  try {
    var devParam = new URLSearchParams(location.search).get('dev');
    if (devParam === '1') localStorage.setItem('dev', '1');
    if (devParam === '0') localStorage.removeItem('dev');
    if (localStorage.getItem('dev') === '1') html.classList.add('dev');
  } catch (e) {}

  try { document.createElement('canvas').getContext('2d') || html.classList.add('no-canvas'); } catch (e) { html.classList.add('no-canvas'); }

  /* ------------------------------------------------------------ text settings */
  var sheet = document.createElement('dialog');
  sheet.id = 'text-settings';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'settings-title');
  sheet.innerHTML = `
    <h2 id="settings-title">Text settings</h2>
    <label for="text-size">Text size <output for="text-size"></output></label>
    <div class="size-row">
      <span aria-hidden="true">A</span>
      <div class="size-track">
        <input id="text-size" type="range" min="0" max="6" step="1" autofocus>
      </div>
      <span aria-hidden="true">A</span>
    </div>
    <h3 id="font-title">Font</h3>
    <div class="fonts" role="group" aria-labelledby="font-title">
      <button data-face="default"><b aria-hidden="true">Aa</b>Default</button>
      <button data-face="serif"><b aria-hidden="true">Aa</b>Serif</button>
      <button data-face="classic"><b aria-hidden="true">Aa</b>Classic</button>
      <button data-face="mono"><b aria-hidden="true">Aa</b>Monospaced</button>
    </div>
    <h3 id="theme-title">Theme</h3>
    <div class="themes" role="group" aria-labelledby="theme-title">
      <button data-choice="auto">Auto</button>
      <button data-choice="white" aria-label="Pure white">Aa</button>
      <button data-choice="paper" aria-label="Warm paper">Aa</button>
      <button data-choice="slate" aria-label="Slate navy">Aa</button>
      <button data-choice="dark" aria-label="Deep dark">Aa</button>
    </div>
    <div class="actions"><button class="reset">Reset</button><button class="done">Done</button></div>`;
  document.body.append(sheet);
  var steps = [85, 90, 95, 100, 110, 120, 130];
  var size = Math.round(parseFloat(html.style.getPropertyValue('--text-scale')) * 100) || 100;
  var range = sheet.querySelector('input');
  var reset = sheet.querySelector('.reset');
  var system = matchMedia('(prefers-color-scheme: light)');
  var triggers = document.querySelectorAll('.settings-btn');
  var source;

  function applySettings(save) {
    var pref = html.dataset.preference;
    var palette = pref === 'auto' ? (system.matches ? 'paper' : 'dark') : pref;
    var changed = html.dataset.palette !== palette;
    html.dataset.palette = palette;
    html.dataset.theme = palette === 'white' || palette === 'paper' ? 'light' : 'dark';
    html.style.setProperty('--text-scale', size / 100);
    var bg = getComputedStyle(html).getPropertyValue('--bg').trim();
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) { meta.content = bg; });
    if (changed) fire('ah:theme', html.dataset.theme);
    range.value = steps.indexOf(size);
    range.setAttribute('aria-valuetext', size + '%');
    sheet.querySelector('output').value = size + '%';
    range.style.setProperty('--progress', range.value / range.max * 100 + '%');
    sheet.querySelectorAll('[data-face], [data-choice]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.dataset.face === html.dataset.font || button.dataset.choice === pref);
    });
    reset.disabled = size === 100 && html.dataset.font === 'default' && pref === 'auto';
    if (!save) return;
    try {
      localStorage.setItem('ah-text-scale', size);
      localStorage.setItem('ah-font', html.dataset.font);
      if (pref === 'auto') localStorage.removeItem('ah-theme');
      else localStorage.setItem('ah-theme', pref);
    } catch (e) {}
  }
  system.addEventListener('change', function () {
    if (html.dataset.preference === 'auto') applySettings(false);
  });
  range.addEventListener('input', function () {
    size = steps[range.value];
    applySettings(true);
  });
  sheet.addEventListener('click', function (event) {
    var button = event.target.closest('button');
    if (!button) {
      var rect = sheet.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) sheet.close();
      return;
    }
    if (button.matches('.done')) return sheet.close();
    if (button === reset) {
      html.dataset.font = 'default';
      html.dataset.preference = 'auto';
      size = 100;
      range.focus();
    } else if (button.dataset.face) html.dataset.font = button.dataset.face;
    else html.dataset.preference = button.dataset.choice;
    applySettings(true);
  });
  function showSettings(button) {
    source = button;
    source.setAttribute('aria-expanded', 'true');
    sheet.showModal();
  }
  triggers.forEach(function (button) {
    button.addEventListener('click', function () { showSettings(button); });
  });
  sheet.addEventListener('close', function () {
    source.setAttribute('aria-expanded', 'false');
    source.focus({ preventScroll: true });
  });
  applySettings(false);
  if (new URLSearchParams(location.search).get('settings') === '1') {
    showSettings(document.querySelector(matchMedia('(max-width: 760px)').matches ? '.pill .settings-btn' : '.nav .settings-btn'));
  }

  /* ------------------------------------------------------------ bottom navigation: liquid glass lens */
  var dockStill = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var PRIVATE_URL = 'https://meow.apps.grok.bot/';
  var TAB_ICONS = {
    '/': '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11h13V9"/>',
    '/projects/': '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/>',
    '/writing.html': '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14.5 7.5 3 3"/>',
    '/gallery/': '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="9.5" r="1.6"/><path d="m21 16-5-5-9 9"/>',
    '/about/': '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>'
  };

  // Refraction through backdrop-filter: url() only renders in Chromium.
  function refracts() {
    try {
      if (!(window.CSS && CSS.supports && CSS.supports('backdrop-filter', 'url("#lg")'))) return false;
      var ua = navigator.userAgent;
      return /Chrome|Chromium|Edg\//.test(ua) && !/Firefox|FxiOS/.test(ua);
    } catch (e) { return false; }
  }

  // Displacement map for a capsule lens: flat middle, slight magnification, a bent rim.
  function lensMap(w, h) {
    var c = document.createElement('canvas');
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
    c.width = w; c.height = h;
    var ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
    var r = h / 2, bezel = Math.max(6, h * 0.42);
    function sdf(x, y) {
      var qx = Math.abs(x - w / 2) - (w / 2 - r), qy = Math.abs(y - h / 2) - (h / 2 - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var px = x + .5, py = y + .5, inside = -sdf(px, py);
      var dx = 0, dy = 0;
      if (inside > 0) {
        // magnify: look a little toward the centre
        dx = -(px - w / 2) / (w / 2) * 0.10;
        dy = -(py - h / 2) / (h / 2) * 0.16;
        if (inside < bezel) {
          var nx = sdf(px + 1, py) - sdf(px - 1, py), ny = sdf(px, py + 1) - sdf(px, py - 1);
          var len = Math.hypot(nx, ny) || 1, t = 1 - inside / bezel;
          t = t * t * (3 - 2 * t);
          // pull samples inward from outside the rim, which bends the edge like thick glass
          dx += nx / len * t * 0.95;
          dy += ny / len * t * 0.95;
        }
      }
      var i = (y * w + x) * 4;
      d[i] = Math.round(127.5 + Math.max(-1, Math.min(1, dx)) * 127.5);
      d[i + 1] = Math.round(127.5 + Math.max(-1, Math.min(1, dy)) * 127.5);
      d[i + 2] = 128; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  var filterSeq = 0;
  function makeFilter() {
    var id = 'dock-lens-' + (++filterSeq);
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'dock-filters');
    svg.innerHTML = '<filter id="' + id + '" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
      '<feImage preserveAspectRatio="none" result="map"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="map" scale="26" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>';
    document.body.appendChild(svg);
    return { id: id, image: svg.querySelector('feImage'), key: '' };
  }

  function Spring(value, k, damp) { this.x = value; this.v = 0; this.t = value; this.k = k; this.d = damp; }
  Spring.prototype.step = function (dt) {
    var a = -this.k * (this.x - this.t) - this.d * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  };
  Spring.prototype.settled = function () { return Math.abs(this.x - this.t) < .05 && Math.abs(this.v) < .05; };
  Spring.prototype.jump = function (v) { this.x = this.t = v; this.v = 0; };

  /* One selection lens per bar (desktop nav, phone tabs). */
  function Lens(group, items, current) {
    this.group = group;
    this.items = items;
    this.current = current;
    this.el = document.createElement('span');
    this.el.className = 'nav-lens';
    this.el.setAttribute('aria-hidden', 'true');
    group.prepend(this.el);
    this.x = new Spring(0, 210, 24);
    this.w = new Spring(40, 240, 26);
    this.lift = new Spring(0, 260, 22);
    this.raf = 0;
    this.last = 0;
    this.mode = 'rest'; // rest | hover | scrub | press
    this.target = current;
    this.filter = refracts() ? makeFilter() : null;
    if (this.filter) {
      this.el.classList.add('refracts');
      this.el.style.backdropFilter = 'url(#' + this.filter.id + ') saturate(170%) brightness(1.04)';
    }
    var self = this;
    this.tick = function (now) { self.frame(now); };
  }
  Lens.prototype.geom = function (item) {
    if (!item) return null;
    return { x: item.offsetLeft, w: item.offsetWidth };
  };
  Lens.prototype.visible = function () {
    return this.group.offsetWidth > 0 && getComputedStyle(this.group).display !== 'none';
  };
  Lens.prototype.place = function (item, instant) {
    var g = this.geom(item);
    this.el.hidden = !g;
    if (!g) return;
    this.x.t = g.x; this.w.t = g.w;
    if (instant || (dockStill && dockStill.matches) || !this.el.classList.contains('ready')) {
      this.x.jump(g.x); this.w.jump(g.w);
      this.draw();
      this.el.classList.add('ready');
      return;
    }
    this.run();
  };
  Lens.prototype.run = function () {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  };
  Lens.prototype.frame = function (now) {
    var dt = Math.min(.032, Math.max(.001, (now - this.last) / 1000));
    this.last = now;
    // fixed substeps keep the spring stable on slow frames
    var steps = 2, h = dt / steps;
    for (var i = 0; i < steps; i++) { this.x.step(h); this.w.step(h); this.lift.step(h); }
    this.draw();
    if (this.x.settled() && this.w.settled() && this.lift.settled()) {
      this.x.jump(this.x.t); this.w.jump(this.w.t); this.lift.jump(this.lift.t);
      this.draw();
      this.raf = 0;
      this.el.classList.remove('moving');
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  };
  Lens.prototype.draw = function () {
    var speed = Math.min(1, Math.abs(this.x.v) / 1400);
    var stretch = this.mode === 'scrub' ? .06 : 0;
    var sx = 1 + speed * .22 + stretch + this.lift.x * .10;
    var sy = 1 - speed * .12 - stretch * .5 + this.lift.x * .05;
    if (this.base) {
      // phone: the lens keeps one layout width and is scaled to the item, so moving it never lays out or repaints the glass
      this.el.style.transform = 'translateX(' + this.x.x.toFixed(2) + 'px) scale(' + (this.w.x / this.base * sx).toFixed(4) + ',' + sy.toFixed(3) + ')';
    } else {
      this.el.style.width = this.w.x.toFixed(2) + 'px';
      this.el.style.transform = 'translateX(' + this.x.x.toFixed(2) + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
    }
    if (speed > .02) this.el.classList.add('moving');
    if (this.filter) {
      var key = Math.round(this.w.x) + 'x' + this.el.offsetHeight;
      if (key !== this.filter.key && this.w.x > 4) {
        this.filter.key = key;
        this.filter.image.setAttribute('href', lensMap(this.w.x, this.el.offsetHeight || 42));
      }
    }
  };
  Lens.prototype.follow = function (clientX, over) {
    var r = this.group.getBoundingClientRect();
    var first = this.geom(this.items[0]), last = this.geom(this.items[this.items.length - 1]);
    if (!first || !last) return;
    var w = over ? over.offsetWidth : this.w.t;
    var x = clientX - r.left - w / 2;
    x = Math.max(first.x, Math.min(last.x + last.w - w, x));
    this.mode = 'scrub';
    this.target = over || this.target;
    this.x.t = x; this.w.t = w;
    // a stiff spring keeps the glass just behind the finger without stepping from tab to tab
    this.x.k = 900; this.x.d = 60;
    if (dockStill && dockStill.matches) { this.x.jump(x); this.w.jump(w); this.draw(); return; }
    this.run();
  };
  Lens.prototype.liftTo = function (v) {
    this.lift.t = v;
    if (dockStill && dockStill.matches) this.lift.jump(v);
    this.el.classList.toggle('lifted', v > 0);
    this.run();
  };
  Lens.prototype.light = function (item) {
    this.items.forEach(function (a) { a.classList.toggle('is-lit', a === item); });
  };
  Lens.prototype.settle = function () {
    this.x.k = 210; this.x.d = 24;
    this.mode = 'rest';
    this.target = this.current;
    this.light(null);
    this.liftTo(0);
    this.place(this.current);
  };
  Lens.prototype.reset = function () {
    if (!this.visible()) return;
    this.el.classList.remove('ready');
    if (this.mode === 'rest') this.place(this.current, true);
    else this.place(this.target, true);
  };

  function buildPhoneTabs(pill, nav) {
    var avatar = pill.querySelector('.pill-avatar');
    var tabs = document.createElement('div');
    tabs.className = 'pill-tabs';
    nav.querySelectorAll('a:not(.nav-avatar)').forEach(function (a) {
      var link = a.cloneNode(false);
      link.setAttribute('draggable', 'false');
      var href = a.getAttribute('href');
      link.className = 'tab';
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        (TAB_ICONS[href] || TAB_ICONS['/']) + '</svg><span>' + esc(a.textContent.trim()) + '</span>';
      tabs.appendChild(link);
    });
    avatar.after(tabs);
    pill.classList.add('has-tabs');
    var dots = pill.querySelector('.dots');
    if (dots) dots.hidden = true;
    return tabs;
  }

  function setupNavigation(bar) {
    var nav = bar.querySelector('.nav');
    var pill = bar.querySelector('.pill');
    var trigger = bar.querySelector('.nav-trigger');
    var tabs = pill ? buildPhoneTabs(pill, nav) : null;
    var phone = matchMedia('(max-width: 760px)');
    var lenses = [];

    function makeLens(group) {
      if (!group) return null;
      var items = Array.prototype.slice.call(group.querySelectorAll('a:not(.nav-avatar):not(.pill-avatar)'));
      items.forEach(function (a) { a.setAttribute('draggable', 'false'); });
      var current = group.querySelector('a[aria-current="page"]');
      var lens = new Lens(group, items, current);
      if (group === tabs) { lens.base = 64; lens.el.style.width = '64px'; lens.el.classList.add('lens-scaled'); }
      lenses.push(lens);
      bindLens(lens);
      return lens;
    }

    function itemAt(lens, clientX) {
      var best = null, dist = Infinity;
      lens.items.forEach(function (a) {
        var r = a.getBoundingClientRect();
        var d = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
        if (d < dist) { dist = d; best = a; }
      });
      return best;
    }

    function bindLens(lens) {
      var group = lens.group;
      var pid = null, startX = 0, startY = 0, scrubbing = false, moved = false, downItem = null;
      var fine = false;

      group.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        var a = e.target.closest('a');
        if (!a || a.classList.contains('nav-avatar') || a.classList.contains('pill-avatar')) return;
        pid = e.pointerId; startX = e.clientX; startY = e.clientY;
        scrubbing = false; moved = false; downItem = a;
        fine = e.pointerType === 'mouse';
        lens.mode = 'press';
        lens.liftTo(1);
      });
      group.addEventListener('pointermove', function (e) {
        if (pid === null || e.pointerId !== pid) {
          // desktop hover preview
          if (pid === null && e.pointerType === 'mouse' && lens.mode !== 'scrub') {
            var h = e.target.closest && e.target.closest('a');
            if (h && !h.classList.contains('nav-avatar') && h !== lens.target) {
              lens.mode = 'hover'; lens.target = h; lens.place(h);
            }
          }
          return;
        }
        var dx = e.clientX - startX, dy = e.clientY - startY;
        if (!scrubbing && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
          scrubbing = true; moved = true;
          lens.mode = 'scrub';
          group.classList.add('scrubbing');
          try { group.setPointerCapture(pid); } catch (err) {}
        }
        if (!scrubbing) return;
        e.preventDefault();
        var over = itemAt(lens, e.clientX);
        if (lens.base) lens.follow(e.clientX, over);
        else if (over && over !== lens.target) { lens.target = over; lens.place(over); }
        lens.light(over);
      });
      function end(e, cancel) {
        if (pid === null || e.pointerId !== pid) return;
        pid = null;
        group.classList.remove('scrubbing');
        if (scrubbing) {
          var over = cancel ? null : itemAt(lens, e.clientX);
          lens.suppressClick = true;
          setTimeout(function () { lens.suppressClick = false; }, 350);
          if (over && over !== lens.current && !cancel) {
            lens.current = over;
            lens.settle();
            go(over);
          } else lens.settle();
        } else {
          lens.liftTo(0);
          if (lens.mode === 'press') lens.mode = fine ? 'hover' : 'rest';
          if (!fine && lens.mode !== 'hover') lens.settle();
        }
        scrubbing = false;
      }
      group.addEventListener('pointerup', function (e) { end(e, false); });
      group.addEventListener('pointercancel', function (e) { end(e, true); });
      group.addEventListener('click', function (e) {
        if (lens.suppressClick) { e.preventDefault(); e.stopPropagation(); return; }
        var a = e.target.closest('a');
        if (a && !a.classList.contains('nav-avatar') && !a.classList.contains('pill-avatar') && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.origin === location.origin) {
          lens.mode = 'rest'; lens.target = a; lens.liftTo(0); lens.place(a);
        }
      }, true);
      group.addEventListener('pointerleave', function (e) {
        if (pid !== null || e.pointerType !== 'mouse') return;
        if (lens.mode === 'hover') lens.settle();
      });
      group.addEventListener('focusin', function (e) {
        var a = e.target.closest('a');
        if (a && a.matches(':focus-visible') && !a.classList.contains('nav-avatar') && !a.classList.contains('pill-avatar')) {
          lens.mode = 'hover'; lens.target = a; lens.place(a);
        }
      });
      group.addEventListener('focusout', function () {
        setTimeout(function () {
          if (!group.contains(document.activeElement) && lens.mode === 'hover') lens.settle();
        }, 0);
      });
      lens.settle();
    }

    function go(a) {
      if (a.target === '_blank') { window.open(a.href, '_blank', 'noopener'); return; }
      location.href = a.href;
    }

    makeLens(nav);
    makeLens(tabs);

    var observer = new ResizeObserver(function () { lenses.forEach(function (l) { l.reset(); }); });
    observer.observe(bar);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { lenses.forEach(function (l) { l.reset(); }); });
    phone.addEventListener && phone.addEventListener('change', function () { setTimeout(function () { lenses.forEach(function (l) { l.reset(); }); }, 50); });

    /* ---- minimize on scroll down, like the iOS 26 tab bar ---- */
    var groups = bar.querySelectorAll('.nav, .pill');
    var preview = new URLSearchParams(location.search).get('collapsed');
    var previous = window.scrollY, downBy = 0, upBy = 0;
    function dock(compact) {
      if (bar.classList.contains('is-docked') === compact) return;
      bar.classList.toggle('is-docked', compact);
      groups.forEach(function (group) { group.inert = compact; });
      if (trigger) trigger.setAttribute('aria-expanded', String(!compact));
      setTimeout(function () { lenses.forEach(function (l) { l.reset(); }); }, compact ? 0 : 480);
      lenses.forEach(function (l) { l.reset(); });
    }
    function expand() {
      dock(false);
      var group = phone.matches ? groups[1] : groups[0];
      var a = group && group.querySelector('a');
      if (a) a.focus({ preventScroll: true });
    }
    if (trigger) {
      trigger.hidden = false;
      trigger.addEventListener('click', expand);
      trigger.addEventListener('focus', function () { if (trigger.matches(':focus-visible')) expand(); });
    }
    dock(preview === '1');
    if (!(preview === '0' || preview === '1' || document.body.classList.contains('home'))) {
      window.addEventListener('scroll', function () {
        var y = Math.max(0, Math.min(window.scrollY, html.scrollHeight - innerHeight));
        var dy = y - previous;
        if (!dy) return;
        previous = y;
        if (sheet.open || html.classList.contains('menu-open')) return;
        if (y < 40) { dock(false); downBy = upBy = 0; return; }
        if (dy > 0) { downBy += dy; upBy = 0; }
        else { upBy -= dy; downBy = 0; }
        if (downBy > 24 && y > 120 && !bar.querySelector(':focus-visible')) dock(true);
        else if (upBy > 12) dock(false);
      }, { passive: true });
    }

    setupSecret(bar);

    /* iOS Safari: the bottom toolbar overlaps fixed elements; lift the dock above it */
    var vv = window.visualViewport;
    if (vv) {
      var syncVV = function () {
        if (!phone.matches) { html.style.removeProperty('--vv-bottom'); return; }
        var covered = Math.max(0, html.clientHeight - vv.height - vv.offsetTop);
        // ignore pinch zoom
        if (vv.scale && Math.abs(vv.scale - 1) > .01) covered = 0;
        html.style.setProperty('--vv-bottom', Math.round(covered) + 'px');
      };
      vv.addEventListener('resize', syncVV);
      vv.addEventListener('scroll', syncVV);
      syncVV();
    }
  }

  /* ---- secret: hold the avatar for 2 s, then slide it to the right end of the bar ---- */
  function setupSecret(bar) {
    var avatars = bar.querySelectorAll('.nav-avatar, .pill-avatar');
    avatars.forEach(function (av) {
      av.setAttribute('draggable', 'false');
      var img = av.querySelector('img');
      if (img) img.setAttribute('draggable', 'false');
      var pid = null, timer = 0, armed = false, sx = 0, sy = 0, maxDx = 0, dx = 0, suppress = false;

      function clear() {
        clearTimeout(timer); timer = 0;
        av.classList.remove('secret-armed', 'secret-sliding', 'secret-ready');
        av.style.transform = '';
        bar.classList.remove('secret-active');
      }
      function arm() {
        timer = 0;
        armed = true;
        var b = bar.getBoundingClientRect(), a = av.getBoundingClientRect();
        maxDx = Math.max(0, b.right - 6 - a.right);
        av.classList.add('secret-armed');
        bar.classList.add('secret-active');
        if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
      }
      av.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pid = e.pointerId; armed = false; dx = 0; sx = e.clientX; sy = e.clientY;
        try { av.setPointerCapture(pid); } catch (err) {}
        timer = setTimeout(arm, 2000);
      });
      av.addEventListener('pointermove', function (e) {
        if (pid === null || e.pointerId !== pid) return;
        var mx = e.clientX - sx, my = e.clientY - sy;
        if (!armed) {
          if (Math.hypot(mx, my) > 10) { clearTimeout(timer); timer = 0; }
          return;
        }
        e.preventDefault();
        dx = Math.max(0, Math.min(maxDx, mx));
        av.classList.add('secret-sliding');
        av.style.transform = 'translateX(' + dx.toFixed(1) + 'px) scale(1.08)';
        av.classList.toggle('secret-ready', maxDx > 0 && dx >= maxDx - 6);
      });
      function release(e, cancel) {
        if (pid === null || e.pointerId !== pid) return;
        pid = null;
        var wasArmed = armed;
        armed = false;
        var done = wasArmed && !cancel && maxDx > 0 && dx >= maxDx - 6;
        if (wasArmed) {
          suppress = true;
          setTimeout(function () { suppress = false; }, 400);
        }
        if (done) {
          av.classList.add('secret-open');
          location.href = PRIVATE_URL;
          return;
        }
        if (wasArmed && !(dockStill && dockStill.matches)) {
          av.classList.remove('secret-sliding');
          av.classList.add('secret-snap');
          av.style.transform = '';
          setTimeout(function () { av.classList.remove('secret-snap', 'secret-armed', 'secret-ready'); bar.classList.remove('secret-active'); }, 420);
          clearTimeout(timer);
        } else clear();
      }
      av.addEventListener('pointerup', function (e) { release(e, false); });
      av.addEventListener('pointercancel', function (e) { release(e, true); });
      av.addEventListener('click', function (e) {
        if (suppress) { e.preventDefault(); e.stopPropagation(); }
      }, true);
      av.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      av.addEventListener('dragstart', function (e) { e.preventDefault(); });
    });
  }

  var bar = document.querySelector('header.top');
  if (bar) setupNavigation(bar);

  /* ------------------------------------------------------------ menu */
  var menu = document.getElementById('menu'), opener = null;
  function openMenu(btn) {
    if (!menu) return;
    opener = btn || document.activeElement;
    html.classList.add('menu-open');
    menu.removeAttribute('inert'); menu.setAttribute('aria-hidden', 'false');
    var o = document.querySelectorAll('[data-menu-open]');
    for (var i = 0; i < o.length; i++) o[i].setAttribute('aria-expanded', 'true');
    var first = menu.querySelector('a, button');
    if (first) setTimeout(function () { first.focus(); }, 30);
  }
  function closeMenu() {
    if (!menu || !html.classList.contains('menu-open')) return;
    html.classList.remove('menu-open');
    menu.setAttribute('inert', ''); menu.setAttribute('aria-hidden', 'true');
    var o = document.querySelectorAll('[data-menu-open]');
    for (var i = 0; i < o.length; i++) o[i].setAttribute('aria-expanded', 'false');
    if (opener && opener.focus) opener.focus();
  }
  if (menu) { menu.setAttribute('inert', ''); menu.setAttribute('aria-hidden', 'true'); }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var o = e.target.closest('[data-menu-open]');
    if (o) { openMenu(o); return; }
    if (e.target.closest('[data-menu-close]')) closeMenu();
  });
  document.addEventListener('keydown', function (e) {
    if (sheet.open || !html.classList.contains('menu-open')) return;
    if (e.key === 'Escape') { closeMenu(); return; }
    if (e.key !== 'Tab') return;
    var f = menu.querySelectorAll('a, button');
    if (!f.length) return;
    var a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });
  window.addEventListener('resize', function () { if (window.innerWidth > 760) closeMenu(); });

  /* ------------------------------------------------------------ helpers */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(d) {
    var p = String(d || '').split('-');
    if (p.length < 2) return esc(d);
    var y = p[0], m = parseInt(p[1], 10), day = p[2] ? parseInt(p[2], 10) : null;
    return (day ? day + ' ' : '') + MONTHS[m - 1] + ' ' + y;
  }
  // a body: a paragraph, or a list of paragraphs and pictures. a picture is
  // { img: "/assets/img/...", alt: "...", w: 1600, h: 1067, caption: "..." }
  function paras(body) {
    var b = body;
    if (b == null) return '';
    if (!Array.isArray(b)) b = [b];
    return b.map(function (p) {
      if (p && typeof p === 'object' && p.img) {
        return '<figure><img src="' + esc(p.img) + '" alt="' + esc(p.alt || '') + '"' + (p.w ? ' width="' + p.w + '" height="' + p.h + '"' : '') + ' loading="lazy" decoding="async">' +
          (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>';
      }
      return '<p>' + esc(p) + '</p>';
    }).join('');
  }
  function isExternal(href) { return /^https?:/.test(href); }

  /* ------------------------------------------------------------ lists */
  function renderEntries(el, list, emptyKey, emptyEn) {
    if (!list || !list.length) { el.innerHTML = '<li class="empty">' + esc(emptyEn) + '</li>'; return; }
    var page = el.getAttribute('data-page') || '', used = {};
    el.innerHTML = list.map(function (it) {
      // the date is the anchor; a second entry on the same day gets -2, -3, ...
      var id = String(it.date), seen = used[id] = (used[id] || 0) + 1;
      if (seen > 1) id += '-' + seen;
      id = esc(id);
      return '<li id="' + id + '"><time datetime="' + esc(it.date) + '">' + fmtDate(it.date) + '</time><div><h2><a href="' + page + '#' + id + '">' + esc(it.title) + '</a></h2><div class="body">' + paras(it.body) + '</div></div></li>';
    }).join('');
  }

  function renderProjects(el, list) {
    el.innerHTML = (list || []).map(function (p, i) {
      var links = (p.links || []).map(function (l) {
        var ext = isExternal(l.href);
        return '<a href="' + esc(l.href) + '"' + (ext ? ' rel="noopener"' : '') + '>' + esc(l.label) + '<span class="arr" aria-hidden="true">' + (ext ? ' \u2197' : ' \u2192') + '</span></a>';
      }).join('');
      var n = (i + 1 < 10 ? '0' : '') + (i + 1);
      return '<li class="work"><span class="work-n" aria-hidden="true">' + n + '</span><div><h2>' + esc(p.title) + (p.tag ? ' <span class="yr">' + esc(p.tag) + '</span>' : '') + (p.year ? ' <span class="yr">' + esc(p.year) + '</span>' : '') + '</h2><p>' + esc(p.line) + '</p>' + (links ? '<p class="links">' + links + '</p>' : '') + '</div></li>';
    }).join('');
  }

  function renderGallery(el, list) {
    var empty = document.querySelector('[data-gallery-empty]');
    if (!list || !list.length) { el.innerHTML = ''; el.hidden = true; if (empty) empty.hidden = false; return; }
    el.hidden = false; if (empty) empty.hidden = true;
    el.innerHTML = list.map(function (it, index) {
      var size = it.w ? ' width="' + it.w + '" height="' + it.h + '"' : '', media;
      if (it.type === 'video') {
        var srcs = '';
        if (it.webm) srcs += '<source src="' + esc(it.webm) + '" type="video/webm">';
        srcs += '<source src="' + esc(it.src) + '" type="video/' + (/\.webm$/i.test(it.src) ? 'webm' : 'mp4') + '">';
        media = '<video' + size + (it.poster ? ' poster="' + esc(it.poster) + '"' : '') + ' muted playsinline controls preload="none"' + (it.loop ? ' loop' : '') + (it.alt ? ' aria-label="' + esc(it.alt) + '"' : '') + '>' + srcs + '</video>';
      } else if (it.type === 'text') {
        // words on their own: a short note, a line, a few paragraphs
        media = '<div class="note">' + paras(it.text) + '</div>';
      } else {
        var load = index === 0 ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
        var responsive = it.srcset ? ' srcset="' + esc(it.srcset) + '" sizes="' + esc(it.sizes || '100vw') + '"' : '';
        media = '<img src="' + esc(it.src) + '"' + responsive + ' alt="' + esc(it.alt || '') + '"' + size + load + ' decoding="async">';
      }
      return '<figure class="shot' + (it.type === 'video' ? ' is-video' : (it.type === 'text' ? ' is-text' : '')) + '">' + media +
        (it.caption || it.date ? '<figcaption><span>' + esc(it.caption || '') + '</span><span>' + (it.type === 'video' ? 'video' + (it.date ? ' · ' : '') : '') + (it.date ? fmtDate(it.date) : '') + '</span></figcaption>' : '') + '</figure>';
    }).join('');
  }

  function renderAll() {
    var els = document.querySelectorAll('[data-list]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute('data-list');
      if (k === 'projects') renderProjects(el, window.AH_PROJECTS);
      else if (k === 'writing') renderEntries(el, window.AH_WRITING, 'writing.empty', 'Nothing here yet.');
      else if (k === 'gallery') renderGallery(el, window.AH_GALLERY);
    }
    if (location.hash && !renderAll.done) {
      renderAll.done = true;
      var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView();
    }
  }

  function colorsNow() {
    var cs = getComputedStyle(html);
    return { bg: cs.getPropertyValue('--bg').trim(), fg: cs.getPropertyValue('--fg').trim(), accent: cs.getPropertyValue('--accent').trim() };
  }

  /* ------------------------------------------------------------ portrait */
  // the about photo, drawn as cells until you hover or tap it
  function drawPortrait() {
    var box = document.querySelector('.portrait');
    if (!box) return;
    var img = box.querySelector('img'), cv = box.querySelector('canvas');
    if (!img || !cv) return;
    function go() {
      // a theme switch can land before the photo has loaded, or after it failed
      if (!img.naturalWidth) return;
      var size = Math.round(box.getBoundingClientRect().width) || 168;
      var dpr = Math.min(2, window.devicePixelRatio || 1), cell = 6, n = Math.floor(size / cell);
      var off = document.createElement('canvas'); off.width = n; off.height = n;
      var og = off.getContext('2d');
      var iw = img.naturalWidth, ih = img.naturalHeight, side = Math.min(iw, ih);
      var d;
      try { og.drawImage(img, (iw - side) / 2, (ih - side) * 0.3, side, side, 0, 0, n, n); d = og.getImageData(0, 0, n, n).data; } catch (e) { return; }
      cv.width = size * dpr; cv.height = size * dpr;
      var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var c = colorsNow(), light = html.getAttribute('data-theme') === 'light';
      g.fillStyle = c.bg; g.fillRect(0, 0, size, size);
      g.fillStyle = c.fg;
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        var i = (y * n + x) * 4, l = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
        // transparent cutout: background cells get no dot, edge cells fade with the alpha
        var a = d[i + 3] / 255;
        if (a < 0.08) continue;
        l = Math.pow(l, 1.15);
        // with the background gone, dark mode draws the subject as light dots too (as light mode does)
        var v = 1 - l;
        var s = v * (cell - 1) * a;
        if (s < 0.8) continue;
        g.globalAlpha = (0.35 + v * 0.6) * a;
        g.fillRect(x * cell + (cell - s) / 2, y * cell + (cell - s) / 2, s, s);
      }
      g.globalAlpha = 1;
    }
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go);
    function flip() { box.setAttribute('aria-pressed', String(box.classList.toggle('is-revealed'))); }
    box.addEventListener('click', flip);
    box.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    document.addEventListener('ah:theme', go);
  }

  /* ------------------------------------------------------------ boot */
  renderAll();
  drawPortrait();
  /* ------------------------------------------------------------ article bits */
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var vids = document.querySelectorAll('video[data-autoplay]');
  for (var v = 0; v < vids.length; v++) {
    (function (vid) {
      var fig = vid.closest('figure'), btn = fig && fig.querySelector('[data-vid-toggle]');
      var paused = still;
      function lbl() { if (btn) btn.textContent = vid.paused ? 'Play' : 'Pause'; }
      if (btn) {
        btn.hidden = false;
        btn.addEventListener('click', function () { paused = !vid.paused; if (paused) vid.pause(); else vid.play().catch(function () {}); });
        vid.addEventListener('play', lbl); vid.addEventListener('pause', lbl); lbl();
      }
      if (!('IntersectionObserver' in window)) return;
      new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { if (!paused) vid.play().catch(function () {}); } else vid.pause();
      }, { threshold: 0.25 }).observe(vid);
    })(vids[v]);
  }
  var toc = document.querySelector('[data-toc]');
  if (toc && 'IntersectionObserver' in window) {
    var tl = toc.querySelectorAll('a[href^="#"]'), map = {};
    for (var l = 0; l < tl.length; l++) map[tl[l].getAttribute('href').slice(1)] = tl[l];
    var io = new IntersectionObserver(function (entries) {
      for (var e = 0; e < entries.length; e++) {
        if (!entries[e].isIntersecting) continue;
        var id = entries[e].target.id;
        for (var k in map) map[k].classList.toggle('is-here', k === id);
      }
    }, { rootMargin: '-20% 0px -70% 0px' });
    for (var id in map) { var sec = document.getElementById(id); if (sec) io.observe(sec); }
  }
})();

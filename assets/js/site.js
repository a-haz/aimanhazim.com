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

  /* ------------------------------------------------------------ bottom navigation */
  function setupLens(nav) {
    var current = nav.querySelector('a[aria-current="page"]');
    var lens = document.createElement('span');
    lens.className = 'nav-lens';
    lens.setAttribute('aria-hidden', 'true');
    nav.prepend(lens);

    function place(link) {
      lens.hidden = !link;
      if (!link) return;
      lens.style.width = link.offsetWidth + 'px';
      lens.style.transform = 'translateX(' + link.offsetLeft + 'px)';
    }
    function reset() {
      lens.classList.remove('ready');
      place(nav.querySelector('a:focus-visible, a:hover') || current);
      // Commit geometry before enabling motion, including after font swaps.
      if (lens.offsetWidth) lens.classList.add('ready');
    }
    var observer = new ResizeObserver(reset);
    nav.querySelectorAll('a').forEach(function (link) {
      observer.observe(link);
      ['pointerenter', 'focus', 'click'].forEach(function (event) {
        link.addEventListener(event, function () { place(link); });
      });
    });
    nav.addEventListener('pointerleave', function () { place(current); });
    nav.addEventListener('focusout', function () { place(current); });
    reset();
  }

  function setupNavigation(bar) {
    setupLens(bar.querySelector('.nav'));
    var trigger = bar.querySelector('.nav-trigger');
    var groups = bar.querySelectorAll('.nav, .pill');
    var preview = new URLSearchParams(location.search).get('collapsed');
    var previous = window.scrollY;

    function dock(compact) {
      if (bar.classList.contains('is-docked') === compact) return;
      bar.classList.toggle('is-docked', compact);
      groups.forEach(function (group) { group.inert = compact; });
      trigger.setAttribute('aria-expanded', String(!compact));
    }
    function expand() {
      dock(false);
      var group = matchMedia('(max-width: 760px)').matches ? groups[1] : groups[0];
      group.querySelector('a').focus({ preventScroll: true });
    }
    trigger.hidden = false;
    dock(preview === '1');
    trigger.addEventListener('click', expand);
    trigger.addEventListener('focus', function () {
      if (trigger.matches(':focus-visible')) expand();
    });

    if (preview === '0' || preview === '1' || document.body.classList.contains('home')) return;
    window.addEventListener('scroll', function () {
      var y = Math.max(0, Math.min(window.scrollY, html.scrollHeight - innerHeight));
      var down = y > previous;
      if (y === previous) return;
      previous = y;
      if (sheet.open || html.classList.contains('menu-open')) return;
      if (!down || y < 40) dock(false);
      else if (y > 120 && !bar.querySelector(':focus-visible')) dock(true);
    }, { passive: true });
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

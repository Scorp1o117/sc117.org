/* SC117 — /support interactions.
   Everything is already rendered and ordered by CSS before this file runs (the inline
   script in <head> decides language and platform order before the first paint).
   This file only adds the manual controls and the Ko-fi panel's ready state.

   The motion helpers are the Plinth app's (crates/plinth-desktop/ui/js/motion.js): durations,
   easings and distances are read from the tokens in support.css at call time, and nothing here
   writes a timing of its own. Nothing on the payment path animates in on load. */
(function () {
  'use strict';

  var root = document.documentElement;
  var STORE = 'sc117.support';
  /* Verified: this link opens Afdian's checkout for SC117's custom-amount plan with the
     amount pre-filled (see SUPPORT-PAGE.md). Keep the user_id in sync with the profile. */
  var ORDER_URL = 'https://ifdian.net/order/create?user_id=20d18af0f2c511f1be5a525400c8052f&custom_price=';
  var MIN = 1;
  var MAX = 30000;

  var TEXT = {
    en: {
      title: 'Support SC117 — More VRAM · More Models',
      frame: 'Ko-fi donation panel',
      first: { cn: 'Afdian', intl: 'Ko-fi' },
      announced: { cn: 'Afdian is now shown first.', intl: 'Ko-fi is now shown first.' },
      range: 'Enter an amount between ¥1 and ¥30,000.'
    },
    zh: {
      title: '支持 SC117 — 更多显存 · 更多模型',
      frame: 'Ko-fi 支付面板',
      first: { cn: '爱发电', intl: 'Ko-fi' },
      announced: { cn: '已优先显示爱发电', intl: '已优先显示 Ko-fi' },
      range: '请输入 1 到 30000 之间的金额'
    }
  };

  var frame = document.getElementById('kofi-frame');
  var langLinks = Array.prototype.slice.call(document.querySelectorAll('[data-set-lang]'));
  var regionNames = Array.prototype.slice.call(document.querySelectorAll('[data-region-name]'));
  var swapBtn = document.getElementById('swap');
  var swapIcon = swapBtn.querySelector('.swap-icon');
  var grid = document.getElementById('deck-grid');
  var afdian = document.getElementById('card-afdian');
  var kofi = document.getElementById('card-kofi');
  var live = document.getElementById('live');
  var amounts = document.getElementById('amounts');
  var radios = Array.prototype.slice.call(amounts.querySelectorAll('input[name="amount"]'));
  var customInput = document.getElementById('custom-amount');
  var customField = document.querySelector('.custom-field');
  var note = document.getElementById('custom-note');
  var go = document.getElementById('afdian-go');
  var amts = Array.prototype.slice.call(document.querySelectorAll('[data-amt]'));
  var embed = document.getElementById('kofi-embed');
  var fallback = document.getElementById('kofi-fallback');

  var turns = 0;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function lang() { return root.getAttribute('data-lang') === 'zh' ? 'zh' : 'en'; }
  function region() { return root.getAttribute('data-region') === 'cn' ? 'cn' : 'intl'; }

  /* ---------- motion tokens ---------- */

  function tok(name) { return window.getComputedStyle(root).getPropertyValue(name).trim(); }
  function ms(name) { return parseFloat(tok(name)) || 0; }
  function px(name) { return parseFloat(tok(name)) || 0; }
  function curve(name) { return tok(name); }

  /* A value the app replaced: it lands instead of blinking into place. */
  function swapIn(el, from) {
    if (!el || reduceMotion || !el.animate) return;
    var y = from === 'above' ? -px('--motion-shift-xs') : px('--motion-shift-xs');
    el.animate([
      { opacity: 0, transform: 'translateY(' + y + 'px)' },
      { opacity: 1, transform: 'none' }
    ], { duration: ms('--motion-short'), easing: curve('--motion-ease-enter') });
  }

  function save() {
    try { window.localStorage.setItem(STORE, JSON.stringify({ lang: lang(), region: region() })); } catch (e) {}
  }

  function cleanUrl() {
    try { window.history.replaceState(null, '', window.location.pathname); } catch (e) {}
  }

  /* ---------- language ---------- */

  function applyRegionText() {
    var r = region();
    regionNames.forEach(function (el) {
      el.textContent = TEXT[el.getAttribute('data-region-name')].first[r];
    });
  }

  function applyLang(next, persist) {
    root.setAttribute('data-lang', next);
    root.setAttribute('lang', next === 'zh' ? 'zh-CN' : 'en');
    document.title = TEXT[next].title;
    frame.setAttribute('title', TEXT[next].frame);
    langLinks.forEach(function (a) {
      if (a.getAttribute('data-set-lang') === next) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    applyRegionText();
    setAmount();
    if (persist) save();
  }

  langLinks.forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      applyLang(a.getAttribute('data-set-lang'), true);
      cleanUrl();
    });
  });

  /* ---------- swap the order of the two cards ---------- */

  /* keep the DOM order equal to the visual order, so Tab follows what the eye sees */
  function orderDom() {
    var first = region() === 'cn' ? afdian : kofi;
    var second = first === afdian ? kofi : afdian;
    if (grid.firstElementChild !== first) grid.insertBefore(first, second);
  }

  /* FLIP: each card travels from where it was to where it is now. The app's path bows instead
     of running straight — x leads, then y catches up — and this page keeps its sideways bulge,
     so a swap inside one row still leaves the row and comes back. */
  function flip(el, from, dir) {
    var to = el.getBoundingClientRect();
    var dx = from.left - to.left;
    var dy = from.top - to.top;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1 || !el.animate) return;
    var nx = -dy / len;
    var ny = dx / len;
    var bulge = 34 * dir;
    el.animate([
      { transform: 'translate3d(' + dx.toFixed(2) + 'px, ' + dy.toFixed(2) + 'px, 0)' },
      { transform: 'translate3d(' + (dx * 0.34 + nx * bulge).toFixed(2) + 'px, ' + (dy * 0.72 + ny * bulge).toFixed(2) + 'px, 0)', offset: 0.55 },
      { transform: 'none' }
    ], { duration: ms('--motion-base'), easing: curve('--motion-ease-move') });
  }

  swapBtn.addEventListener('click', function () {
    var first = region() === 'cn' ? afdian : kofi;
    var second = first === afdian ? kofi : afdian;
    var r1 = first.getBoundingClientRect();
    var r2 = second.getBoundingClientRect();
    var next = region() === 'cn' ? 'intl' : 'cn';

    root.setAttribute('data-region', next);
    orderDom();
    applyRegionText();
    save();
    cleanUrl();

    turns += 1;
    swapIcon.style.transform = 'rotate(' + (turns * 180) + 'deg)';
    if (!reduceMotion) {
      first.style.zIndex = '2';
      flip(first, r1, 1);
      flip(second, r2, -1);
      window.setTimeout(function () { first.style.zIndex = ''; }, ms('--motion-base') + 60);
      /* the name in the hint and the badge on the card that is now first land, not blink */
      window.requestAnimationFrame(function () {
        regionNames.forEach(function (el) { swapIn(el, 'above'); });
        swapIn((next === 'cn' ? afdian : kofi).querySelector('.badge'), 'above');
      });
    }
    live.textContent = TEXT[lang()].announced[next];
  });

  /* ---------- amount ---------- */

  function checked() { return amounts.querySelector('input[name="amount"]:checked') || radios[0]; }

  function amountValue() {
    var c = checked();
    return c.value === 'custom' ? Number(customInput.value) : Number(c.value);
  }

  function formatAmount(n) {
    return '¥' + (Math.abs(n - Math.round(n)) < 0.005 ? String(Math.round(n)) : n.toFixed(2));
  }

  function setAmount(land) {
    var c = checked();
    amounts.style.setProperty('--i', String(radios.indexOf(c)));
    radios.forEach(function (r) { r.parentNode.classList.toggle('is-on', r === c); });
    amounts.classList.toggle('is-custom', c.value === 'custom');

    var v = amountValue();
    var valid = isFinite(v) && v >= MIN && v <= MAX;
    customField.classList.toggle('is-bad', !valid);
    if (valid) {
      go.href = ORDER_URL + v.toFixed(2);
      go.removeAttribute('aria-disabled');
      note.textContent = '';
      amts.forEach(function (el) {
        el.textContent = formatAmount(v);
        if (land) swapIn(el);
      });
    } else {
      go.setAttribute('aria-disabled', 'true');
      note.textContent = TEXT[lang()].range;
      amts.forEach(function (el) { el.textContent = '¥'; });
    }
  }

  radios.forEach(function (r) {
    r.addEventListener('change', function () { setAmount(true); });
  });
  customInput.addEventListener('input', function () { setAmount(false); });

  go.addEventListener('click', function (e) {
    if (go.getAttribute('aria-disabled') !== 'true') return;
    e.preventDefault();
    customInput.focus();
  });

  /* ---------- Ko-fi panel ---------- */

  /* The panel posts a postrobot handshake to its parent once it is up. A blocked or
     challenged frame never posts, so the timeout below is the failure signal. */
  var ready = false;

  function markReady() {
    if (ready) return;
    ready = true;
    embed.setAttribute('data-state', 'ready');
    fallback.hidden = true;
  }

  window.addEventListener('message', function (e) {
    if (e.origin === 'https://ko-fi.com') markReady();
  });

  window.setTimeout(function () {
    if (ready) return;
    embed.setAttribute('data-state', 'slow');
    fallback.hidden = false;
  }, 9000);

  /* the keyboard focus can go into the panel; mark it so the frame shows a ring */
  var usingKeyboard = false;

  function syncEmbedFocus() {
    frame.classList.toggle('is-focused', usingKeyboard && document.activeElement === frame);
  }

  function syncEmbedFocusSoon() { window.setTimeout(syncEmbedFocus, 0); }

  function isFocusKey(e) { return e.key === 'Tab' || e.key.indexOf('Arrow') === 0; }

  /* Tab from the link above the panel lands inside it. The parent document gets no focus
     event for that (an iframe matches neither :focus nor :focus-within), so look one step
     ahead in the tab order and mark the frame before the focus moves. */
  function tabStops() {
    return Array.prototype.filter.call(document.querySelectorAll('a[href], button, input, iframe, [tabindex]'), function (el) {
      if (el.disabled || el.tabIndex < 0) return false;
      if (el.type === 'radio' && !el.checked) return false;
      return el.getClientRects().length > 0;
    });
  }

  function tabLandsInFrame(e) {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return false;
    var stops = tabStops();
    var i = stops.indexOf(document.activeElement);
    if (i < 0) return false;
    return stops[e.shiftKey ? i - 1 : i + 1] === frame;
  }

  window.addEventListener('keydown', function (e) {
    if (!isFocusKey(e)) return;
    usingKeyboard = true;
    if (tabLandsInFrame(e)) frame.classList.add('is-focused');
    else syncEmbedFocusSoon();
  }, true);

  window.addEventListener('pointerdown', function () { usingKeyboard = false; syncEmbedFocusSoon(); }, true);
  document.addEventListener('focusin', syncEmbedFocus);
  document.addEventListener('focusout', syncEmbedFocusSoon);

  /* ---------- sky parallax ---------- */

  /* The sky layer is fixed to the viewport. As the page scrolls it drifts up a little slower
     than the content, following the scroll position with an eased step, so it starts and stops
     softly; while it moves it leans a few pixels sideways and settles back, so the path is a
     slight curve. Transform only, so nothing reflows. Nothing moves with reduced motion. */
  var skyLayer = document.getElementById('sky-layer');

  if (skyLayer && !reduceMotion) {
    var SHIFT = 56;
    var pos = 0;
    var target = 0;
    var raf = 0;

    var readScroll = function () {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      target = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    };

    var paint = function () {
      var lean = Math.max(-6, Math.min(6, (target - pos) * 150));
      skyLayer.style.transform = 'translate3d(' + lean.toFixed(2) + 'px,' + (-pos * SHIFT).toFixed(2) + 'px,0) scale(1.03)';
    };

    var step = function () {
      pos += (target - pos) * 0.09;
      if (Math.abs(target - pos) < 0.0006) { pos = target; raf = 0; }
      paint();
      if (raf) raf = requestAnimationFrame(step);
    };

    var kick = function () {
      readScroll();
      if (!raf) raf = requestAnimationFrame(step);
    };

    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick, { passive: true });
    readScroll();
    paint();
  }

  /* ---------- init ---------- */

  orderDom();
  applyLang(lang(), false);
})();

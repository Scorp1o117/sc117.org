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
      range: 'Enter an amount between ¥1 and ¥30,000.',
      qr: 'QR code for the address above',
      copied: 'Address copied',
      anonymous: 'Anonymous',
      listFailed: 'The list could not be loaded right now.',
      claimOk: 'Checked on chain. Your name is now public. Refresh the page to see it; the list is cached for up to 30 seconds.',
      claimFailed: 'Could not check this right now. Nothing was saved — please try again later.',
      claimErrors: {
        bad_request: 'Something in the form could not be read. Please try again.',
        bad_name: 'Please fill in the name you want shown.',
        bad_network: 'Pick the network you sent on.',
        bad_tx_hash: 'That does not look like a transaction hash for this network.',
        tx_not_found: 'The network does not know this transaction. Check the hash and the network.',
        tx_pending: 'This transaction is not confirmed yet. Try again in a minute.',
        tx_failed: 'This transaction failed on chain, so nothing was sent.',
        not_ours: 'This transaction did not pay this page’s address.',
        unsupported_token: 'That coin is not one this page accepts on this network.',
        already_claimed: 'This transaction has already been claimed.',
        rate_limited: 'Too many attempts from here. Please try again later.',
        too_large: 'That is longer than this page accepts.'
      }
    },
    zh: {
      title: '支持 SC117 — 更多显存 · 更多模型',
      frame: 'Ko-fi 支付面板',
      first: { cn: '爱发电', intl: 'Ko-fi' },
      announced: { cn: '已优先显示爱发电', intl: '已优先显示 Ko-fi' },
      range: '请输入 1 到 30000 之间的金额',
      qr: '上方地址的二维码',
      copied: '地址已复制',
      anonymous: '匿名',
      listFailed: '名单暂时读取不出来',
      claimOk: '链上核对通过，名字已自动公开，名单最多缓存 30 秒，请稍后刷新查看',
      claimFailed: '现在没法核对，没有保存任何东西，请稍后再试',
      claimErrors: {
        bad_request: '表单里的内容读不出来，请再试一次',
        bad_name: '请填写要显示的名字',
        bad_network: '请选择你转账用的网络',
        bad_tx_hash: '这个交易哈希看起来不对',
        tx_not_found: '链上找不到这笔交易，请核对哈希和网络',
        tx_pending: '这笔交易还没确认，过一会儿再试',
        tx_failed: '这笔交易在链上失败了，没有转账成功',
        not_ours: '这笔交易没有付到这个页面的地址',
        unsupported_token: '这个网络上的这种币这里不收',
        already_claimed: '这笔交易已经认领过了',
        rate_limited: '尝试太多次了，请稍后再试',
        too_large: '填的内容太长了'
      }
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
  var cryptoCard = document.getElementById('card-crypto');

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
    applyCryptoText();
    renderSupporters();
    renderClaimResult();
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

  /* ---------- crypto card ---------- */

  /* The three addresses are written once, in support-crypto.js. The text on the card, what the
     copy button puts on the clipboard and what the QR code encodes are all taken from there, so
     they cannot drift apart. The QR is drawn here from the local encoder (support-qr.js): no
     request leaves the page. */
  var ADDRESSES = window.SC117_CRYPTO || null;
  var tabStrip = cryptoCard ? cryptoCard.querySelector('.tabs') : null;
  var tabs = tabStrip ? Array.prototype.slice.call(tabStrip.querySelectorAll('[role="tab"]')) : [];
  var panels = cryptoCard ? Array.prototype.slice.call(cryptoCard.querySelectorAll('[role="tabpanel"]')) : [];
  var qrBoxes = cryptoCard ? Array.prototype.slice.call(cryptoCard.querySelectorAll('[data-qr]')) : [];
  var copiedBtn = null;
  var copiedTimer = 0;

  function chainOf(el) { return el.getAttribute('data-chain'); }

  function applyCryptoText() {
    qrBoxes.forEach(function (box) { box.setAttribute('aria-label', TEXT[lang()].qr); });
  }

  function renderQr(box, text) {
    var qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount(), quiet = 4, side = count + quiet * 2, d = '';
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) d += 'M' + (c + quiet) + ' ' + (r + quiet) + 'h1v1h-1z';
      }
    }
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + side + ' ' + side);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    box.appendChild(svg);
  }

  function selectTab(next, focus) {
    var chain = chainOf(next);
    tabs.forEach(function (tab) {
      var on = tab === next;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (panel) { panel.classList.toggle('is-on', chainOf(panel) === chain); });
    tabStrip.style.setProperty('--i', String(tabs.indexOf(next)));
    if (focus) next.focus();
  }

  function onTabsKeydown(e) {
    var i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    var next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    e.preventDefault();
    selectTab(next, true);
  }

  /* the clipboard API where it exists, the old selection copy where it does not */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(field);
      field.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(field);
      if (ok) resolve(); else reject(new Error('copy'));
    });
  }

  function setCopied(btn, on) {
    btn.classList.toggle('is-copied', on);
    btn.querySelector('[data-state="idle"]').setAttribute('aria-hidden', on ? 'true' : 'false');
    btn.querySelector('[data-state="done"]').setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  function markCopied(btn) {
    if (copiedBtn && copiedBtn !== btn) setCopied(copiedBtn, false);
    copiedBtn = btn;
    setCopied(btn, true);
    live.textContent = TEXT[lang()].copied;
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(function () {
      setCopied(btn, false);
      if (copiedBtn === btn) copiedBtn = null;
    }, 2000);
  }

  function wireCopy(btn, panel, text) {
    btn.addEventListener('click', function () {
      copyText(text).then(function () {
        markCopied(btn);
      }, function () {
        /* no clipboard access: leave the address selected, so it can still be copied by hand */
        var range = document.createRange();
        range.selectNodeContents(panel.querySelector('[data-addr]'));
        var selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      });
    });
  }

  function setupCrypto() {
    if (!cryptoCard || !ADDRESSES || !window.qrcode) return;
    panels.forEach(function (panel) {
      var text = ADDRESSES[chainOf(panel)];
      panel.querySelector('[data-addr]').textContent = text;
      renderQr(panel.querySelector('[data-qr]'), text);
      wireCopy(panel.querySelector('[data-copy]'), panel, text);
    });
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { selectTab(tab, false); });
    });
    tabStrip.addEventListener('keydown', onTabsKeydown);
    /* everything the card shows is in place, so it can come into view */
    cryptoCard.classList.add('is-ready');
  }

  /* ---------- supporters list ----------
     Reads /support/api/supporters, which only ever returns public entries, and
     paints every field with textContent: nothing a supporter typed can become markup. */

  var SUPPORTERS_URL = '/support/api/supporters';
  var SUPPORTERS_PAGE = 12;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var supportersList = document.getElementById('supporters-list');
  var supportersEmpty = document.getElementById('supporters-empty');
  var supportersMore = document.getElementById('supporters-more');
  var supportersStatus = document.getElementById('supporters-status');
  var supporters = { entries: [], total: 0, state: 'loading' };

  /* the amount in its own currency, never converted: ¥20, $5, 10 USDC, 0.002 ETH, 0.0001 BTC.
     Any other currency is written out (5 EUR), so nothing depends on a symbol the page's font
     subset may not carry. */
  function formatAmount(amount, currency) {
    var value = String(amount == null ? '' : amount).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    if (currency === 'CNY') return '¥' + value;
    if (currency === 'USD') return '$' + value;
    return value + ' ' + currency;
  }

  /* digits and latin month names only, so the date needs no glyph the page's font subset lacks */
  function formatDate(at) {
    var date = new Date(at);
    if (isNaN(date.getTime())) return '';
    var y = date.getFullYear();
    var m = date.getMonth();
    var d = date.getDate();
    if (lang() === 'zh') return y + '-' + (m < 9 ? '0' : '') + (m + 1) + '-' + (d < 10 ? '0' : '') + d;
    return d + ' ' + MONTHS[m] + ' ' + y;
  }

  function renderSupporters() {
    if (!supportersList) return;
    supportersList.textContent = '';
    supporters.entries.forEach(function (entry) {
      var item = document.createElement('li');
      item.className = 'supporter';

      var row = document.createElement('div');
      row.className = 'supporter-row';
      var name = document.createElement('span');
      name.className = 'supporter-name';
      name.textContent = entry.name || TEXT[lang()].anonymous;
      var amount = document.createElement('span');
      amount.className = 'supporter-amount';
      amount.textContent = formatAmount(entry.amount, entry.currency);
      row.appendChild(name);
      row.appendChild(amount);
      item.appendChild(row);

      if (entry.message) {
        var message = document.createElement('p');
        message.className = 'supporter-message';
        message.textContent = entry.message;
        item.appendChild(message);
      }

      var meta = document.createElement('p');
      meta.className = 'supporter-meta';
      var at = new Date(entry.at);
      var time = document.createElement('time');
      if (!isNaN(at.getTime())) time.setAttribute('datetime', at.toISOString());
      time.textContent = formatDate(entry.at);
      meta.appendChild(document.createTextNode(entry.channel + ' · '));
      meta.appendChild(time);
      item.appendChild(meta);

      supportersList.appendChild(item);
    });

    supportersEmpty.hidden = !(supporters.state === 'ready' && supporters.entries.length === 0);
    supportersMore.hidden = supporters.entries.length >= supporters.total;
    supportersStatus.textContent = supporters.state === 'failed' ? TEXT[lang()].listFailed : '';
  }

  function loadSupporters(append) {
    if (!supportersList || !window.fetch) return;
    var offset = append ? supporters.entries.length : 0;
    window.fetch(SUPPORTERS_URL + '?limit=' + SUPPORTERS_PAGE + '&offset=' + offset)
      .then(function (response) { return response.json(); })
      .then(function (body) {
        if (!body || !body.ok || !body.entries) throw new Error('list');
        supporters.entries = append ? supporters.entries.concat(body.entries) : body.entries;
        supporters.total = body.total || supporters.entries.length;
        supporters.state = 'ready';
        renderSupporters();
      })
      .catch(function () {
        supporters.state = 'failed';
        renderSupporters();
      });
  }

  if (supportersMore) {
    supportersMore.addEventListener('click', function () { loadSupporters(true); });
  }

  /* ---------- crypto claim form ----------
     The form asks the Worker to check the transaction on chain; the answer is one of the
     sentences in TEXT, chosen by the code the Worker returns. */

  var claimToggle = document.getElementById('claim-toggle');
  var claimForm = document.getElementById('claim-form');
  var claimResult = document.getElementById('claim-result');
  var claimSubmit = document.getElementById('claim-submit');
  var claimState = null;

  function renderClaimResult() {
    if (!claimResult) return;
    if (!claimState) {
      claimResult.textContent = '';
      claimResult.removeAttribute('data-state');
      return;
    }
    var text = claimState.ok
      ? TEXT[lang()].claimOk
      : (TEXT[lang()].claimErrors[claimState.code] || TEXT[lang()].claimFailed);
    claimResult.textContent = text;
    claimResult.setAttribute('data-state', claimState.ok ? 'ok' : 'bad');
  }

  if (claimToggle && claimForm) {
    claimToggle.addEventListener('click', function () {
      var open = claimForm.hidden;
      claimForm.hidden = !open;
      claimToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) document.getElementById('claim-network').focus();
    });
  }

  if (claimForm) {
    claimForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (claimSubmit.getAttribute('aria-disabled') === 'true') return;
      claimSubmit.setAttribute('aria-disabled', 'true');
      window.fetch('/support/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          network: document.getElementById('claim-network').value,
          txHash: document.getElementById('claim-hash').value.trim(),
          name: document.getElementById('claim-name').value,
          message: document.getElementById('claim-message').value
        })
      })
        .then(function (response) {
          return response.json().then(function (body) { return { ok: response.ok && body.ok === true, body: body }; });
        })
        .then(function (result) {
          claimState = result.ok
            ? { ok: true }
            : { ok: false, code: result.body && result.body.error ? result.body.error.code : 'unknown' };
          renderClaimResult();
          if (result.ok) claimForm.reset();
        })
        .catch(function () {
          claimState = { ok: false, code: 'network' };
          renderClaimResult();
        })
        .then(function () { claimSubmit.removeAttribute('aria-disabled'); });
    });
  }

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
  setupCrypto();
  applyLang(lang(), false);
  loadSupporters(false);
})();

// The payment panel: which way is open, the amount, the Ko-fi frame, the crypto addresses.
import { $, still } from '../../home/js/lib.js';
import { flash, put } from './card.js';
import { allowed, chipsFor, orderUrl, yuan } from './format.js';
import { cleanUrl, onLang, remember, root, say, t, tabs, tell } from './page.js';

const panel = $('pay'), amounts = $('amounts'), own = $('own'), note = $('own-note'), go = $('afdian-go');
const REGION = { afdian: 'cn', kofi: 'intl' };
// not known from outside these two, so the card just shows a few
const CHIPS = { kofi: 6, crypto: 8 };
let amount = 5;

// ---------- amount ----------
const chosen = () => amounts.querySelector('input[type=radio]:checked').value;
function setAmount() {
  const custom = chosen() === 'custom', value = Number(custom ? own.value : chosen()), ok = allowed(value);
  amounts.classList.toggle('custom', custom);
  own.tabIndex = custom ? 0 : -1;
  own.style.width = `${Math.max(1, own.value.length) * 0.51 + 0.14}em`; // as wide as its digits, so they stay centred
  own.setAttribute('aria-invalid', !ok);
  note.textContent = ok ? '' : t('range');
  if (ok) {
    amount = value;
    go.href = orderUrl(value);
    go.removeAttribute('aria-disabled');
    if (root.dataset.way === 'afdian') put(chipsFor(value));
  } else go.setAttribute('aria-disabled', 'true');
  for (const el of document.querySelectorAll('[data-amt]')) el.textContent = ok ? yuan(value) : '¥';
}
const news = (wait) => (go.getAttribute('aria-disabled') === 'true' ? tell('range', { wait }) : tell('amount', { value: amount, wait }));
amounts.addEventListener('change', (event) => {
  if (event.target === own) return;
  setAmount();
  news();
  if (event.target.value === 'custom' && !usingKeys) own.select();
});
own.addEventListener('input', () => {
  setAmount();
  news(500); // not at every digit
});
// the whole tile chooses it, not only its caption
own.closest('.own').addEventListener('click', (event) => {
  if (event.target.closest('label, input')) return; // these do it themselves
  own.closest('.own').querySelector('input[type=radio]').click();
});
own.addEventListener('focus', () => {
  const radio = own.closest('.own').querySelector('input[type=radio]');
  if (!radio.checked) radio.click();
});
own.addEventListener('keydown', (event) => event.key === 'Enter' && go.click());
go.addEventListener('click', (event) => {
  if (go.getAttribute('aria-disabled') !== 'true') return tell('pay');
  event.preventDefault();
  own.focus();
});
for (const event of ['pointerenter', 'focus']) go.addEventListener(event, () => {
  flash();
  tell('point', { el: go, say: 'point' });
});
for (const event of ['pointerleave', 'blur']) go.addEventListener(event, () => tell('unpoint'));

// ---------- Ko-fi ----------
// The panel posts a message to its parent once it is up. A blocked or challenged frame never does,
// so nothing after nine seconds counts as a failure.
const frame = $('kofi'), embed = $('embed'), failed = $('kofi-failed');
let up = false;
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://ko-fi.com') return;
  up = true;
  embed.dataset.state = 'ready';
  failed.hidden = true;
});
function openKofi() {
  if (frame.src) return;
  embed.dataset.state = 'loading';
  frame.src = frame.dataset.src;
  setTimeout(() => {
    if (up) return;
    embed.dataset.state = 'slow';
    failed.hidden = false;
    tell('kofiFailed');
  }, 9000);
}

// The keyboard can go into the frame, but the page gets no event for it. So look one stop ahead,
// and show the ring before the focus moves.
let usingKeys = false;
const ring = () => frame.classList.toggle('on', usingKeys && document.activeElement === frame);
const stops = () => [...document.querySelectorAll('a[href], button, input, select, textarea, iframe, [tabindex]')]
  .filter((el) => !el.disabled && el.tabIndex >= 0 && !(el.type === 'radio' && !el.checked) && el.getClientRects().length);
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab' && !event.key.startsWith('Arrow')) return;
  usingKeys = true;
  const all = stops(), next = all[all.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1)];
  if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey && next === frame) frame.classList.add('on');
  else setTimeout(ring);
}, true);
window.addEventListener('pointerdown', () => {
  usingKeys = false;
  setTimeout(ring);
}, true);
document.addEventListener('focusin', ring);
document.addEventListener('focusout', () => setTimeout(ring));

// ---------- crypto ----------
const chains = $('chains');
const markChain = tabs(chains, 'chain', setChain);
function setChain(name) {
  markChain(name);
  $('w-crypto').dataset.chain = name;
}
setChain('evm');

let drawn = false;
function openCrypto() {
  if (drawn) return;
  drawn = true;
  for (const chain of document.querySelectorAll('.chain')) {
    const text = window.SC117_CRYPTO[chain.dataset.chain], code = chain.querySelector('[data-addr]');
    // in groups of four, so it can be compared by eye; copying by hand still gives the plain address
    code.replaceChildren(...text.match(/.{1,4}/g).map((part) => Object.assign(document.createElement('span'), { textContent: part })));
    const button = chain.querySelector('[data-copy]');
    let timer;
    button.addEventListener('click', async () => {
      try {
        await copy(text);
      } catch {
        // no clipboard: leave it selected, ready to be copied by hand
        getSelection().selectAllChildren(code);
        return tell('copyFailed');
      }
      done(button, true);
      say('');
      say(t('copied'));
      tell('copied');
      clearTimeout(timer);
      timer = setTimeout(() => done(button, false), 2000);
    });
  }
  const script = Object.assign(document.createElement('script'), { src: new URL('../support-qr.js', import.meta.url).href });
  script.onload = () => document.querySelectorAll('.chain').forEach((chain) => qr(chain.querySelector('[data-qr]'), window.SC117_CRYPTO[chain.dataset.chain]));
  script.onerror = () => {
    drawn = false;
    document.querySelectorAll('[data-qr]').forEach((box) => (box.textContent = t('qr_failed')));
  };
  document.head.append(script);
}
function done(button, on) {
  button.classList.toggle('ok', on);
  button.querySelector('.idle').ariaHidden = on;
  button.querySelector('.done').ariaHidden = !on;
}
async function copy(text) {
  if (navigator.clipboard?.writeText) {
    try {
      return await navigator.clipboard.writeText(text);
    } catch {}
  }
  const field = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  field.style.cssText = 'position:fixed;top:-1000px';
  const focus = document.activeElement;
  document.body.append(field);
  field.select();
  const ok = document.execCommand('copy');
  field.remove();
  focus?.focus();
  if (!ok) throw new Error('copy');
}
function qr(box, text) {
  const code = window.qrcode(0, 'M');
  code.addData(text);
  code.make();
  const n = code.getModuleCount(), quiet = 4;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (code.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', `0 0 ${n + quiet * 2} ${n + quiet * 2}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  path.setAttribute('d', d);
  svg.append(path);
  box.replaceChildren(svg);
}

// ---------- the three ways ----------
const markWay = tabs($('ways'), 'way', (way) => {
  if (way === root.dataset.way) return;
  const before = panel.offsetHeight;
  setWay(way);
  tell('way', { way, el: panel });
  // the slab grows or shrinks to its new content
  if (!still) {
    panel.animate([{ height: `${before}px`, overflow: 'clip' }, { height: `${panel.offsetHeight}px`, overflow: 'clip' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1)' });
    $(`w-${way}`).animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  if (REGION[way]) {
    root.dataset.region = REGION[way];
    remember();
    cleanUrl();
  }
});
function setWay(way) {
  root.dataset.way = way;
  markWay(way);
  if (way === 'kofi') openKofi();
  if (way === 'crypto') openCrypto();
  put(way === 'afdian' ? chipsFor(amount) : CHIPS[way]);
  $('cap').textContent = t(`cap_${way}`);
}

export function start() {
  setAmount(); // the browser may have kept the last one over a reload
  setWay(root.dataset.way);
  onLang(() => {
    setAmount();
    $('cap').textContent = t(`cap_${root.dataset.way}`);
  });
}

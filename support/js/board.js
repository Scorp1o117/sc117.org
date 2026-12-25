// The supporters: a board with one chip each, and the same entries as a plain list.
//
// /support/api/supporters only returns public entries. Names and messages are whatever people
// typed, so they are only ever written with textContent.
import { $, still } from '../../home/js/lib.js';
import { day, paid } from './format.js';
import { lang, onLang, t, tell } from './page.js';

const URL_ = '/support/api/supporters', PAGE = 24;
const field = $('field'), chips = $('chips'), wires = $('wires'), read = $('read'), list = $('list'), count = $('count'), retry = $('retry');
const [dim, live, ports] = wires.children;
const more = [...document.querySelectorAll('[data-more]')];
const [nameEl, amountEl, wordsEl, metaEl] = read.children;
let entries = [], total = 0, offset = 0, state = 'loading', chosen = 0, seen = false, fresh = 0, cols = 1, lanes = [];

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const nameOf = (e) => e.name || t('anonymous');
const metaOf = (e) => `${e.channel}${lang() === 'zh' ? '，' : ', '}${day(e.at, lang())}`;
const buttons = () => [...chips.querySelectorAll('button')];

// ---------- the readout ----------
function show() {
  const e = entries[chosen];
  read.dataset.state = state === 'ready' && !e ? 'empty' : state;
  retry.hidden = !(state === 'failed' && !e);
  nameEl.textContent = e ? nameOf(e) : t(state === 'failed' ? 'failed' : state === 'loading' ? 'loading' : 'empty');
  amountEl.textContent = e ? paid(e.amount, e.currency) : '';
  amountEl.style.setProperty('--n', Math.max(4, amountEl.textContent.length)); // long ones are set smaller
  wordsEl.textContent = e?.message ?? '';
  wordsEl.scrollTop = 0;
  // a long message scrolls in place, so the keyboard has to be able to reach it
  wordsEl.scrollHeight > wordsEl.clientHeight + 1 ? (wordsEl.tabIndex = 0) : wordsEl.removeAttribute('tabindex');
  metaEl.textContent = e ? metaOf(e) : '';
}

function choose(i, move) {
  if (!entries[i]) return;
  const changed = i !== chosen;
  chosen = i;
  buttons().forEach((b, j) => {
    b.classList.toggle('on', j === i);
    b.tabIndex = j === i ? 0 : -1;
    if (j === i && move) b.focus();
  });
  [...list.children].forEach((row, j) => row.classList.toggle('on', j === i));
  tell('thanks', { wait: move ? 0 : 450 }); // passing over is not a visit
  if (!changed) return;
  show();
  wire(true);
  if (!still) read.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 260, delay: 120, fill: 'backwards' });
}

// ---------- the traces ----------
// Every chip has its own lane under its row. The lanes end in a bus at the left, which leads to the
// readout.
const BUS = -22;
function measure() {
  const all = buttons();
  field.style.setProperty('--h', `${chips.offsetHeight}px`);
  lanes = [];
  let d = '', holes = '';
  if (all.length) {
    const gap = parseFloat(getComputedStyle(chips).rowGap), step = Math.min(4.5, (gap - 12) / Math.max(1, cols - 1));
    all.forEach((b, i) => {
      const col = i % cols, x = b.offsetLeft + b.offsetWidth / 2, y = b.offsetTop + b.offsetHeight, lane = y + 8 + col * step, cut = lane - y - 2;
      const path = [[x, y], [x, lane - Math.min(cut, 6)], [x - Math.min(cut, 6), lane], [BUS, lane]];
      lanes.push(path);
      d += `M${path.join('L')}`;
      holes += `M${BUS - 2.5} ${lane}a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0`;
    });
    d += `M${BUS} ${lanes[0][3][1]}V${lanes.at(-1)[3][1]}`;
  }
  dim.setAttribute('d', d);
  ports.setAttribute('d', holes);
}
// lights the way from the chosen chip to the readout, wherever that is stuck right now
function wire(run) {
  const lane = lanes[chosen];
  if (!lane) return live.setAttribute('d', '');
  const f = field.getBoundingClientRect(), r = read.getBoundingClientRect(), beside = r.right <= f.left + 1;
  const path = [...lane];
  if (beside) {
    const y = Math.max(0, Math.min(r.top - f.top + 40, r.bottom - f.top - 20));
    path.push([BUS, y], [r.right - f.left, y]);
  } else path.push([BUS, r.bottom - f.top]);
  live.setAttribute('d', `M${path.join('L')}`);
  if (!run || still) return;
  const length = live.getTotalLength();
  live.animate([{ strokeDasharray: `0 ${length}` }, { strokeDasharray: `${length} 0` }], { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)' });
}
let pending = false;
addEventListener('scroll', () => {
  if (pending || !seen || !lanes.length) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const f = field.getBoundingClientRect();
    if (f.bottom > -200 && f.top < innerHeight + 200) wire();
  });
}, { passive: true });

// ---------- drawing the entries ----------
function columns() {
  return getComputedStyle(chips).gridTemplateColumns.split(' ').length;
}
// empty places fill the last row, and stand in for the whole board until the list is there
function places() {
  chips.querySelectorAll('i').forEach((i) => i.remove());
  cols = columns();
  const want = entries.length ? (cols - (entries.length % cols)) % cols : cols * (cols > 3 ? 3 : 4);
  for (let i = 0; i < want; i++) chips.append(el('i'));
}
function render() {
  const focus = document.activeElement?.closest?.('#chips button');
  const keep = focus ? buttons().indexOf(focus) : -1;
  chips.replaceChildren(...entries.map((e, i) => {
    const chip = el('button', i === chosen ? 'on' : '');
    chip.type = 'button';
    chip.tabIndex = i === chosen ? 0 : -1;
    chip.append(el('span', '', nameOf(e)));
    chip.setAttribute('aria-label', [nameOf(e), paid(e.amount, e.currency), e.message, metaOf(e)].filter(Boolean).join(lang() === 'zh' ? '，' : ', '));
    return chip;
  }));
  list.replaceChildren(...entries.map((e, i) => {
    const row = el('li', i === chosen ? 'on' : ''), when = el('time', '', day(e.at, lang()));
    if (when.textContent) when.dateTime = new Date(e.at).toISOString();
    row.append(el('b', '', nameOf(e)), el('span', 'sum', paid(e.amount, e.currency)), el('span', 'via', e.channel), when);
    if (e.message) row.append(el('p', '', e.message));
    return row;
  }));
  places();
  if (keep >= 0) buttons()[keep]?.focus();
  more.forEach((b) => (b.hidden = !entries.length || offset >= total));
  count.textContent = state === 'failed' && entries.length ? t('failed') : entries.length ? t('count', { n: entries.length, total: Math.max(total, entries.length) }) : state === 'loading' ? '' : t(state === 'failed' ? 'failed' : 'empty');
  show();
  measure();
  wire();
}

// new chips fall onto the board, one after another
function land() {
  if (!seen) return;
  if (!still) buttons().slice(fresh).forEach((chip, i) => {
    chip.animate([
      { transform: 'translate(14px,-46px) scale(1.5)', opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: 'none', opacity: 1, offset: 0.55, easing: 'cubic-bezier(.1,.6,.4,1)' },
      { transform: 'translate(2px,-7px) scale(1.04)', opacity: 1, offset: 0.74, easing: 'cubic-bezier(.6,0,.9,.4)' },
      { transform: 'none', opacity: 1 },
    ], { duration: 560, delay: Math.min(i, 40) * 42, fill: 'backwards' });
  });
  fresh = entries.length;
}

async function load() {
  more.forEach((b) => (b.disabled = true));
  try {
    const response = await fetch(`${URL_}?limit=${PAGE}&offset=${offset}`), body = await response.json();
    if (!body?.ok || !Array.isArray(body.entries)) throw new Error('list');
    // someone new may have arrived since the last page and pushed one entry over to this one
    const key = (e) => JSON.stringify([e.at, e.name, e.amount, e.currency, e.message]), have = new Set(offset ? entries.map(key) : []);
    entries = [...(offset ? entries : []), ...body.entries.filter((e) => !have.has(key(e)))];
    offset += body.entries.length;
    total = body.entries.length ? body.total || offset : offset;
    state = 'ready';
  } catch {
    state = 'failed';
  }
  more.forEach((b) => (b.disabled = false));
  render();
  land();
}

export function start() {
  render();
  load();
  onLang(render);
  retry.addEventListener('click', () => {
    state = 'loading';
    render();
    load();
  });
  more.forEach((b) => b.addEventListener('click', async () => {
    const first = entries.length, onBoard = b.closest('#field');
    await load();
    // the button may be gone now, so the keyboard goes on with the first new one
    if (b.hidden && entries[first] && onBoard) choose(first, true);
  }));

  const index = (event) => buttons().indexOf(event.target.closest('button'));
  chips.addEventListener('pointerover', (event) => event.pointerType === 'mouse' && index(event) >= 0 && choose(index(event)));
  chips.addEventListener('click', (event) => index(event) >= 0 && choose(index(event), true));
  chips.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[event.key];
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : step ? chosen + step : -1;
    if (step || event.key === 'Home' || event.key === 'End') event.preventDefault();
    if (to >= 0 && to < entries.length) choose(to, true);
  });
  list.addEventListener('pointerover', (event) => {
    const row = event.target.closest('li');
    if (event.pointerType === 'mouse' && row) choose([...list.children].indexOf(row));
  });

  let width = 0;
  new ResizeObserver(() => {
    if (field.clientWidth !== width) {
      width = field.clientWidth;
      places();
    }
    measure();
    wire();
  }).observe(chips);
  new IntersectionObserver(([entry], watcher) => {
    if (!entry.isIntersecting) return;
    seen = true;
    watcher.disconnect();
    land();
    wire(true);
  }, { threshold: 0.12 }).observe(field);
}

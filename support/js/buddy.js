// 117-chan (117酱), the small figure at the bottom edge of the window. It walks after the pointer and answers what
// the visitor does. A file of its own, loaded after everything else: the page only sends it events
// (tell() in page.js) and works the same without it.
//
// The first half is plain functions of (state, time) and has tests in test/buddy.test.mjs. The second
// half, start(), is the only part that touches the page.

// ---------- the drawings ----------
// 117-sprite.png: 8 by 5 cells of 72x88 pixels, feet on row 85
export const CELL = [72, 88], FEET = 86, COLS = 8;
export const FRAMES = [
  'idle', 'half', 'blink', 'lookL', 'lookR', 'lookUp', 'bow', 'think',
  'walk1', 'walk2', 'walk3', 'walk4', 'wave1', 'wave2', 'wave3', 'wave4',
  'jump1', 'jump2', 'jump3', 'jump4', 'chip1', 'chip2', 'chip3', 'chip4',
  'heart', 'wink', 'pointL', 'thumb', 'write', 'startle', 'pout', 'poutAway',
  'sleep1', 'sleep2', 'sleep3', 'sleep4', 'drag1', 'drag2', 'drag3', 'drag4',
];
// what the figure needs in any pose, in drawn pixels: half its width, and its height
export const HALF = 31, TALL = 81;
const WAIST = 62; // everything above this row moves when it breathes

// How many device pixels one drawn pixel takes. Always a whole number, so every pixel stays square.
export const pixel = (ratio, phone) => Math.max(1, phone ? Math.round(1.4 * ratio) : Math.ceil(2 * ratio - 0.5));

// ---------- what it does ----------
// A clip is a list of steps [drawing, milliseconds, hop height]. A clip gives way to one of the same
// rank or a higher one.
export const RANK = { other: 1, pay: 2, poke: 3, drag: 4 };
const G = 1000; // drawn pixels per second squared
const air = (h) => 2000 * Math.sqrt((2 * h) / G);
const jump = (h) => [['jump1', 130], ['jump2', air(h) / 2, h], ['jump3', air(h) / 2], ['jump4', 150]];
const wave = [['wave1', 110], ['wave2', 130], ['wave3', 130], ['wave2', 130], ['wave3', 130], ['wave4', 520]];

// Small amounts are as welcome as large ones: the same faces, and always at least one hop. More only
// means it holds the chip up longer and jumps higher.
export function joy(value) {
  const size = Math.min(1, Math.max(0, Math.log10(value) / 3));
  return { hold: Math.round(700 + 1500 * size), hop: Math.round(7 + 17 * size), hops: 1 + (size > 0.4) + (size > 0.7) };
}
function lift(value) {
  const { hold, hop, hops } = joy(value), steps = [['chip1', 200], ['chip2', 340]];
  for (let i = 0; i < hops; i++) steps.push(['chip3', air(hop) + 90, hop]);
  for (let left = hold; left > 0; left -= 260) steps.push([steps.at(-1)[0] === 'chip3' ? 'chip4' : 'chip3', Math.max(120, Math.min(260, left))]);
  return steps;
}
const eyes = (dir) => (dir === 'up' ? 'lookUp' : dir === 'left' ? 'lookL' : 'lookR');
const CLIPS = {
  hello: ['other', () => wave],
  again: ['other', () => wave],
  lang: ['other', () => wave],
  back: ['other', () => wave],
  amount: ['pay', (e) => lift(e.value), 'chip'],
  range: ['pay', () => [['think', 1700]]],
  pay: ['pay', () => [['heart', 1000], ['bow', 1000]]],
  way: ['pay', (e) => [[eyes(e.dir), 520], ['thumb', 1100]], (e) => e.way],
  kofiFailed: ['pay', () => [['think', 2200]]],
  copied: ['pay', () => [['thumb', 1300]]],
  copyFailed: ['pay', () => [['think', 1700]]],
  thanks: ['other', () => [['bow', 1200]]],
  sent: ['other', () => [...jump(20), ...jump(26), ['heart', 1300]]],
  sendFailed: ['other', () => [['think', 1700]]],
  land: ['drag', () => [['drag4', 1050], ['half', 140]]],
  wake: ['other', () => [['startle', 480]]],
};
const POKES = [[['wink', 1100]], [['heart', 1100]], jump(18), wave];
const DOZE = 25000, CROSS = 6000;

export const rest = (now) => ({ clip: null, id: 0, mode: '', active: now, look: '', lookEnd: 0, point: '', writing: 0, watch: false, pokes: [], poked: 0, cross: 0, blink: now + 2400 });

const length = (clip) => clip.steps.reduce((sum, [, ms]) => sum + ms, 0);
const playing = (s, now) => s.clip && now < s.clip.at + length(s.clip);
export const asleep = (s, now) => !s.mode && !playing(s, now) && !s.point && !s.watch && now - s.active >= DOZE;

function play(s, now, rank, steps, say, first = []) {
  if (playing(s, now) && RANK[rank] < RANK[s.clip.rank]) return s;
  return { ...s, id: s.id + 1, clip: { id: s.id + 1, at: now, rank, steps: [...first, ...steps], say } };
}

// The next state after an event. e.type is one of CLIPS, or:
//   tick                        time has passed          stir              any sign of life
//   look {dir}                  the pointer moved        watch {dir}       the pointer went into the Ko-fi frame
//   point {dir} / unpoint       on, off the pay button   write             typing in the claim form
//   poke, grab, drop, landed    the figure itself        float, settle     fast scrolling
export function next(s, e) {
  const { now, type } = e;
  if (type === 'tick') {
    if (s.clip && !playing(s, now)) s = { ...s, clip: null };
    return now >= s.blink + 220 ? { ...s, blink: now + 1800 + 3600 * (e.rand ?? 0.5) } : s;
  }
  // after a while in another tab it is not asleep, it has been waiting to wave
  const slept = type !== 'back' && asleep(s, now);
  s = { ...s, active: now };
  const start = slept ? [['startle', 420]] : [];
  if (type === 'look' || type === 'stir' || type === 'watch') {
    s.watch = type === 'watch';
    if (e.dir !== undefined) Object.assign(s, { look: e.dir, lookEnd: s.watch ? Infinity : now + 3500 });
    return slept ? play(s, now, 'other', CLIPS.wake[1](), 'wake') : s;
  }
  if (type === 'point') return { ...(s.point || !slept ? s : play(s, now, 'other', start)), point: e.dir };
  if (type === 'unpoint') return { ...s, point: '' };
  if (type === 'write') return { ...(slept ? play(s, now, 'other', start) : s), writing: now + 1700 };
  if (type === 'poke') return poke(s, now, start);
  if (type === 'grab') return { ...s, mode: 'drag', clip: null, id: s.id + 1 };
  if (type === 'drop') return { ...s, mode: 'fall' };
  if (type === 'landed' && s.mode === 'down') return play({ ...s, mode: '' }, now, 'other', [['jump4', 170]], null);
  if (type === 'landed') return s.mode === 'fall' && e.hard ? play({ ...s, mode: '' }, now, 'drag', CLIPS.land[1](), 'land') : { ...s, mode: '' };
  if (type === 'float') return (s.mode && s.mode !== 'down') || playing(s, now) ? s : { ...s, mode: 'float' };
  if (type === 'settle') return s.mode === 'float' ? { ...s, mode: 'down' } : s;
  if (!CLIPS[type] || s.mode === 'drag' || s.mode === 'fall') return s;
  const [rank, steps, say = type] = CLIPS[type];
  // the same thing again while it is still at it: once is enough
  if (type === 'thanks' && playing(s, now) && s.clip.say === 'thanks') return s;
  return play({ ...s, mode: '' }, now, rank, steps(e), typeof say === 'function' ? say(e) : say, start);
}

function poke(s, now, start) {
  if (s.mode === 'drag' || s.mode === 'fall') return s;
  s = { ...s, mode: '' };
  if (now < s.cross) return play({ ...s, cross: now + CROSS, pokes: [] }, now, 'poke', [['poutAway', 2600]], 'away');
  const pokes = [...s.pokes.filter((at) => now - at < 2600), now];
  if (pokes.length >= 5) return play({ ...s, pokes: [], cross: now + CROSS }, now, 'poke', [['startle', 420], ['pout', 1900]], 'cross');
  return play({ ...s, pokes, poked: s.poked + 1 }, now, 'poke', POKES[s.poked % POKES.length], 'poke', start);
}

// What to draw, and until when that stays the same.
export function pose(s, now, { still = false } = {}) {
  if (s.mode === 'drag') return { frame: Math.floor(now / 460) % 2 ? 'drag1' : 'drag2', until: (Math.floor(now / 460) + 1) * 460 };
  if (s.mode === 'fall') return { frame: 'drag3', until: Infinity };
  if (s.mode === 'down') return { frame: 'jump2', until: Infinity };
  if (s.mode === 'float') return { frame: Math.floor(now / 200) % 2 ? 'jump2' : 'jump3', until: (Math.floor(now / 200) + 1) * 200 };
  if (playing(s, now)) {
    let end = s.clip.at;
    for (const [i, [frame, ms, hop = 0]] of s.clip.steps.entries()) if (now < (end += ms)) return { frame, until: end, hop, step: `${s.clip.id}.${i}` };
  }
  const wakes = s.active + DOZE;
  if (s.point) return { frame: 'pointL', flip: s.point === 'right', until: Infinity };
  if (now < s.writing) return { frame: 'write', until: s.writing };
  if (asleep(s, now)) {
    const t = now - wakes, n = Math.floor((t - 2900) / 1800);
    if (t < 1300) return { frame: 'sleep1', until: wakes + 1300 };
    if (t < 2900) return { frame: 'sleep2', until: wakes + 2900 };
    return still ? { frame: 'sleep3', until: Infinity } : { frame: n % 2 ? 'sleep4' : 'sleep3', until: wakes + 2900 + (n + 1) * 1800 };
  }
  const base = { frame: 'idle', up: 0, until: s.watch ? Infinity : wakes };
  if (now < s.lookEnd && s.look) Object.assign(base, { frame: eyes(s.look), until: Math.min(base.until, s.lookEnd) });
  else {
    // half, shut, half, and open again
    const t = now - s.blink, ends = [0, 60, 160, 220], i = ends.findIndex((end) => t < end);
    base.frame = ['idle', 'half', 'blink', 'half'][Math.max(0, i)];
    base.until = Math.min(base.until, i < 0 ? now : s.blink + ends[i]);
  }
  if (!still) {
    const beat = Math.floor(now / 1150);
    base.up = beat % 2;
    base.until = Math.min(base.until, (beat + 1) * 1150);
  }
  return base;
}

// ---------- what it says ----------
export const SHOWN = 2500, QUIET = 6000;
// one line of a list, never the one said last
export function pick(lines, last, rand) {
  const rest = lines.length > 1 ? lines.filter((line) => line !== last) : lines;
  return rest[Math.min(rest.length - 1, Math.floor(rand * rest.length))];
}

// ---------- where it stands ----------
// Boxes are [left, top, right, bottom] in the window, w and h the window's size. The figure is
// 2 * half wide and `tall` high.
const GAP = 6;
const meets = (x, half) => ([l, , r]) => r + GAP > x - half && l - GAP < x + half;

// How far it has to go down behind the bottom edge at x, so that it covers none of the boxes.
export function sinkAt(x, boxes, { h, half, tall }) {
  let sink = 0;
  for (const box of boxes) if (box[1] < h && box[3] > 0 && meets(x, half)(box)) sink = Math.max(sink, box[3] + GAP - (h - tall));
  // less than its hair would only look like dirt on the edge
  return sink > tall * 0.8 ? tall + GAP : sink;
}
// How high it can hop there without covering anything.
export function roomAt(x, boxes, { h, half, tall }) {
  let room = h - tall;
  for (const box of boxes) if (box[1] < h && box[3] > 0 && meets(x, half)(box)) room = Math.min(room, h - tall - box[3] - GAP);
  return Math.max(0, room);
}
// The best place near `wish`: the nearest one where all of it shows; if there is none, half of it
// beyond the side of the window or its head above the bottom edge, whichever shows more.
export function place(wish, boxes, view) {
  const { w, h, half, tall } = view, lo = half + 4, hi = w - half - 4, near = boxes.filter((b) => b[1] < h && b[3] > h - tall - GAP);
  const inside = (x) => Math.min(hi, Math.max(lo, x));
  const spots = [inside(wish), 0, w];
  for (const [l, , r] of near) spots.push(inside(l - GAP - half - 0.01), inside(r + GAP + half + 0.01));
  let best = null;
  for (const x of spots) {
    const sink = sinkAt(x, near, view), hidden = x < lo || x > hi ? tall * 0.45 : 0;
    const cost = (sink + hidden) * 30 + Math.abs(x - wish);
    if (!best || cost < best.cost) best = { x, sink, cost };
  }
  return best;
}
// A free spot for something small next to the figure (its box): above, or beside its head.
export function beside([l, t, r], [bw, bh], boxes, { w, h }) {
  const mid = (l + r) / 2, fit = (x) => Math.min(w - bw - 6, Math.max(6, x));
  for (const [x, y, side] of [[fit(mid - bw / 2), t - bh - 10, 'up'], [l - bw - 10, t + 8, 'left'], [r + 10, t + 8, 'right'], [l - bw - 10, h - bh - 6, 'left'], [r + 10, h - bh - 6, 'right']]) {
    if (x < 6 || x + bw > w - 6 || y < 6 || y + bh > h - 4) continue;
    if (!boxes.some((b) => b[0] < x + bw + 3 && b[2] > x - 3 && b[1] < y + bh + 3 && b[3] > y - 3)) return { x, y, side };
  }
  return null;
}

// Where to go for a pointer at px. Within reach it stays; once under way it goes on until it is close.
const FAR = 200, CLOSE = 110;
export function follow(x, px, going) {
  const d = px - x;
  return Math.abs(d) > (going ? CLOSE + 4 : FAR) ? px - Math.sign(d) * CLOSE : null;
}
// One step towards goal: speeds up, brakes in time, stops exactly there and does not swing past.
export function walk({ x, v }, goal, dt) {
  const d = goal - x, far = Math.abs(d);
  if (far < 0.6 && Math.abs(v) < 60) return { x: goal, v: 0 };
  const top = Math.min(360, 150 + far * 0.8), want = Math.sign(d) * Math.min(top, Math.sqrt(2 * 900 * far));
  const change = (Math.sign(v) === Math.sign(d) && Math.abs(want) < Math.abs(v) ? 2600 : 1000) * dt;
  v += Math.min(change, Math.max(-change, want - v));
  const to = x + v * dt;
  return (goal - to) * d <= 0 && Math.sign(v) === Math.sign(d) ? { x: goal, v: 0 } : { x: to, v };
}

// The figure's outline as a clip path, minus the boxes under it that can be clicked: only what is
// drawn takes a click, and never one that belongs to the page.
export function outline(solid, { flip = false, up = 0, holes = [] } = {}) {
  const [w, h] = CELL;
  let path = '';
  for (let y = 0; y < h; y++) {
    const row = up && y < WAIST - 1 ? y + 1 : y;
    for (let x = 0, from = -1; x <= w; x++) {
      const on = x < w && solid[row * w + (flip ? w - 1 - x : x)] && !holes.some(([l, t, r, b]) => x + 1 > l && x < r && y + 1 > t && y < b);
      if (on && from < 0) from = x;
      if (!on && from >= 0) {
        path += `M${from} ${y}h${x - from}v1h${from - x}z`;
        from = -1;
      }
    }
  }
  return path || 'M0 0z';
}

// ---------- on the page ----------
const HARD = 'a[href],button,input,select,textarea,label,iframe,code,.qr,.own,#claim-form';
const TYPING = 'input:not([type=radio]):not([type=checkbox]),textarea';

export async function start({ sprite, words, still, gone }) {
  const sheet = Object.assign(new Image(), { src: sprite });
  await sheet.decode();
  const make = (tag, name, parent) => {
    const el = parent.appendChild(document.createElement(tag));
    el.className = name;
    return el;
  };
  const touch = matchMedia('(hover: none)').matches, narrow = matchMedia('(max-width: 760px)');

  const root = document.createElement('div');
  root.id = 'buddy';
  root.setAttribute('aria-hidden', 'true');
  const me = make('div', 'me', root), canvas = make('canvas', '', me), hit = make('i', '', me);
  const bubble = make('p', 'say', root), away = make('button', 'away', root);
  away.type = 'button';
  away.tabIndex = -1;
  [canvas.width, canvas.height] = CELL;
  const ctx = canvas.getContext('2d');

  // which pixels of each drawing are painted
  const solids = {};
  function solid(frame) {
    if (solids[frame]) return solids[frame];
    const probe = Object.assign(document.createElement('canvas'), { width: CELL[0], height: CELL[1] }).getContext('2d');
    const i = FRAMES.indexOf(frame);
    probe.drawImage(sheet, -(i % COLS) * CELL[0], -Math.floor(i / COLS) * CELL[1]);
    return (solids[frame] = probe.getImageData(0, 0, ...CELL).data.filter((_, k) => k % 4 === 3));
  }

  let on = false, s, raf = 0, timer = 0, last = 0;
  // x: middle of the figure. sink: how far it is behind the edge. air: height above the ground
  let x = 0, v = 0, sink = 0, air = 0, fall = 0, steps = 0, doing = '', drawn = '', target = null;
  let unit = 2, ratio = 1, view = null, boxes = [], stale = true, goal = 0, home = true, going = false, pointer = null, arriving = null, leaving = false, typing = false;
  let press = null, swing = 0, late = null, text = '', textEnd = 0, free = 0, wish = null, said = '', size = [0, 0], tip = false;

  const now = () => performance.now();
  const send = (type, detail) => {
    if (!on) return;
    const before = s.id;
    s = next(s, { type, now: now(), ...detail });
    if (s.id !== before && s.clip?.say) speak(s.clip.say);
    wake();
  };

  function measure() {
    ratio = devicePixelRatio || 1;
    unit = pixel(ratio, narrow.matches) / ratio;
    view = { w: document.documentElement.clientWidth, h: root.clientHeight || innerHeight, half: HALF * unit, tall: TALL * unit };
    root.style.setProperty('--u', `${unit}px`);
    drawn = '';
    stale = true;
  }
  // Where it stands may just have been taken, by a panel that grew. Then it goes to a free place first
  // and answers there, not from behind the edge.
  function answer(what, detail) {
    look();
    const need = sinkAt(x, boxes, view);
    if (still || need < view.tall * 0.25 || place(x, boxes, view).sink > need / 2) return send(what, detail);
    late = { what, detail, from: now() + 520, end: now() + 3200 };
    wake();
  }
  function look() {
    stale = false;
    boxes = [];
    // beside the payment panel, not in front of it; a phone has no room beside it
    for (const el of document.querySelectorAll(view.w > 900 ? `${HARD},#pay` : HARD)) {
      if (root.contains(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width > 2 && b.height > 2 && b.bottom > 0 && b.top < view.h && b.right > 0 && b.left < view.w) boxes.push([b.left, b.top, b.right, b.bottom]);
    }
  }
  const box = () => {
    const top = view.h - view.tall - air + sink;
    return [x - view.half, top, x + view.half, top + view.tall];
  };

  // ---------- the bubble ----------
  // A greeting waits for its turn; anything else that comes too soon after the last line is only acted.
  const MUST = ['hello', 'again', 'lang', 'kofiFailed'];
  function speak(topic) {
    const t = now();
    if (topic === 'lang' && t < textEnd) hush();
    if (t < free || !spot(topic, t)) wish = MUST.includes(topic) ? { topic, end: t + QUIET + SHOWN + 500 } : null;
  }
  function spot(topic, t) {
    const lines = words()[topic];
    if (!lines || sink > view.tall) return false;
    const line = pick(lines, said, Math.random());
    bubble.textContent = line;
    size = [bubble.offsetWidth, bubble.offsetHeight];
    if (!beside(box(), size, boxes, view)) return false;
    [text, said, textEnd, free, wish] = [line, line, t + SHOWN, t + SHOWN + QUIET, null];
    bubble.classList.add('on');
    return true;
  }
  function hush() {
    text = '';
    textEnd = 0;
    bubble.classList.remove('on');
  }
  function bubbles(t) {
    if (wish && t > wish.end) wish = null;
    if (wish && !arriving && t >= free && air < 1) spot(wish.topic, t);
    if (!text) return;
    const at = t < textEnd && !press?.moved && !typing && beside(box(), size, boxes, view);
    if (!at) return hush();
    bubble.dataset.side = at.side;
    bubble.style.setProperty('--tip', `${Math.max(14, Math.min(size[0] - 14, x - at.x))}px`);
    bubble.style.transform = `translate(${snap(at.x)}px,${snap(at.y)}px)`;
  }

  // ---------- one picture ----------
  const snap = (value) => Math.round(value * ratio) / ratio;
  function draw({ frame, flip = false, up = 0 }, resting) {
    const key = `${frame}${flip}${up}`;
    if (key !== drawn) {
      const i = FRAMES.indexOf(frame), sx = (i % COLS) * CELL[0], sy = Math.floor(i / COLS) * CELL[1], [w, h] = CELL;
      ctx.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? w : 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (up) {
        ctx.drawImage(sheet, sx, sy + WAIST - 1, w, h - WAIST + 1, 0, WAIST - 1, w, h - WAIST + 1);
        ctx.drawImage(sheet, sx, sy, w, WAIST, 0, -1, w, WAIST);
      } else ctx.drawImage(sheet, sx, sy, w, h, 0, 0, w, h);
      drawn = key;
    }
    // Laid out at its own size and enlarged by the transform: a layout size is rounded to 1/64 pixel,
    // which is enough to blur the edges of the drawn pixels.
    const left = snap(x - (CELL[0] / 2) * unit), down = snap(view.h + sink - air + (CELL[1] - FEET) * unit) - view.h;
    me.style.transform = `translate(${left}px,${down}px) scale(${unit})`;
    root.dataset.frame = frame;
    if (press) return;
    // what can be clicked on the page stays clickable through it
    const top = view.h - CELL[1] * unit + down, under = boxes.filter((b) => b[0] < left + CELL[0] * unit && b[2] > left && b[1] < top + CELL[1] * unit && b[3] > top);
    hit.style.pointerEvents = under.length && !resting ? 'none' : '';
    const holes = under.map((b) => [(b[0] - left) / unit, (b[1] - top) / unit, (b[2] - left) / unit, (b[3] - top) / unit]);
    const shape = `${key}${holes.map((b) => b.map(Math.round))}`;
    if ((resting || !under.length) && hit.shape !== shape) {
      hit.shape = shape;
      hit.style.clipPath = `path("${outline(solid(frame), { flip, up, holes })}")`;
    }
  }

  // ---------- moving ----------
  function aim(t) {
    if (arriving) return arriving.x;
    if (pointer && pointer.touch && t > pointer.at + 7000) [pointer, home] = [null, true];
    if (still || !pointer) return place(home || still ? corner() : x, boxes, view).x;
    if (pointer.touch) return place(pointer.x, boxes, view).x;
    const to = follow(x, pointer.x, going);
    going = to !== null;
    if (going) home = false;
    // nowhere to go for the pointer: still make sure it does not stand on anything
    const spotted = place(going ? to : home ? corner() : x, boxes, view).x;
    return Math.abs(spotted - x) < 14 && sinkAt(x, boxes, view) === 0 ? x : spotted;
  }
  const corner = () => view.w - view.half - (narrow.matches ? 8 : 40);

  function move(dt, t, p) {
    let live = false;
    if (press?.moved) return true;
    if (still) {
      x = aim(t);
      sink = leaving || typing ? view.tall + GAP : sinkAt(x, boxes, view);
      air = fall = v = 0;
      if (s.mode) send('landed', { hard: true });
      if (arriving && sink < view.tall * 0.6) arrived();
      return false;
    }
    // up and down
    if (p.step && p.step !== doing) {
      doing = p.step;
      if (p.hop && air < 2) fall = Math.sqrt(2 * G * Math.min(p.hop, roomAt(x, boxes, view) / unit)) * unit;
    }
    if (s.mode === 'float') {
      const to = (13 + 3 * Math.sin(t / 170)) * unit;
      air += (to - air) * Math.min(1, dt * 9);
      fall = 0;
      live = true;
    } else if (air > 0 || fall > 0) {
      fall -= G * unit * dt;
      air = Math.max(0, air + fall * dt);
      live = air > 0;
      if (!air) {
        const hard = fall < -170 * unit;
        fall = 0;
        if (s.mode) send('landed', { hard });
      }
    } else if (s.mode) send('landed', { hard: false });

    // sideways. While something plays it stands; the walk goes on afterwards
    const falling = s.mode === 'fall';
    goal = falling ? place(x, boxes, view).x : aim(t);
    if (falling) {
      x += (goal - x) * Math.min(1, dt * 7);
      live = true;
    } else if (!s.mode && !s.clip && !leaving && !typing) {
      const to = walk({ x, v }, goal, dt), need = sinkAt(to.x, boxes, view);
      // it ducks before it passes something, and comes up again behind it
      if (need > sink + 0.5 && sinkAt(x, boxes, view) < need) v = 0;
      else {
        steps += Math.abs(to.x - x);
        ({ x, v } = to);
      }
      if (x !== goal) live = true;
    } else v = 0;
    const need = leaving || typing ? view.tall + GAP : falling ? 0 : s.mode ? sink : x === goal || s.clip ? sinkAt(x, boxes, view) : Math.max(sinkAt(x, boxes, view), ahead());
    if (sink !== need) {
      sink = need > sink ? Math.min(need, sink + 900 * dt) : Math.max(need, sink - 330 * dt);
      live = live || sink !== need;
    }
    // the greeting waits until there is someone to see
    if (arriving && x === goal && sink === need && sink < view.tall * 0.6) arrived();
    return live;
  }
  // what the next few steps ask for
  const ahead = () => sinkAt(x + Math.sign(goal - x) * Math.min(18, Math.abs(goal - x)), boxes, view);
  function arrived() {
    const { hello } = arriving;
    arriving = null;
    send(hello);
  }

  // ---------- the clock ----------
  // Frames are only asked for while something moves. Otherwise a timer waits for the next change.
  function wake() {
    if (!on || document.hidden || raf) return;
    clearTimeout(timer);
    timer = 0;
    last = now();
    raf = requestAnimationFrame(run);
  }
  function run() {
    raf = 0;
    try {
      tick();
    } catch (error) {
      stop();
      gone(error);
    }
  }
  function tick() {
    const t = now(), gap = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (stale) look();
    if (late && ((t > late.from && x === goal && sink < 1) || t > late.end)) {
      const { what, detail } = late;
      late = null;
      send(what, detail);
    }
    s = next(s, { type: 'tick', now: t, rand: Math.random() });
    if (s.point) s = { ...s, point: side(target) === 'right' ? 'right' : 'left' };
    let p = pose(s, t, { still }), live = false;
    for (let left = Math.max(gap, 0.001); left > 0 && on; left -= 1 / 60) live = move(Math.min(left, 1 / 60), t, p);
    if (!on) return;
    p = pose(s, t, { still });
    const speed = Math.abs(v);
    if (press?.moved) {
      // it hangs from the hand, so its feet trail behind
      if (Math.abs(swing) > 90) p = { ...p, frame: swing > 0 ? 'drag2' : 'drag1' };
      swing *= 0.94;
    } else if (speed > 8 && !s.clip && !s.mode) {
      p = { frame: `walk${1 + (Math.floor(steps / (9 * unit)) % 4)}`, flip: v < 0, until: 0 };
    }
    bubbles(t);
    draw(p, !live);
    if (tip) button();
    if (leaving && !live) return stop();
    if (live) raf = requestAnimationFrame(run);
    else {
      const until = Math.min(p.until, text ? textEnd : Infinity, wish ? Math.max(free, t + 400) : Infinity, late ? t + 100 : Infinity, pointer?.touch ? pointer.at + 7001 : Infinity);
      if (until < Infinity) timer = setTimeout(() => (last = now() - 16, run()), Math.max(16, until - t));
    }
  }
  function pause() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    raf = timer = 0;
  }
  function stop() {
    pause();
    on = false;
    leaving = false;
    root.remove();
  }

  // ---------- the visitor ----------
  const side = (el) => {
    const b = el.getBoundingClientRect(), dx = (b.left + b.right) / 2 - x;
    return Math.abs(dx) < view.half ? 'up' : dx < 0 ? 'left' : 'right';
  };
  const listen = (target, names, fn, options) => names.split(' ').forEach((name) => target.addEventListener(name, (event) => on && fn(event), { passive: true, ...options }));

  listen(document, 'pointermove', (event) => {
    if (event.pointerType !== 'mouse' || press) return;
    pointer = { x: event.clientX, at: now() };
    const dx = event.clientX - x, up = event.clientY < view.h - view.tall - 40;
    send('look', { dir: Math.abs(dx) < view.half * 1.3 ? (up ? 'up' : '') : dx < 0 ? 'left' : 'right' });
  });
  listen(document, 'pointerup', (event) => {
    if (event.pointerType === 'mouse' || root.contains(event.target)) return;
    pointer = { x: event.clientX, at: now(), touch: true };
    if (!still) hideTip();
    send('stir');
  });
  listen(document, 'pointerdown keydown', (event) => !root.contains(event.target) && send('stir'));
  listen(document.getElementById('kofi'), 'pointerenter', (event) => {
    if (event.pointerType === 'mouse') pointer = { x: event.clientX, at: now() };
    send('watch', { dir: side(event.target) });
  });
  // the keyboard of a phone takes half the screen: it steps aside until the typing is done
  listen(document, 'focusin focusout', (event) => {
    typing = touch && event.type === 'focusin' && event.target.matches(TYPING);
    send('stir');
  });

  let scrolled = 0, when = 0, rate = 0, rested = 0;
  listen(window, 'scroll', () => {
    const t = now(), gone = Math.abs(scrollY - scrolled);
    rate = t - when > 160 ? 0 : rate * 0.6 + (gone / Math.max(8, t - when)) * 0.4;
    scrolled = scrollY;
    when = t;
    if (rate > 1.7 && !still && sink < 1) send('float');
    clearTimeout(rested);
    rested = setTimeout(() => {
      if (!on) return;
      stale = true;
      rate = 0;
      send('settle');
    }, 130);
    // the links go past under it; where they are now matters for clicks right away
    stale = true;
    send('stir');
  });
  listen(window, 'resize', () => {
    measure();
    x = Math.min(x, view.w);
    send('stir');
  });
  const shifted = () => on && ((stale = true), wake());
  const watcher = new ResizeObserver(shifted);
  for (const el of [document.body, document.getElementById('pay'), document.getElementById('claim')]) if (el) watcher.observe(el);

  // ---------- what the page reports ----------
  let wait = 0;
  listen(document, 'sc117', ({ detail: { what, el, ...detail } }) => {
    if (what === 'point') target = el;
    clearTimeout(wait);
    // the layout follows a change of panel, form or list a moment later
    for (const ms of [0, 60, 480]) setTimeout(shifted, ms);
    if (what === 'point' || what === 'unpoint' || what === 'write') return send(what, { dir: el && side(el) }), void (detail.say && !s.clip && speak(detail.say));
    late = null;
    const go = () => on && answer(what, { ...detail, dir: el && side(el) });
    if (detail.wait) wait = setTimeout(go, detail.wait);
    else go();
  });
  document.addEventListener('visibilitychange', () => {
    if (!on) return;
    if (document.hidden) return pause();
    stale = true;
    last = now();
    send('back');
  });

  // ---------- touching it ----------
  // Sideways picks it up; up and down still scrolls the page (touch-action: pan-y), unless it was held
  // for a moment first.
  let hover = 0;
  const showTip = () => {
    tip = true;
    away.textContent = words().hide[0];
    away.classList.add('on');
    clearTimeout(hover);
    if (touch) hover = setTimeout(hideTip, 3500);
    button();
  };
  function hideTip() {
    clearTimeout(hover);
    tip = false;
    away.classList.remove('on');
  }
  function button() {
    const b = box(), w = away.offsetWidth, h = away.offsetHeight;
    // it stays put while the figure hops
    b[1] += air;
    b[3] += air;
    // on its shoulder when there is no other free spot
    const at = (!text && beside(b, [w, h], boxes, view)) || beside([b[0], b[1] + 30, b[2]], [w, h], [...boxes, [b[0], 0, b[2], view.h]], view) || { x: Math.min(view.w - w - 4, Math.max(4, x - w / 2)), y: Math.min(view.h - h - 4, b[1] + 34 * unit) };
    away.style.transform = `translate(${snap(at.x)}px,${snap(at.y)}px)`;
  }
  listen(hit, 'pointerenter', (event) => {
    if (event.pointerType !== 'mouse' || press) return;
    clearTimeout(hover);
    hover = setTimeout(showTip, 350);
  });
  listen(hit, 'pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(hover);
    hover = setTimeout(hideTip, 900);
  });
  listen(away, 'pointerenter', () => clearTimeout(hover));
  listen(away, 'pointerleave', (event) => event.pointerType === 'mouse' && (hover = setTimeout(hideTip, 900)));
  listen(away, 'click', () => {
    hide();
    gone();
  });

  listen(hit, 'pointerdown', (event) => {
    if (event.button || press) return;
    hit.setPointerCapture(event.pointerId);
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: x - event.clientX, air: air - sink, held: false, moved: false, last: event.clientX, at: now() };
    if (event.pointerType !== 'mouse') press.timer = setTimeout(() => {
      if (!press) return;
      press.held = true;
      showTip();
    }, 480);
  });
  listen(hit, 'pointermove', (event) => {
    if (event.pointerId !== press?.id) return;
    if (!press.moved) {
      const dx = Math.abs(event.clientX - press.x), dy = Math.abs(event.clientY - press.y);
      if (Math.hypot(dx, dy) < 7 || (event.pointerType !== 'mouse' && !press.held && dy >= dx)) return;
      press.moved = true;
      clearTimeout(press.timer);
      hideTip();
      arriving = null;
      sink = v = fall = 0;
      send('grab');
      speak('grab');
    }
    const t = now();
    x = Math.min(view.w - 10, Math.max(10, event.clientX + press.dx));
    air = Math.min(view.h - view.tall * 0.6, Math.max(0, press.air + press.y - event.clientY));
    swing = swing * 0.7 + ((event.clientX - press.last) / Math.max(4, t - press.at)) * 1000 * 0.3;
    press.last = event.clientX;
    press.at = t;
    wake();
  });
  const release = (event) => {
    if (event.pointerId !== press?.id) return;
    const { moved, held, timer: held_ } = press;
    clearTimeout(held_);
    press = null;
    if (moved) {
      // it stays where it was put; on a phone it goes back to its corner after a while
      pointer = event.pointerType === 'mouse' ? null : { x: event.clientX, at: now(), touch: true };
      home = false;
      stale = true;
      send('drop');
    } else if (event.type === 'pointerup' && !held) send('poke');
  };
  listen(hit, 'pointerup pointercancel', release);
  listen(hit, 'touchmove', (event) => (press?.moved || press?.held) && event.cancelable && event.preventDefault(), { passive: false });
  // no text selection, no lost focus and no menu from pressing it
  listen(hit, 'mousedown contextmenu', (event) => event.preventDefault(), { passive: false });

  // ---------- in and out ----------
  function show(hello = 'hello') {
    if (on && !leaving) return;
    leaving = false;
    if (!on) {
      document.body.append(root);
      on = true;
      s = rest(now());
      [v, sink, air, fall, pointer, home, press, wish, late] = [0, 0, 0, 0, null, true, null, null, null];
      scrolled = scrollY;
      hideTip();
      measure();
      look();
      const to = place(corner(), boxes, view).x;
      // in from the side with less in the way
      const way = (from) => Array.from({ length: 24 }, (_, i) => sinkAt(from + ((to - from) * i) / 23, boxes, view)).reduce((a, b) => a + b, 0);
      const left = way(0) < way(view.w);
      x = still ? to : left ? -view.half : view.w + view.half;
      arriving = { hello, get x() { return place(corner(), boxes, view).x; } };
    }
    wake();
  }
  function hide() {
    if (!on) return;
    hush();
    hideTip();
    leaving = true;
    press = null;
    s = { ...s, mode: '', clip: null };
    wake();
  }
  return { show, hide };
}

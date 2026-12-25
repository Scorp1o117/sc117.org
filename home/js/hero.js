// The first screen: two scenes share one mountain. Scrolling moves from "who this is" to "what
// quantizing does"; there, the VRAM decides how much precision the picture keeps.
import { $, clamp, data, still, t } from './lib.js';
import { demo, pick, watch } from './vram.js';
import { mountain } from './mountain.js';
import { pixelTitle } from './title.js';

const LEVEL = [0, 2, 3, 4]; // which look of the picture stands for each file of the ladder
const hero = $('hero'), canvas = $('c'), photo = $('ridge');
const s1 = $('s1'), s2 = $('s2'), p1 = $('p1'), panel = $('panel');
const title = pixelTitle($('title'));
let paint = null, visible = true;

let from = 0, to = 0, wipe = 1.02; // the picture: wiping from one look to another
let file = 0, wanted = 0, shown = data.ladder[0][1], run = 0; // the file on show and its size
let stage = 0, pos = 0, speed = 0, moving = false, first = true; // 0 is scene one, 1 is scene two

// where each scene's panel begins, and how much room the text above leaves for the dissolve
const copies = [s1, s2].map((s) => s.querySelector('.copy'));
let edges = [];
function measure() {
  const H = hero.clientHeight;
  edges = [p1, panel].map((el, i) => {
    const top = el.offsetTop + el.offsetParent.offsetTop;
    const free = el.offsetTop - copies[i].offsetTop - copies[i].offsetHeight;
    return [H - top, clamp(free - 6, 40, Math.min(210, H * 0.24))];
  });
}
function draw() {
  if (pos > 0.01) title.draw(from, to, wipe, canvas);
  if (!paint) return;
  const k = clamp(pos, 0, 1), [a, b] = edges;
  paint(from, to, wipe, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k);
}

function show(index) {
  file = index;
  from = wipe < 0.5 ? from : to;
  to = LEVEL[index];
  const start = shown, goal = data.ladder[index][1], t0 = performance.now(), me = ++run;
  (function frame(now) {
    if (me !== run) return;
    const k = still || !visible ? 1 : clamp((now - t0) / 1300, 0, 1);
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    wipe = e * 1.02;
    shown = start + (goal - start) * e;
    $('g').textContent = shown.toFixed(2);
    if (k === 1) from = to;
    draw();
    if (k < 1) requestAnimationFrame(frame);
  })(t0);
}
const tune = () => {
  const next = stage ? wanted : 0;
  if (next !== file) show(next);
};

function place() {
  const k = clamp(pos, 0, 1);
  s1.style.opacity = clamp(1 - k * 1.9, 0, 1);
  s1.style.transform = `translateY(${-46 * k}px)`;
  s2.style.opacity = clamp(k * 1.9 - 0.9, 0, 1);
  s2.style.transform = `translateY(${46 * (1 - k)}px)`;
  draw();
}
function move() {
  // the hidden scene keeps its links in the tab order, but not under the pointer
  s1.style.pointerEvents = stage ? 'none' : 'auto';
  s2.style.pointerEvents = stage ? 'auto' : 'none';
  hero.classList.toggle('two', !!stage);
  if (moving) return;
  moving = true;
  let last = performance.now();
  (function frame(now) {
    const dt = Math.min(0.03, (now - last) / 1000);
    last = now;
    speed += ((stage - pos) * 62 - speed * 15.5) * dt;
    pos += speed * dt;
    if (still || Math.abs(stage - pos) + Math.abs(speed) < 0.002) {
      pos = stage;
      speed = 0;
      moving = false;
    }
    place();
    if (moving) requestAnimationFrame(frame);
  })(last);
}

// a window shorter than the scene scrolls through the scene before the second one starts
const lead = () => Math.max(0, hero.offsetHeight - innerHeight);
function onScroll() {
  const next = scrollY > lead() + innerHeight * 0.4 ? 1 : 0;
  if (next === stage) return;
  stage = next;
  move();
  setTimeout(tune, stage && !still ? 500 : 0);
  if (stage && first) {
    first = false;
    if (!still) for (const [ms, gb] of [[1300, 16], [3700, 8]]) setTimeout(() => stage && visible && demo(gb), ms);
  }
}
addEventListener('scroll', onScroll, { passive: true });
// tabbing into the scene that is not on show scrolls to it
const goTo = (n) => {
  if (n !== stage) scrollTo({ top: n ? lead() + innerHeight * 0.9 : 0, behavior: 'instant' });
};
s1.addEventListener('focusin', () => goTo(0));
s2.addEventListener('focusin', () => goTo(1));

const at = (gb) => `${((gb - 8) / 24) * 100}%`;
watch((gb) => {
  wanted = pick(gb);
  const [quant, size] = data.ladder[wanted];
  $('d').innerHTML = t(wanted ? 'read' : 'read_full', { v: gb, q: quant, p: Math.round((size / data.ladder[0][1]) * 100) });
  tune();
}, (gb) => {
  $('hk').style.left = at(gb);
});

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
}).observe(hero);

const text = $('title').textContent;
let fontReady = false;
Promise.all([400, 500].map((weight) => document.fonts.load(`${weight} 40px RHR`, text))).catch(() => {}).then(() => {
  fontReady = true;
  title.build();
  measure();
  draw();
});
new ResizeObserver(() => {
  if (fontReady) title.build();
  measure();
  draw();
}).observe(hero);

const root = document.documentElement;
photo.decode().then(() => {
  paint = mountain(canvas, photo);
  if (!paint) return;
  measure();
  draw();
  root.classList.add('gl');
}).catch(() => {});
canvas.addEventListener('webglcontextlost', () => {
  paint = null;
  root.classList.remove('gl');
});
onScroll();

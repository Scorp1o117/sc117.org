// FIT-GGUF: drag the box, and 48 layers repack to fill it exactly.
import { $, at, box, clamp, data, scene, still, t } from './lib.js';

const SIZES = data.fit, LAYERS = 48, FIRST = +$('fitr').value;
const low = SIZES[0][0], high = SIZES[SIZES.length - 1][0], full = high + 0.7;
const canvas = $('fit'), range = $('fitr');
// k: how much a layer matters. The first and last few keep more.
const layers = Array.from({ length: LAYERS }, (_, i) => ({
  k: 0.6 + 0.4 * Math.abs(Math.sin(i * 2.3)) + (i < 4 || i > LAYERS - 7 ? 0.8 : 0),
  x: 0, v: 0, to: 0,
}));
let goal = FIRST, width = 0, speed = 0;

function plan() {
  const room = (SIZES[goal][0] - low) / (high - low);
  const weights = layers.map((l) => l.k ** (1.7 - 1.1 * room));
  const total = weights.reduce((a, b) => a + b, 0);
  let sum = 0;
  layers.forEach((l, i) => (l.to = (sum += weights[i]) / total));
}

const s = scene(canvas, {
  size(W) {
    width = (SIZES[goal][0] / full) * W;
    plan();
    for (const l of layers) Object.assign(l, { x: l.to, v: 0 });
  },
  step(dt, now, W) {
    const target = (SIZES[goal][0] / full) * W;
    speed += ((target - width) * 150 - speed * 17) * dt;
    width += speed * dt;
    let motion = Math.abs(target - width) + Math.abs(speed);
    layers.forEach((l, i) => {
      const stiff = i > LAYERS - 3 ? 46 : 80 + i * 3;
      l.v += ((l.to - l.x) * stiff - l.v * 11) * dt;
      l.x += l.v * dt;
      motion += Math.abs(l.to - l.x) * 300 + Math.abs(l.v) * 60;
    });
    return motion > 0.25;
  },
  draw(ctx, W, H) {
    const top = 30, h = H - 84, pad = 17, bottom = top + h;
    ctx.strokeStyle = '#a9abad';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#54585c';
    ctx.font = '500 13px RHR';
    ctx.textAlign = 'center';
    for (const [g] of SIZES) {
      const x = (g / full) * W;
      ctx.beginPath();
      ctx.moveTo(x, bottom + 14);
      ctx.lineTo(x, bottom + (g % 1 ? 21 : 28));
      ctx.stroke();
      if (g % 2 === 1) ctx.fillText(g, x, bottom + 46);
    }
    // the layers: the more room one gets, the darker it is; the last one fills the gap
    const inner = width - pad * 2;
    let left = 0;
    layers.forEach((l, i) => {
      const last = i === LAYERS - 1;
      const right = (last ? 1 : clamp(l.x, 0, 1)) * inner;
      const share = ((right - left) / inner) * LAYERS;
      const grey = (214 - clamp((share - 0.35) / 1.6, 0, 1) * 197) | 0;
      const w = Math.max(0.8, right - left - 2);
      ctx.fillStyle = last ? '#ff5a1f' : `rgb(${grey},${grey},${grey})`;
      box(ctx, pad + left + 1, top + pad, w, h - pad * 2, Math.min(3, w / 2));
      ctx.fill();
      left = right;
    });
    ctx.strokeStyle = ctx.fillStyle = '#111';
    ctx.lineWidth = 9;
    box(ctx, 4.5, top, width - 9, h, 18);
    ctx.stroke();
    const middle = top + h / 2;
    box(ctx, width - 17, middle - 34, 26, 68, 13);
    ctx.fill();
    ctx.fillStyle = '#fff';
    for (const d of [-3.5, 3.5]) {
      box(ctx, width - 4 + d - 1, middle - 11, 2, 22, 1);
      ctx.fill();
    }
  },
});

function choose(index) {
  goal = index;
  const [size, quant] = SIZES[goal];
  $('fitg').textContent = size.toFixed(1);
  $('fitq').textContent = quant;
  range.value = goal;
  range.setAttribute('aria-valuetext', t('file', { g: size, q: quant }));
  plan();
  s.wake();
}
range.oninput = () => choose(+range.value);

let dragging = false;
const drag = (e) => {
  if (!dragging) return;
  const wanted = (at(canvas, e)[0] / s.W) * full;
  const nearest = SIZES.reduce((best, [g], i) => (Math.abs(g - wanted) < Math.abs(SIZES[best][0] - wanted) ? i : best), 0);
  if (nearest !== goal) choose(nearest);
};
canvas.onpointerdown = (e) => {
  dragging = true;
  canvas.setPointerCapture(e.pointerId);
  drag(e);
};
canvas.onpointermove = drag;
canvas.onpointerup = canvas.onpointercancel = () => (dragging = false);
choose(FIRST);

// it shows once what it does, unless the visitor already moved it
if (!still) new IntersectionObserver(([entry], observer) => {
  if (entry.intersectionRatio <= 0.5) return;
  observer.disconnect();
  setTimeout(() => goal === FIRST && !dragging && choose(Math.min(9, SIZES.length - 1)), 350);
}, { threshold: [0.5] }).observe(canvas);

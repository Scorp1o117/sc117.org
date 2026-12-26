export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const data = JSON.parse($('home-data').textContent);
export const t = (key, values = {}) => data.t[key].replace(/\{(\w+)\}/g, (_, k) => values[k]);
export const at = (el, event) => {
  const box = el.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
};

// Pictures drawn on a canvas: the same files the page uses, loaded on first use.
const images = {};
export const iconUrl = (name) => new URL(`./icons/${name}.svg`, import.meta.url).href;
export function icon(name, onload) {
  const image = (images[name] ??= Object.assign(new Image(), { src: iconUrl(name) }));
  if (onload && !image.complete) image.addEventListener('load', onload);
  return image;
}
export const ready = (image) => image.complete && image.naturalWidth > 0;

export function box(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// A flat canvas scene. It runs only while it is on screen and something in it is moving:
//   size(w, h)            the canvas got a new size
//   step(dt, now, w, h)   advance; return true while anything still moves
//   draw(ctx, w, h)       paint the current state
//   enter()               called once, when a third of it is visible
// With reduced motion every change jumps to where it would have come to rest.
const scenes = [];
export function scene(canvas, { size, step, draw, enter }) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, scale = 1, visible = false, running = false, last = 0, seen = false;

  const paint = () => {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    draw(ctx, W, H);
  };
  const settle = () => {
    for (let i = 0; i < 1200 && step(1 / 60, i * 16, W, H); i++);
    paint();
  };
  const loop = (now) => {
    if (!visible) return void (running = false);
    const dt = Math.min(0.034, (now - last) / 1000);
    last = now;
    let live = false;
    for (let i = 0; i < 2; i++) live = step(dt / 2, now, W, H) || live;
    paint();
    if (live) requestAnimationFrame(loop);
    else running = false;
  };
  const wake = () => {
    if (still) return void (W && settle());
    if (!visible || running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  };

  new ResizeObserver(() => {
    scale = Math.min(2, devicePixelRatio);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = W * scale;
    canvas.height = H * scale;
    size?.(W, H);
    if (still && !seen) {
      seen = true;
      enter?.();
    }
    still ? settle() : paint();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) return;
    if (!seen && entry.intersectionRatio >= 0.35) {
      seen = true;
      enter?.();
    }
    wake();
  }, { threshold: [0, 0.35] }).observe(canvas);

  scenes.push(paint);
  return { wake, paint, get W() { return W; }, get H() { return H; } };
}
// canvases drawn before the font arrived are painted again with it
document.fonts.ready.then(() => scenes.forEach((paint) => paint()));

// The 117 icon (assets/brand/sc117/117-*.svg, same outlines), drawn `size` wide around x, y.
// seven and ones are the two colours of one of its versions.
const SEVEN = new Path2D('M48 0L174 0L126 150L80 150L115.2 40L35.2 40Z');
const ONES = new Path2D('M32.64 48L64.34 48L31.7 150L0 150ZM72.74 48L104.44 48L71.8 150L40.1 150Z');
export function mark(ctx, x, y, size, seven, ones = seven) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 174, size / 174);
  ctx.translate(-87, -75);
  ctx.fillStyle = seven;
  ctx.fill(SEVEN);
  ctx.fillStyle = ones;
  ctx.fill(ONES);
  ctx.restore();
}

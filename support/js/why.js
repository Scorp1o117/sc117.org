// What support turns into, as three flat scenes. Each plays when it comes into view and again when
// the pointer reaches it: a model that is too big until the memory grows, models stacking up, and
// a price tag that says zero.
import { $, at, box, ready, scene, still } from '../../home/js/lib.js';
import { onLang, t } from './page.js';

const INK = '#0a0f1a', BLUE = '#1f4fc4', NAVY = '#0f2347', MINT = '#69e9c8', PALE = '#dbe5f8', CHIP = '#0b1220', GOLD = '#d9a94a';
const fillBox = (ctx, colour, x, y, w, h, r) => {
  ctx.fillStyle = colour;
  box(ctx, x, y, w, h, r);
  ctx.fill();
};
const spring = (o, key, goal, k, d, dt) => {
  o[`${key}v`] = (o[`${key}v`] ?? 0) + ((goal - o[key]) * k - (o[`${key}v`] ?? 0) * d) * dt;
  o[key] += o[`${key}v`] * dt;
  return Math.abs(goal - o[key]) + Math.abs(o[`${key}v`]) > 0.002;
};
const replay = (canvas, play) => canvas.addEventListener('pointerenter', () => !still && play());

// 1. The block is longer than the row of memory and tips over its end; two more chips slide in,
// and it lies flat.
{
  const canvas = $('why1');
  let time = 9, o = {};
  const reset = () => {
    time = 0;
    o = { y: -1, yv: 0, down: false, tilt: 0, tiltv: 0, a: 1, b: 1, dip: 0, dipv: 0, lit: 0 };
  };
  reset();
  const s = scene(canvas, {
    enter: () => play(),
    step(dt) {
      time += dt;
      if (!o.down) {
        o.yv += 7 * dt;
        o.y += o.yv * dt;
        if (o.y >= 0) {
          o.y = 0;
          o.down = true;
          o.dipv = 26;
          o.tiltv = 0.7;
        }
      }
      const grown = time > 1.55;
      if (o.down) spring(o, 'tilt', grown ? 0 : 0.105, grown ? 260 : 60, grown ? 13 : 9, dt);
      if (time > 1.15) spring(o, 'a', 0, 190, 17, dt);
      if (time > 1.35) spring(o, 'b', 0, 190, 17, dt);
      spring(o, 'dip', 0, 300, 16, dt);
      if (time > 1.7) o.lit = Math.min(1, o.lit + dt * 2);
      return time < 3.4;
    },
    draw(ctx, w, h) {
      const cell = Math.min(w / 7.2, h / 3.4), x = (w - cell * 6) / 2, base = h * 0.76 + o.dip * 0.2;
      fillBox(ctx, PALE, 0, h * 0.76 + cell * 0.98, w, 3, 1.5);
      for (let i = 0; i < 6; i++) {
        const away = i === 4 ? o.a : i === 5 ? o.b : 0;
        const cx = x + i * cell + away * (w - x), size = cell * 0.88;
        fillBox(ctx, GOLD, cx + size * 0.14, base + size - 1, size * 0.72, cell * 0.09, 1);
        fillBox(ctx, CHIP, cx, base, size, size, cell * 0.09);
        fillBox(ctx, i < 4 || o.lit ? MINT : '#41516f', cx + size * 0.3, base + size * 0.44, size * 0.4 * (i < 4 ? 1 : Math.max(0.35, o.lit)), size * 0.12, 2);
      }
      const long = cell * 5.88, tall = cell * 1.15, pivot = x + cell * 3.88;
      ctx.save();
      ctx.translate(pivot, base + o.y * h * 0.9);
      ctx.rotate(o.tilt);
      fillBox(ctx, BLUE, x - pivot, -tall, long, tall, cell * 0.14);
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      for (let i = 1; i < 6; i++) ctx.fillRect(x - pivot + (long / 6) * i, -tall * 0.78, 1.5, tall * 0.56);
      ctx.restore();
    },
  });
  const play = () => {
    if (time < 2.6 && time > 0) return;
    reset();
    s.wake();
  };
  replay(canvas, play);
}

// 2. Models land on a pile.
{
  const canvas = $('why2');
  const NAMES = ['qwen', 'gemma', 'spark', 'ling'], WIDTHS = [0.9, 0.72, 0.56, 0.4], COLOURS = [INK, BLUE, NAVY, '#3b6fe0'];
  // the logos the home pages already use
  const logos = NAMES.map((name) => Object.assign(new Image(), { src: new URL(`../home/icons/${name}-white.svg`, import.meta.url).href }));
  let blocks = [];
  const reset = () => (blocks = NAMES.map((_, i) => ({ y: 1.25, v: 0, wait: i * 0.34, squash: 0, squashv: 0, down: false, x: [0, 0.03, -0.035, 0.02][i] })));
  reset();
  const s = scene(canvas, {
    enter: () => play(),
    step(dt) {
      let live = false;
      blocks.forEach((b, i) => {
        if ((b.wait -= dt) > 0) return void (live = true);
        if (!b.down || b.y > 0) {
          b.v -= 6.4 * dt;
          b.y += b.v * dt;
          live = true;
          if (b.y <= 0) {
            b.y = 0;
            if (!b.down) for (let j = 0; j <= i; j++) blocks[j].squashv += 1.9 - (i - j) * 0.45;
            b.down = true;
            b.v = b.v < -0.5 ? b.v * -0.16 : 0;
          }
        }
        live = spring(b, 'squash', 0, 340, 15, dt) || live;
      });
      return live;
    },
    draw(ctx, w, h) {
      const side = Math.min(w, h * 1.75), tall = side * 0.118, floor = h * 0.76 + side / 7.2 * 0.98;
      fillBox(ctx, PALE, 0, floor, w, 3, 1.5);
      let top = floor;
      blocks.forEach((b, i) => {
        const bw = side * WIDTHS[i] * (1 + b.squash * 0.35), bh = tall * (1 - b.squash);
        const x = w / 2 - bw / 2 + b.x * side, y = top - bh - b.y * h;
        top -= bh + 3;
        fillBox(ctx, COLOURS[i], x, y, bw, bh, tall * 0.2);
        if (ready(logos[i])) ctx.drawImage(logos[i], x + tall * 0.32, y + bh / 2 - tall * 0.28, tall * 0.56, tall * 0.56);
        ctx.fillStyle = 'rgba(255,255,255,.3)';
        for (let n = 0; n < 4 - i; n++) ctx.fillRect(x + bw - tall * (0.5 + n * 0.32), y + bh * 0.3, 2, bh * 0.4);
      });
    },
  });
  logos.forEach((logo) => logo.addEventListener('load', () => s.paint()));
  const play = () => {
    if (blocks.some((b) => !b.down || b.y) && blocks[0].down) return;
    reset();
    s.wake();
  };
  replay(canvas, play);
}

// 3. A price tag on a string. It swings in once; brushing it sets it going again.
{
  const canvas = $('why3');
  const o = { a: 1.15, av: 0, drop: 1, dropv: 0 };
  let last = null;
  const s = scene(canvas, {
    enter() {
      s.wake();
    },
    step(dt) {
      o.av += (-Math.sin(o.a) * 26 - o.av * 1.5) * dt;
      o.a += o.av * dt;
      return Math.abs(o.a) + Math.abs(o.av) > 0.004;
    },
    draw(ctx, w, h) {
      const side = Math.min(w, h * 1.75), long = h * 0.3, tw = side * 0.4, th = side * 0.25;
      fillBox(ctx, INK, w / 2 - side * 0.3, 0, side * 0.6, 5, 2.5);
      ctx.save();
      ctx.translate(w / 2, 3);
      ctx.rotate(o.a);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, long + th * 0.12);
      ctx.stroke();
      ctx.translate(0, long);
      // the tag: a slab with its two upper corners cut
      ctx.fillStyle = BLUE;
      const cut = th * 0.36, r = th * 0.1;
      ctx.beginPath();
      ctx.moveTo(-tw / 2 + cut, 0);
      ctx.lineTo(tw / 2 - cut, 0);
      ctx.lineTo(tw / 2, cut);
      ctx.arcTo(tw / 2, th * 1.5, 0, th * 1.5, r);
      ctx.arcTo(-tw / 2, th * 1.5, -tw / 2, cut, r);
      ctx.lineTo(-tw / 2, cut);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0, th * 0.17, th * 0.065, 0, 7);
      ctx.fill();
      ctx.font = `300 ${th * 0.98}px RHR`;
      ctx.textAlign = 'center';
      ctx.fillText(t('free'), 0, th * 1.19);
      ctx.restore();
    },
  });
  onLang(() => s.paint());
  canvas.addEventListener('pointermove', (event) => {
    const [x] = at(canvas, event);
    if (still) return;
    if (last !== null) o.av = Math.max(-7, Math.min(7, o.av - (x - last) * 0.05));
    last = x;
    s.wake();
  });
  canvas.addEventListener('pointerleave', () => (last = null));
}

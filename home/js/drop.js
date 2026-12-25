// Plinth: pick the block up, let it go. It lands on the plinth and the lettering lights up.
import { $, at, box, clamp, icon, ready, scene, still } from './lib.js';

const GRAVITY = 2600;
const canvas = $('drop'), buttons = [...$('pick').children];
const b = { x: 0, y: -1, vx: 0, vy: 0, a: 0, w: 0, rest: false }; // the block: position, speed, angle
let W = 1, H = 1, held = null, started = false, dust = [];
let face = buttons[0].dataset.i, next = null, flip = 1; // the logo, and turning to another one
let dip = 0, dipSpeed = 0, lit = 0, stranded = 0;

const side = () => Math.min(W * 0.34, H * 0.4);
const plinth = () => ({ x: W * 0.5, top: H * 0.72, half: side() * 0.72 });
const floor = () => H * 0.93;
const over = (x, y, reach) => Math.abs(x - b.x) < side() * reach && Math.abs(y - b.y) < side() * reach;

function land(on, impact) {
  if (on === plinth().top) dipSpeed += impact * 0.09;
  if (impact > 260 && !still) {
    for (let i = 0; i < 22; i++) {
      const dir = i % 2 ? 1 : -1;
      dust.push({ x: b.x + dir * side() * (0.3 + Math.random() * 0.22), y: on, vx: dir * (40 + Math.random() * 190), vy: -Math.random() * 70, r: 1.5 + Math.random() * 3, life: 1 });
    }
  }
  b.vy = impact > 160 ? -impact * 0.2 : 0;
  b.vx *= 0.55;
  b.w *= 0.4;
}

function fall(dt) {
  const u = side(), p = plinth();
  b.vy += GRAVITY * dt;
  b.w += (-b.a * 26 - b.w * 4) * dt;
  const above = Math.abs(b.x - p.x) < p.half + u * 0.18;
  const ground = above && b.y - b.vy * dt * 2 < p.top - u * 0.2 ? p.top : floor();
  if (b.y + u / 2 < ground || b.vy <= 0) return;
  b.y = ground - u / 2;
  land(ground, b.vy);
  if (b.vy !== 0 || Math.abs(b.vx) >= 12) return;
  b.vx = 0;
  if (above && ground === p.top) b.rest = Math.abs(b.a) < 0.01 && Math.abs(b.w) < 0.05;
  else if ((stranded += dt) > 0.7) {
    // it fell beside the plinth: after a moment it hops back up
    b.vy = -Math.sqrt(2 * GRAVITY * (floor() - p.top + u * 0.9));
    b.vx = (p.x - b.x) / ((Math.abs(b.vy) / GRAVITY) * 1.72);
    stranded = 0;
  }
}

const s = scene(canvas, {
  enter() {
    started = true;
  },
  size(w, h) {
    [W, H] = [w, h];
    const p = plinth();
    if (b.rest) Object.assign(b, { x: p.x, y: p.top - side() / 2 });
    else if (!held && !started) Object.assign(b, { x: p.x, y: -side() });
  },
  step(dt) {
    if (!started && !held) return false;
    const u = side();
    lit = clamp(lit + (b.rest ? 1 : -3) * dt * 1.6, 0, 1);
    if (held) {
      b.vx += ((held[0] - b.x) * 120 - b.vx * 16) * dt;
      b.vy += ((held[1] - b.y) * 120 - b.vy * 16) * dt;
      b.w += (-b.a * 50 - b.w * 7 + b.vx * 0.004) * dt;
      b.rest = false;
      stranded = 0;
    } else if (!b.rest) fall(dt);
    if (b.rest) b.a *= 0.9;
    else {
      b.x = clamp(b.x + b.vx * dt, u / 2, W - u / 2);
      b.y += b.vy * dt;
      b.a += b.w * dt;
    }
    for (const d of dust) {
      d.vx *= Math.exp(-dt * 3.4);
      d.vy += 60 * dt;
      d.x += d.vx * dt;
      d.y = Math.min(floor(), d.y + d.vy * dt);
      d.life -= dt * 1.3;
    }
    dust = dust.filter((d) => d.life > 0);
    if (next) {
      flip -= dt * 7;
      if (flip <= 0) [face, next] = [next, null];
    } else flip = Math.min(1, flip + dt * 7);
    dipSpeed += (-dip * 300 - dipSpeed * 16) * dt;
    dip += dipSpeed * dt;
    return !b.rest || !!held || lit < 1 || dust.length > 0 || flip < 1 || Math.abs(dip) + Math.abs(dipSpeed) > 0.02;
  },
  draw(ctx) {
    const u = side(), p = plinth(), ground = floor();
    const shadow = (x, w, y, alpha) => {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, w);
      fill.addColorStop(0, `rgba(20,21,22,${alpha})`);
      fill.addColorStop(1, 'rgba(20,21,22,0)');
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(1, 0.07);
      ctx.translate(0, -y);
      ctx.fillStyle = fill;
      ctx.fillRect(x - w, y - w, w * 2, w * 2);
      ctx.restore();
    };
    ctx.fillStyle = '#b9bdc0';
    ctx.fillRect(0, ground, W, 1.5);
    shadow(p.x, p.half * 1.35, ground + 2, 0.34);

    // the plinth, giving a little under the impact
    ctx.save();
    ctx.translate(0, dip);
    let fill = ctx.createLinearGradient(p.x - p.half, 0, p.x + p.half, 0);
    fill.addColorStop(0, '#3c3f42');
    fill.addColorStop(1, '#232527');
    ctx.fillStyle = fill;
    box(ctx, p.x - p.half, p.top, p.half * 2, ground - p.top - dip, [7, 7, 3, 3]);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    box(ctx, p.x - p.half + 5, p.top, p.half * 2 - 10, 1.5, 1);
    ctx.fill();
    const word = icon('plinth-wordmark-white', () => s.paint()), wh = (ground - p.top) * 0.46, ww = (wh * 342) / 128;
    if (ready(word)) {
      ctx.globalAlpha = 0.16 + 0.84 * lit;
      ctx.drawImage(word, p.x - ww / 2, (p.top + ground) / 2 - wh * 0.43, ww, wh);
    }
    ctx.restore();

    const height = clamp((p.top - u / 2 - b.y) / (H * 0.5), 0, 1);
    if (Math.abs(b.x - p.x) < p.half) shadow(b.x, u * (0.6 + height * 0.4), p.top + dip + 1, 0.5 * (1 - height));
    for (const d of dust) {
      ctx.fillStyle = `rgba(120,125,130,${d.life * 0.5})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y - 1, d.r * (1.6 - d.life * 0.6), 0, 7);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(b.x, b.y + (b.rest ? dip : 0));
    ctx.rotate(b.a);
    fill = ctx.createLinearGradient(-u / 2, -u / 2, u / 2, u / 2);
    fill.addColorStop(0, '#ffffff');
    fill.addColorStop(1, '#eceded');
    ctx.fillStyle = fill;
    box(ctx, -u / 2, -u / 2, u, u, u * 0.09);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,21,22,.09)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const logo = icon(face, () => s.paint());
    if (ready(logo)) {
      ctx.scale(Math.max(0.02, flip), 1);
      ctx.drawImage(logo, -u / 4, -u / 4, u / 2, u / 2);
    }
    ctx.restore();
  },
});

canvas.onpointerdown = (e) => {
  const [x, y] = at(canvas, e);
  if (!over(x, y, 0.62)) return;
  held = [x, y];
  b.rest = false;
  started = true;
  canvas.setPointerCapture(e.pointerId);
  s.wake();
};
canvas.onpointermove = (e) => {
  const [x, y] = at(canvas, e);
  if (!held) return void (canvas.style.cursor = over(x, y, 0.6) ? 'grab' : '');
  held = [x, Math.max(y, side() * 0.62)];
  if (still) s.wake();
};
canvas.onpointerup = canvas.onpointercancel = () => {
  if (!held) return;
  held = null;
  s.wake();
};

for (const button of buttons) {
  button.onclick = () => {
    for (const other of buttons) other.setAttribute('aria-pressed', other === button);
    next = button.dataset.i;
    started = true;
    b.rest = false;
    b.vy = -Math.sqrt(2 * GRAVITY * H * 0.2);
    b.w = still ? 0 : (Math.random() - 0.5) * 2.4;
    s.wake();
  };
}

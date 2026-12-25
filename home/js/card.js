// Support: a graphics card that gains memory, one chip at a time. Eight slots; when they are full
// the next click starts over with chips twice the size.
import { $, box, clamp, scene, still, t } from './lib.js';

const SLOTS = 8, BIGGEST = 8;
const MARK = new Path2D('M195.1 268.8 610.3 172.9A25 25 0 0 1 636.9 210.9L400.1 575.5A45 45 0 0 0 475.5 624.5L824.3 87.5A32 32 0 0 0 790.2 38.9L174.9 181.2A45 45 0 0 0 195.1 268.8Z');
const canvas = $('card'), note = $('addt');
let W = 0, H = 0, chips = [], gb = 2, glow = 0, glowSpeed = 0;

function layout() {
  const w = Math.min(W * 0.94, H * 1.72), h = w * 0.5;
  const x = (W - w) / 2, y = (H - h) / 2 - H * 0.02;
  const cx = x + w * 0.46, cy = y + h / 2, die = h * 0.36, slots = [];
  for (let i = 0; i < SLOTS / 2; i++) {
    const row = cy - h * 0.33 + i * h * 0.22;
    slots.push([cx - die * 1.42, row, false], [cx + die * 1.42, row, true]);
  }
  return { w, h, x, y, cx, cy, die, slots, chip: h * 0.17 };
}

const s = scene(canvas, {
  size(w, h) {
    [W, H] = [w, h];
  },
  enter() {
    // three chips to begin with, unless the visitor is already adding some
    [0, 1, 2].forEach((i) => (still ? add(true) : setTimeout(() => chips.length < 3 && add(true), 250 + i * 330)));
  },
  step(dt) {
    let live = false;
    for (const c of chips) {
      // z: height above the board; it drops in and bounces a little
      c.v -= 30 * dt;
      c.z += c.v * dt;
      if (c.z <= 0) {
        c.z = 0;
        if (c.v < -1.2) {
          if (!c.landed) glowSpeed += 2.6;
          c.landed = true;
          c.v *= -0.22;
        } else c.v = 0;
      }
      if (c.z > 0 || c.v) live = true;
      if (c.landed) {
        c.power = Math.min(1, c.power + dt * 1.7); // the trace to the die filling up
        if (c.power < 1) live = true;
      }
    }
    glowSpeed += (-glow * 60 - glowSpeed * 8) * dt;
    glow += glowSpeed * dt;
    return live || Math.abs(glow) + Math.abs(glowSpeed) > 0.01;
  },
  draw(ctx) {
    const { w, h, x, y, cx, cy, die, slots, chip } = layout();
    const rect = (colour, ...at) => {
      ctx.fillStyle = colour;
      box(ctx, ...at);
      ctx.fill();
    };
    // board, edge connector, bracket
    rect('rgba(8,20,40,.10)', x + 8, y + 14, w, h, 18);
    rect('#0f2347', x, y, w, h, 18);
    ctx.fillStyle = '#d9a94a';
    for (let i = 0; i < 22; i++) ctx.fillRect(x + w * 0.2 + i * w * 0.017, y + h - 2, w * 0.0115, h * 0.055);
    rect('#c3cede', x - w * 0.022, y - h * 0.05, w * 0.022, h * 1.12, 3);

    // traces from every slot to the die
    ctx.lineCap = 'round';
    slots.forEach(([sx, sy, right], i) => {
      const from = sx + chip * (right ? -0.62 : 0.62), to = cx + (right ? die / 2 : -die / 2);
      const bend = (from + to) / 2, end = cy + (sy - cy) * 0.52;
      const length = Math.abs(bend - from) * 2 + Math.abs(end - sy);
      for (const [colour, part, thick] of [['#28467c', 1, 2], ['#69e9c8', chips[i]?.power ?? 0, 2.5]]) {
        if (!part) continue;
        ctx.strokeStyle = colour;
        ctx.lineWidth = thick;
        ctx.setLineDash([length * part, length * 2]);
        ctx.beginPath();
        ctx.moveTo(from, sy);
        ctx.lineTo(bend, sy);
        ctx.lineTo(bend, end);
        ctx.lineTo(to, end);
        ctx.stroke();
      }
    });
    ctx.setLineDash([]);

    // the die, brighter with every chip
    rect('#1b3666', cx - die * 0.62, cy - die * 0.62, die * 1.24, die * 1.24, 10);
    rect(`rgba(105,233,200,${clamp(0.12 + (chips.length / SLOTS) * 0.5 + glow * 0.25, 0, 1)})`, cx - die / 2, cy - die / 2, die, die, 7);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(die * 0.00072, die * 0.00072);
    ctx.translate(-440, -360);
    ctx.strokeStyle = ctx.fillStyle = '#fff';
    ctx.lineWidth = 90;
    ctx.beginPath();
    ctx.moveTo(221, 373);
    ctx.lineTo(74, 600);
    ctx.moveTo(435, 324);
    ctx.lineTo(256, 600);
    ctx.stroke();
    ctx.fill(MARK);
    ctx.restore();

    // power stage
    for (let i = 0; i < 5; i++) {
      rect('#1b3666', x + w * 0.79, y + h * (0.14 + i * 0.15), h * 0.1, h * 0.1, 4);
      ctx.fillStyle = '#3a5a94';
      ctx.beginPath();
      ctx.arc(x + w * 0.9, y + h * (0.19 + i * 0.15), h * 0.042, 0, 7);
      ctx.fill();
    }

    ctx.strokeStyle = '#3c5c98';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    for (const [sx, sy] of slots) {
      box(ctx, sx - chip / 2, sy - chip / 2, chip, chip, 5);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    chips.forEach((c, i) => {
      const [sx, sy] = slots[i], size = chip * 1.12 * (1 + c.z * 0.5), lift = c.z * 22;
      ctx.globalAlpha = clamp(1.5 - c.z * 0.6, 0, 1);
      rect(`rgba(0,0,0,${0.35 / (1 + c.z * 2)})`, sx - size / 2 + c.z * 9, sy - size / 2 + c.z * 16 + 2, size, size, 6);
      rect('#0b1220', sx - size / 2, sy - size / 2 - lift, size, size, 6);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = `700 ${size * 0.34}px RHR`;
      ctx.fillText(`${gb}G`, sx, sy + size * 0.12 - lift);
      if (c.power > 0 && c.power < 1) {
        const ring = chip * (1.1 + c.power * 0.9);
        ctx.strokeStyle = `rgba(105,233,200,${1 - c.power})`;
        ctx.lineWidth = 2.5;
        box(ctx, sx - ring / 2, sy - ring / 2, ring, ring, 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  },
});

function tell() {
  const total = chips.length * gb;
  note.textContent = t(chips.length < SLOTS ? 'card' : gb < BIGGEST ? 'card_full' : 'card_max', { g: total });
}
function add(quiet) {
  if (chips.length === SLOTS) {
    if (gb === BIGGEST) {
      glowSpeed += 3;
      return s.wake();
    }
    gb *= 2;
    chips = [];
  }
  chips.push({ z: 1.7, v: 0, power: 0, landed: false });
  if (!quiet) tell();
  s.wake();
}
canvas.onclick = $('addb').onclick = () => add();

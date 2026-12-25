// The graphics card. Choosing an amount or a way to pay puts chips on it or takes some off; a chip
// can be picked up with the mouse, and a tap makes it jump. Same weight and bounce as the card on
// the home pages (home/js/card.js).
import { $, at, box, clamp, scene, still } from '../../home/js/lib.js';
import { SLOTS } from './format.js';

const MARK = new Path2D('M195.1 268.8 610.3 172.9A25 25 0 0 1 636.9 210.9L400.1 575.5A45 45 0 0 0 475.5 624.5L824.3 87.5A32 32 0 0 0 790.2 38.9L174.9 181.2A45 45 0 0 0 195.1 268.8Z');
const LEGS = new Path2D('M221.4 373.1 74.1 600M435.4 323.7 255.9 600');
const C = { board: '#0f2347', part: '#1b3666', line: '#28467c', ring: '#3c5c98', knob: '#3a5a94', mint: '#69e9c8', gold: '#d9a94a', dull: '#5d5a4e', chip: '#0b1220', pale: '#edf2fc', metal: '#c3cede' };
// the order slots fill up in, so the card looks balanced at every count
const ORDER = [1, 5, 2, 6, 8, 11, 9, 10, 0, 4, 3, 7];

const canvas = $('card');
let W = 0, H = 0, g = null, glow = 0, glowV = 0, dip = 0, dipV = 0, held = null, over = -1, shown = false, wanted = 0;
// z: height above the board. x, y: how far it was dragged from its slot. power: the trace to the die
const chips = Array.from({ length: SLOTS }, () => ({ on: false, here: false, z: 0, v: 0, x: 0, y: 0, vx: 0, vy: 0, power: 0, pads: 0, wait: 0, landed: false }));

function mark(ctx, x, y, size, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 830, size / 830);
  ctx.translate(-435, -350);
  ctx.strokeStyle = ctx.fillStyle = colour;
  ctx.lineWidth = 90;
  ctx.lineCap = 'round';
  ctx.stroke(LEGS);
  ctx.fill(MARK);
  ctx.restore();
}

function layout() {
  const slim = W / H > 2.5;
  const ratio = slim ? 3.9 : clamp((W * 0.955) / (H * 0.9), 1.62, 2.05);
  const h = Math.min((W * 0.955) / ratio, H * 0.9), w = h * ratio;
  const x = Math.max(h * 0.036, slim ? (W - w) / 2 : 0), y = h * 0.05 + 1;
  // without room for the power stage the die sits in the middle
  const cx = x + w * (slim ? 0.45 : ratio < 1.75 ? 0.5 : 0.415), cy = y + h / 2;
  const die = h * (slim ? 0.62 : 0.4), chip = h * (slim ? 0.31 : 0.148), slots = [], wires = [];
  const wire = (points) => {
    let length = 0;
    points.forEach(([px, py], i) => i && (length += Math.hypot(px - points[i - 1][0], py - points[i - 1][1])));
    return { points, length };
  };
  const LANES = slim ? 2 : 3, gap = h * (slim ? 0.05 : 0.018);
  // chips left and right of the die: three lanes each, bent by 45 degrees towards the die
  const side = (dir, px, py, into, bend) => {
    slots.push([px, py]);
    wires.push(Array.from({ length: LANES }, (_, k) => {
      const o = (k - (LANES - 1) / 2) * gap, to = cy + into + o * 0.8, from = px - dir * chip * 0.56, end = cx + dir * die * 0.5;
      const turn = Math.abs(py + o - to), start = from - dir * bend;
      return wire([[from, py + o], [start, py + o], [start - dir * turn, to], [end, to]]);
    }));
  };
  if (slim) {
    // two rows of three on each side
    for (const dir of [-1, 1]) for (let i = 0; i < 4; i++) {
      const col = i % 2, row = i < 2 ? -1 : 1;
      side(dir, cx + dir * (die * 0.5 + chip * (0.95 + col * 1.35)), cy + row * h * 0.23, row * h * (0.1 + col * 0.12), 0);
    }
    for (const dir of [-1, 1]) for (const row of [-1, 1]) side(dir, cx + dir * (die * 0.5 + chip * 3.65), cy + row * h * 0.23, row * h * 0.06, 0);
    // the lanes of the outer chips pass under the inner ones
  } else {
    for (const dir of [-1, 1]) for (let i = 0; i < 4; i++) side(dir, cx + dir * h * 0.565, cy + (i - 1.5) * h * 0.222, (i - 1.5) * die * 0.23, h * (i % 3 ? 0.05 : 0.02));
    for (const row of [-1, 1]) for (const dir of [-1, 1]) {
      const px = cx + dir * h * 0.115, py = cy + row * h * 0.36;
      slots.push([px, py]);
      wires.push(Array.from({ length: LANES }, (_, k) => {
        const o = (k - 1) * gap;
        return wire([[px + o, py - row * chip * 0.56], [px + o, cy + row * die * 0.5]]);
      }));
    }
  }
  return { slim, w, h, x, y, cx, cy, die, chip, slots, wires };
}

function board(ctx) {
  const { slim, w, h, x, y, cx, cy, die } = g;
  const rect = (colour, ...where) => {
    ctx.fillStyle = colour;
    box(ctx, ...where);
    ctx.fill();
  };
  const dot = (colour, px, py, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, 7);
    ctx.fill();
  };
  const u = h / 100;
  rect('rgba(8,20,40,.12)', x + 2 * u, y + 3.4 * u, w, h, 4.5 * u);
  // edge connector with its notch
  ctx.fillStyle = C.gold;
  for (let i = 0; i < 40; i++) if (i !== 9 && i !== 10) ctx.fillRect(x + w * 0.14 + i * w * 0.0128, y + h - 1, w * 0.0085, 5.4 * u);
  rect(C.board, x, y, w, h, 4.5 * u);
  rect(C.metal, x - 3.6 * u, y - 5 * u, 3.6 * u, h * 1.13, 0.8 * u);

  // mounting holes, right through the board
  for (const [px, py] of [[4.6, 6], [4.6, 94], [w / u - 5, 6], [w / u - 5, 94]]) {
    dot(C.ring, x + px * u, y + py * u, 2.5 * u);
    dot(C.pale, x + px * u, y + py * u, 1.5 * u);
  }

  // power stage at the right: chokes, capacitors, the socket
  const right = x + w, cols = slim ? 2 : 3;
  const from = slim ? cx + die * 0.5 + g.chip * 4.7 : cx + h * 0.71, room = right - 6 * u - from;
  if (room > 24 * u) {
    const rows = slim ? 3 : 6, step = (h * 0.86) / rows, size = Math.min(step * 0.66, room * 0.24);
    for (let i = 0; i < rows; i++) {
      const py = y + h * 0.07 + step * (i + 0.5);
      if (!slim && i === 5) continue; // room for the name
      for (let c = 0; c < cols - 1; c++) {
        const px = from + size * 0.6 + c * size * 1.32;
        rect(C.part, px - size / 2, py - size / 2, size, size, size * 0.14);
        rect(C.line, px - size * 0.27, py - size * 0.27, size * 0.54, size * 0.54, size * 0.1);
      }
      dot(C.knob, from + size * (cols === 3 ? 3.2 : 1.9), py, size * 0.36);
      dot(C.part, from + size * (cols === 3 ? 3.2 : 1.9), py, size * 0.2);
    }
    if (!slim) {
      const px = right - 25 * u, n = 6;
      rect('#0a1a36', px, y - 1.6 * u, 11 * u, 6 * u, 1.2 * u);
      for (let i = 0; i < n; i++) rect(C.gold, px + 1.3 * u + i * 1.5 * u, y + 0.6 * u, 0.9 * u, 1.8 * u, 0.2 * u);
      ctx.fillStyle = C.ring;
      ctx.textAlign = 'left';
      ctx.font = `700 ${5.4 * u}px RHR`;
      ctx.fillText('SC117', from, y + h * 0.905);
    }
  }
  // a few small parts next to the bracket, where the first column of chips leaves room
  if (!slim && cx - h * 0.66 - x > 20 * u) for (let i = 0; i < 5; i++) {
    const py = y + h * (0.2 + i * 0.15);
    rect(C.part, x + 4 * u, py - 2.6 * u, 7.4 * u, 5.2 * u, 0.8 * u);
    rect(C.line, x + 13.4 * u, py - 1.1 * u, 1.6 * u, 2.2 * u, 0.3 * u);
  }

  // the die, brighter with every chip
  const p = die / 2, lit = chips.reduce((sum, c) => sum + c.power, 0) / SLOTS;
  rect(C.part, cx - p, cy - p, die, die, 2 * u);
  ctx.fillStyle = C.ring;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(cx + sx * p * 0.88 - u * 0.5, cy + sy * p * 0.88 - u * 0.5, u, u);
  const core = die * 0.72;
  rect(`rgba(105,233,200,${clamp(0.14 + lit * 0.62 + glow * 0.2, 0, 1)})`, cx - core / 2, cy - core / 2, core, core, 1.6 * u);
  mark(ctx, cx, cy, core * 0.62, lit > 0.62 ? '#081428' : '#fff');
}

function trace(ctx, { points, length }, part) {
  if (part < 1) ctx.setLineDash([length * part, length * 2]);
  ctx.beginPath();
  points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.stroke();
  if (part < 1) ctx.setLineDash([]);
}

function pads(ctx, [px, py], size, colour) {
  ctx.fillStyle = colour;
  const n = 5, step = size / n;
  for (const dir of [-1, 1]) for (let i = 0; i < n; i++) ctx.fillRect(px + dir * size * 0.545 - size * 0.055, py - size / 2 + step * (i + 0.25), size * 0.11, step * 0.5);
}

const s = scene(canvas, {
  size(w, h) {
    [W, H] = [w, h];
    g = layout();
  },
  enter() {
    shown = true;
    settle();
  },
  step(dt) {
    let live = false;
    for (const c of chips) {
      if (c.wait > 0) {
        c.wait -= dt;
        live = true;
        if (c.wait > 0) continue;
        if (c.on && !c.here) Object.assign(c, { here: true, z: 1.7, v: 0, x: 0, y: 0, vx: 0, vy: 0, landed: false });
        else if (!c.on && c.here) c.v = 7.5; // pushed off the board from below
      }
      const goal = c.on && c.landed ? 1 : 0;
      if (c.power !== goal) {
        c.power = goal ? Math.min(1, c.power + dt * 1.9) : Math.max(0, c.power - dt * 5);
        live = true;
      }
      if (c.pads !== goal) {
        c.pads = goal ? Math.min(1, c.pads + dt * 6) : Math.max(0, c.pads - dt * 3);
        live = true;
      }
      if (!c.here) continue;
      if (!c.on) {
        c.z += c.v * dt;
        c.v += 6 * dt;
        if (c.z > 2.1) Object.assign(c, { here: false, landed: false, z: 0, v: 0 });
        live = true;
        continue;
      }
      // in the hand it follows the pointer on a spring, let go it swings back to its slot
      const tx = held?.chip === c ? held.x : 0, ty = held?.chip === c ? held.y : 0, up = held?.chip === c ? 0.5 : chips[over] === c && c.landed ? 0.1 : 0;
      const k = held?.chip === c ? 420 : 210, d = held?.chip === c ? 30 : 17;
      c.vx += ((tx - c.x) * k - c.vx * d) * dt;
      c.vy += ((ty - c.y) * k - c.vy * d) * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      const away = Math.hypot(c.x, c.y) > 3;
      if (up || away) {
        c.v += (((up || 0.42) - c.z) * 320 - c.v * 26) * dt;
        c.z = Math.max(0, c.z + c.v * dt);
        if (held?.chip === c || away) c.landed = false;
      } else {
        c.v -= 30 * dt;
        c.z += c.v * dt;
        if (c.z <= 0) {
          c.z = 0;
          if (c.v < -1.2) {
            if (!c.landed) {
              glowV += 2.6;
              dipV += Math.min(60, -c.v * 7);
            }
            c.v *= -0.22;
          } else c.v = 0;
          c.landed = true;
        }
      }
      if (Math.abs(c.x) + Math.abs(c.y) + Math.abs(c.vx) + Math.abs(c.vy) < 0.3 && !tx && !ty) c.x = c.y = c.vx = c.vy = 0;
      if (held?.chip === c || c.x || c.y || c.v || (c.z && Math.abs(c.z - up) + Math.abs(c.v) > 0.004)) live = true;
    }
    glowV += (-glow * 60 - glowV * 8) * dt;
    glow += glowV * dt;
    // the whole card gives a little under each chip
    dipV += (-dip * 260 - dipV * 15) * dt;
    dip += dipV * dt;
    return live || Math.abs(glow) + Math.abs(glowV) + Math.abs(dip) + Math.abs(dipV) > 0.02;
  },
  draw(ctx) {
    if (!g || W < 40) return;
    const { h, slots, wires, chip } = g;
    ctx.save();
    ctx.translate(0, dip * (h / 420));
    ctx.lineJoin = 'round';
    board(ctx);
    ctx.lineWidth = Math.max(1, h * 0.0042);
    ctx.strokeStyle = C.line;
    wires.forEach((lanes) => lanes.forEach((lane) => trace(ctx, lane, 1)));
    ctx.strokeStyle = C.mint;
    ctx.lineWidth = Math.max(1.4, h * 0.0058);
    wires.forEach((lanes, i) => chips[i].power > 0 && lanes.forEach((lane) => trace(ctx, lane, chips[i].power)));

    slots.forEach((slot, i) => {
      const [px, py] = slot;
      pads(ctx, slot, chip, C.dull);
      if (chips[i].pads) {
        ctx.globalAlpha = chips[i].pads;
        pads(ctx, slot, chip, C.gold);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = C.board;
      box(ctx, px - chip / 2, py - chip / 2, chip, chip, chip * 0.08);
      ctx.fill();
      ctx.strokeStyle = C.ring;
      ctx.lineWidth = Math.max(1, h * 0.0034);
      ctx.setLineDash([chip * 0.075, chip * 0.075]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (chips[i].landed && chips[i].power > 0 && chips[i].power < 1) {
        const ring = chip * (1.1 + chips[i].power * 0.9);
        ctx.strokeStyle = `rgba(105,233,200,${1 - chips[i].power})`;
        ctx.lineWidth = Math.max(1.5, h * 0.006);
        box(ctx, px - ring / 2, py - ring / 2, ring, ring, chip * 0.14);
        ctx.stroke();
      }
    });
    // the ones in the air last, so they pass over the others
    chips.map((c, i) => [c, slots[i]]).filter(([c]) => c.here).sort((a, b) => a[0].z - b[0].z).forEach(([c, [px, py]]) => {
      const size = chip * 1.02 * (1 + c.z * 0.42), x = px + c.x, y = py + c.y, lift = clamp(c.z * chip * 0.4, 0, Math.max(0, y - size / 2 - 2)); // never above the canvas
      ctx.globalAlpha = clamp((c.on ? 1.55 : 1.8) - c.z * (c.on ? 0.6 : 0.95), 0, 1);
      ctx.fillStyle = `rgba(3,8,18,${0.45 / (1 + c.z * 1.4)})`;
      box(ctx, x - size / 2 + c.z * chip * 0.16 + 1, y - size / 2 + c.z * chip * 0.32 + 2, size, size, size * 0.09);
      ctx.fill();
      ctx.fillStyle = C.chip;
      box(ctx, x - size / 2, y - size / 2 - lift, size, size, size * 0.09);
      ctx.fill();
      ctx.fillStyle = '#41516f';
      ctx.beginPath();
      ctx.arc(x - size * 0.34, y - size * 0.34 - lift, size * 0.045, 0, 7);
      ctx.fill();
      mark(ctx, x, y - size * 0.02 - lift, size * 0.44, '#fff');
      ctx.fillStyle = '#41516f';
      ctx.fillRect(x - size * 0.22, y + size * 0.3 - lift, size * 0.44, size * 0.035);
      ctx.globalAlpha = 1;
    });
    ctx.restore();
  },
});

// brings the chips on the card to the wanted number, a little apart so each one is felt
function settle() {
  let turn = 0;
  const list = still ? 0 : 0.075;
  ORDER.forEach((slot, i) => {
    const c = chips[slot], on = i < wanted;
    if (on === c.on) return;
    c.on = on;
    if (still) Object.assign(c, { here: on, landed: on, z: 0, v: 0, power: +on, pads: +on, wait: 0 });
    else c.wait = 0.02 + turn++ * list;
  });
  if (held && !held.chip.on) held = null;
  s.wake();
}
export function put(count) {
  wanted = clamp(count, 0, SLOTS);
  if (shown) settle();
}
// a short flash of the die, when the pointer reaches the pay button
export function flash() {
  if (still || !shown) return;
  glowV += 4;
  s.wake();
}

// ---------- picking chips up ----------
const find = ([px, py]) => {
  if (!g) return -1;
  const i = g.slots.findIndex(([sx, sy]) => Math.abs(px - sx) < g.chip * 0.62 && Math.abs(py - sy) < g.chip * 0.62);
  return i >= 0 && chips[i].on && chips[i].here ? i : -1;
};
const hover = (i) => {
  if (i === over) return;
  over = i;
  canvas.style.cursor = i < 0 ? '' : 'grab';
  s.wake();
};
canvas.addEventListener('pointerdown', (event) => {
  const where = at(canvas, event), i = find(where);
  if (still || i < 0 || event.button) return;
  if (event.pointerType !== 'mouse') {
    chips[i].v = 6.5;
    chips[i].z = 0.01;
    chips[i].landed = false;
    return s.wake();
  }
  held = { chip: chips[i], from: where, x: 0, y: 0 };
  canvas.setPointerCapture(event.pointerId);
  canvas.style.cursor = 'grabbing';
  s.wake();
});
canvas.addEventListener('pointermove', (event) => {
  if (still || event.pointerType !== 'mouse') return;
  const where = at(canvas, event);
  if (!held) return hover(find(where));
  held.x = clamp(where[0], g.chip, W - g.chip) - held.from[0];
  held.y = clamp(where[1], g.chip, H - g.chip) - held.from[1];
  s.wake();
});
const drop = () => {
  if (!held) return;
  held = null;
  canvas.style.cursor = '';
  s.wake();
};
canvas.addEventListener('pointerup', drop);
canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('pointerleave', () => hover(-1));

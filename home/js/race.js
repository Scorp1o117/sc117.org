// BenchLocal-Results: one track, the same gates for every model. The speeds are random.
import { $, scene } from './lib.js';

const RUNNERS = 5, GATES = 16;
let runners = [], started = false;
const reset = () => {
  runners = Array.from({ length: RUNNERS }, () => ({
    x: 0, v: 0,
    pace: 0.105 + Math.random() * 0.075,
    phase: Math.random() * 6,
    passed: Array(GATES).fill(0), // 0 not yet, then the ring at a gate grows from 0 to 1
  }));
};
reset();

const s = scene($('race'), {
  enter() {
    started = true;
  },
  step(dt, now) {
    if (!started) return false;
    let live = false;
    for (const r of runners) {
      if (r.x < 1) {
        const pace = r.pace * (1 + 0.35 * Math.sin(now * 0.0016 + r.phase));
        r.v += (pace - r.v) * 2.2 * dt;
        r.x = Math.min(1, r.x + r.v * dt);
        live = true;
      }
      for (let g = 0; g < GATES; g++) {
        if (!r.passed[g] && r.x >= (g + 1) / GATES - 0.001) r.passed[g] = 0.001;
        if (r.passed[g] && r.passed[g] < 1) {
          r.passed[g] = Math.min(1, r.passed[g] + dt * 2.4);
          live = true;
        }
      }
    }
    return live;
  },
  draw(ctx, W, H) {
    const left = 16, length = W - 44, gate = (g) => left + (length * (g + 1)) / GATES;
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    for (let g = 0; g < GATES; g++) ctx.fillRect(gate(g) - 0.5, H * 0.04, 1, H * 0.92);
    runners.forEach((r, i) => {
      const y = (H * (i + 0.5)) / RUNNERS;
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.fillRect(left, y - 0.5, length, 1);
      ctx.fillStyle = '#69e9c8';
      ctx.fillRect(left, y - 1.5, length * r.x, 3);
      r.passed.forEach((k, g) => {
        if (!k) return;
        ctx.beginPath();
        ctx.arc(gate(g), y, 4, 0, 7);
        ctx.fill();
        if (k === 1) return;
        ctx.strokeStyle = `rgba(105,233,200,${1 - k})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(gate(g), y, 4 + (1 - (1 - k) ** 3) * 15, 0, 7);
        ctx.stroke();
      });
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(left + length * r.x, y, 9, 0, 7);
      ctx.fill();
    });
  },
});
$('raceb').onclick = () => {
  reset();
  started = true;
  s.wake();
};

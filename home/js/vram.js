// One number, the visitor's VRAM, set by either ruler and shown by both.
import { $, clamp, data, still, t } from './lib.js';

export const FILL = 0.85; // keep in step with scripts/render-home.mjs
const inputs = [$('h'), $('v')];
const onValue = [], onKnob = [];
let touched = false, knob = 24, speed = 0, sliding = false;

// index into the ladder of the largest file that fits
export const pick = (gb) => {
  const i = data.ladder.findIndex(([, size]) => size <= gb * FILL);
  return i < 0 ? data.ladder.length - 1 : i;
};

function slide() {
  if (sliding) return;
  sliding = true;
  let last = performance.now();
  (function frame(now) {
    const dt = Math.min(0.03, (now - last) / 1000);
    last = now;
    const goal = +inputs[0].value;
    speed += ((goal - knob) * 230 - speed * 25) * dt;
    knob += speed * dt;
    if (still || Math.abs(goal - knob) + Math.abs(speed) < 0.01) {
      knob = goal;
      speed = 0;
      sliding = false;
    }
    onKnob.forEach((fn) => fn(knob));
    if (sliding) requestAnimationFrame(frame);
  })(last);
}

export function setVram(value) {
  const gb = clamp(value, 8, 32);
  for (const input of inputs) {
    input.value = gb;
    input.setAttribute('aria-valuetext', t('value', { v: gb, q: data.ladder[pick(gb)][0] }));
  }
  onValue.forEach((fn) => fn(gb));
  slide();
}
// the page moves the ruler by itself once, unless the visitor got there first
export const demo = (value) => touched || setVram(value);
export function watch(value, position) {
  onValue.push(value);
  onKnob.push(position);
}

for (const input of inputs) {
  input.addEventListener('input', () => {
    touched = true;
    setVram(+input.value);
  });
}

// "What else fits on this card": the rows are in the HTML, this lights them up.
import { $, clamp, t } from './lib.js';
import { FILL, watch } from './vram.js';

const box = $('rows'), scale = $('scale'), line = $('line'), knob = $('knob'), track = knob.parentElement;
const rows = [...box.children].map((el) => ({
  name: el.querySelector('span').textContent.trim(),
  dots: [...el.querySelectorAll('i')].map((dot) => {
    const [size, ...quant] = dot.dataset.f.split(' ');
    return { dot, size: +size, quant: quant.join(' ') };
  }),
  label: el.querySelector('em'),
  best: -1,
}));

// the label of a row names its largest file that fits, or the file being pointed at
let focus = null; // [row, index]
function label(row, index) {
  const file = row.dots[index];
  row.label.textContent = !file ? '' : focus?.[0] === row ? t('file', { g: file.size, q: file.quant }) : `${file.size} GiB`;
  if (file) {
    row.label.style.left = file.dot.style.left;
    // long labels stay inside the chart
    const half = row.label.offsetWidth / 2, x = (parseFloat(file.dot.style.left) / 100) * track.offsetWidth;
    row.label.style.left = `${clamp(x, half - (track.offsetLeft ? 24 : 0), track.offsetWidth - half)}px`;
  }
}
function point(row, index) {
  const before = focus;
  before?.[0].dots[before[1]].dot.classList.remove('on');
  focus = row ? [row, index] : null;
  if (before && before[0] !== row) label(before[0], before[0].best);
  if (!row) return;
  row.dots[index].dot.classList.add('on');
  label(row, index);
}
for (const row of rows) {
  row.dots.forEach(({ dot }, i) => {
    dot.onpointerenter = () => point(row, i);
    // a finger leaves as soon as it lifts, so its label stays until the next tap
    dot.onpointerleave = (e) => e.pointerType === 'mouse' && point(null);
  });
}

// keyboard: up and down change the model, left and right the file
box.tabIndex = 0;
const announce = () => {
  const [row, i] = focus;
  $('rowsay').textContent = `${row.name}, ${t('file', { g: row.dots[i].size, q: row.dots[i].quant })}`;
};
box.onkeydown = (e) => {
  const [dr, df] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key] ?? [];
  if (dr === undefined) return;
  e.preventDefault();
  if (!focus) point(rows[0], Math.max(0, rows[0].best));
  else {
    const row = rows[clamp(rows.indexOf(focus[0]) + dr, 0, rows.length - 1)];
    const index = dr ? Math.max(0, row.best) : focus[1] + df;
    point(row, clamp(index, 0, row.dots.length - 1));
  }
  announce();
};
box.onblur = () => point(null);

watch((gb) => {
  $('o').firstChild.data = gb;
  for (const row of rows) {
    row.best = row.dots.findLastIndex(({ size }) => size <= gb * FILL);
    row.dots.forEach(({ dot }, i) => {
      dot.classList.toggle('ok', i <= row.best);
      dot.classList.toggle('best', i === row.best);
    });
    if (focus?.[0] !== row) label(row, row.best);
  }
}, (gb) => {
  knob.style.left = `${(gb / 32) * 100}%`;
  line.style.left = `${track.offsetLeft + (gb / 32) * track.offsetWidth}px`;
});
// the line is placed in pixels, so it follows a new width
new ResizeObserver(() => {
  line.style.left = `${track.offsetLeft + (parseFloat(knob.style.left || 75) / 100) * track.offsetWidth}px`;
  for (const row of rows) label(row, focus?.[0] === row ? focus[1] : row.best);
}).observe(scale);

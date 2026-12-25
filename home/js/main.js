import { t } from './lib.js';
import { setVram } from './vram.js';
import './hero.js';
import './count.js';
import './chart.js';
import './fit.js';
import './drop.js';
import './race.js';
import './card.js';

setVram(24);

// accounts without a public link: a click copies the number
for (const button of document.querySelectorAll('.soc button')) {
  const label = button.querySelector('span'), before = label.textContent, { id } = button.dataset;
  label.setAttribute('aria-live', 'polite');
  let timer;
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(id);
      label.textContent = t('copied', { id });
    } catch {
      label.textContent = id; // no permission: at least show it
    }
    clearTimeout(timer);
    timer = setTimeout(() => (label.textContent = before), 2600);
  };
}

import { cleanUrl, changed, onLang, remember, root, t, words } from './page.js';
import { start as pay } from './pay.js';
import { start as board } from './board.js';
import { start as claim } from './claim.js';
import './why.js';

function names() {
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label', words().aria[el.dataset.label]);
  document.getElementById('kofi').title = words().aria.frame;
}
names();
onLang(names);
pay();
board();
claim();

for (const link of document.querySelectorAll('[data-set-lang]')) {
  link.addEventListener('click', (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const next = link.dataset.setLang, focused = document.activeElement === link;
    root.dataset.lang = next;
    root.lang = next === 'zh' ? 'zh-CN' : 'en';
    changed();
    remember();
    cleanUrl();
    // the link just pressed is hidden now; the one that leads back takes its place
    if (focused) document.querySelector(`nav[data-t=${next}] .lang`).focus();
  });
}

// accounts without a public link: a click copies the number (as on the home pages)
for (const button of document.querySelectorAll('.soc button')) {
  const label = button.querySelector('span'), before = label.textContent, { id } = button.dataset;
  label.setAttribute('aria-live', 'polite');
  let timer;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(id);
      label.textContent = t('copied_id', { id });
    } catch {
      label.textContent = id;
    }
    clearTimeout(timer);
    timer = setTimeout(() => (label.textContent = before), 2600);
  });
}

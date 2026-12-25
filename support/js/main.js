import { $, still } from '../../home/js/lib.js';
import { cleanUrl, changed, onLang, remember, root, t, tell, words } from './page.js';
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
    tell('lang');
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

// 117-chan, the figure that walks along the bottom edge (buddy.js). Its code and its drawings are asked for
// once the page is complete and quiet, or by the button in the footer, which also remembers the choice.
const button = $('buddy-toggle'), CHOICE = 'sc117.buddy';
let buddy = null;
const mark = (on) => (button.dataset.on = on);
function choose(value) {
  try {
    localStorage.setItem(CHOICE, value);
  } catch {}
}
async function call(hello) {
  mark(true);
  try {
    buddy ??= import(new URL(button.dataset.js, document.baseURI).href).then(({ start }) => start({
      sprite: new URL(button.dataset.sprite, document.baseURI).href,
      words: () => words().buddy,
      still,
      // put away with its own button, or stopped by a fault of its own
      gone: (error) => {
        mark(false);
        error ? console.warn('117', error) : choose('off');
      },
    }));
    const { show } = await buddy;
    if (button.dataset.on === 'true') show(hello);
  } catch (error) {
    console.warn('117', error);
    buddy = null;
    mark(false);
  }
}
button.addEventListener('click', async () => {
  if (button.dataset.on !== 'true') {
    choose('on');
    return call('again');
  }
  choose('off');
  mark(false);
  (await buddy)?.hide();
});
let choice = null;
try {
  choice = localStorage.getItem(CHOICE);
} catch {}
if (choice !== 'off') {
  const later = () => (window.requestIdleCallback ?? setTimeout)(() => button.dataset.on === 'true' || call('hello'));
  const loaded = () => setTimeout(later, 700);
  document.readyState === 'complete' ? loaded() : window.addEventListener('load', loaded);
}

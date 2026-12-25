// The page's language and its strings, shared by every part.
import { $, data } from '../../home/js/lib.js';

export const root = document.documentElement;
export const lang = () => (root.dataset.lang === 'zh' ? 'zh' : 'en');
export const t = (key, values = {}) => data.t[lang()][key].replace(/\{(\w+)\}/g, (_, k) => values[k]);
export const words = () => data.t[lang()];
export const say = (text) => ($('say').textContent = text);

const changes = [];
export const onLang = (fn) => changes.push(fn);
export const changed = () => changes.forEach((fn) => fn());

// 117-chan at the bottom edge answers to these (buddy.js). Nobody has to be listening.
export const tell = (what, detail) => document.dispatchEvent(new CustomEvent('sc117', { detail: { what, ...detail } }));

const STORE = 'sc117.support';
export function remember() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ lang: lang(), region: root.dataset.region }));
  } catch {}
}
// a choice made on the page replaces ?lang= and ?region=; anything else, such as ?from=, stays
export function cleanUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('lang');
  url.searchParams.delete('region');
  try {
    history.replaceState(null, '', url);
  } catch {}
}

// a row of tabs with one tab stop; the arrow keys move and choose
export function tabs(strip, key, choose) {
  const all = [...strip.querySelectorAll('[role=tab]')];
  const mark = (value) => all.forEach((tab, i) => {
    const on = tab.dataset[key] === value;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    if (on) strip.style.setProperty('--i', i);
  });
  strip.addEventListener('click', (event) => {
    const tab = event.target.closest('[role=tab]');
    if (tab) choose(tab.dataset[key]);
  });
  strip.addEventListener('keydown', (event) => {
    const now = all.indexOf(document.activeElement), last = all.length - 1;
    const to = { ArrowRight: now === last ? 0 : now + 1, ArrowLeft: now ? now - 1 : last, Home: 0, End: last }[event.key];
    if (now < 0 || to === undefined) return;
    event.preventDefault();
    choose(all[to].dataset[key]);
    all[to].focus();
  });
  return mark;
}

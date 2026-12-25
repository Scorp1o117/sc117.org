// Amounts, dates and links, without the page: test/support.test.mjs runs these too.

// Opens Afdian's checkout with the amount filled in (verified, see SUPPORT-PAGE.md).
export const ORDER_URL = 'https://ifdian.net/order/create?user_id=20d18af0f2c511f1be5a525400c8052f&custom_price=';
export const MIN = 1, MAX = 30000; // Afdian fills in nothing outside this
export const SLOTS = 12;

export const allowed = (v) => Number.isFinite(v) && v >= MIN && v <= MAX;
export const orderUrl = (v) => ORDER_URL + v.toFixed(2);

// what the pay button says: 5 -> ¥5, 8.8 -> ¥8.80
export const yuan = (v) => `¥${Math.abs(v - Math.round(v)) < 0.005 ? Math.round(v) : v.toFixed(2)}`;

// an amount of the list in its own currency, never converted: ¥20, $5, 10 USDC, 0.0001 BTC
export function paid(amount, currency) {
  const value = String(amount ?? '').replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  if (currency === 'CNY') return `¥${value}`;
  if (currency === 'USD') return `$${value}`;
  return `${value} ${currency}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function day(at, lang) {
  const date = new Date(at);
  if (isNaN(date)) return '';
  const y = date.getFullYear(), m = date.getMonth(), d = date.getDate();
  const two = (n) => String(n).padStart(2, '0');
  return lang === 'zh' ? `${y}-${two(m + 1)}-${two(d)}` : `${d} ${MONTHS[m]} ${y}`;
}

// How many chips an amount puts on the card. Only a picture, not a price list: every step up is a
// few times the money, and the card is full long before the highest amount.
export const chipsFor = (v) => Math.max(1, Math.min(SLOTS, Math.round(3 + 3 * Math.log(v / 5) / Math.log(4))));

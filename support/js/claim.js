// Someone who sent crypto asks for their name on the list. The Worker checks the transaction on
// chain and answers with a code; the page has a sentence for each.
import { $ } from '../../home/js/lib.js';
import { onLang, tell as report, words } from './page.js';

const open = $('claim-open'), form = $('claim-form'), result = $('claim-result'), send = $('claim-send');
let answer = null;

function tell() {
  const t = words();
  result.textContent = !answer ? '' : answer === 'ok' ? t.claimOk : (t.claimErrors[answer] ?? t.claimFailed);
  answer ? (result.dataset.state = answer === 'ok' ? 'ok' : 'bad') : delete result.dataset.state;
}
function toggle(on) {
  form.hidden = !on;
  open.setAttribute('aria-expanded', on);
  if (on) $('claim-network').focus({ preventScroll: true });
}

export function start() {
  onLang(tell);
  open.addEventListener('click', () => toggle(form.hidden));
  $('claim-ask').addEventListener('click', (event) => {
    event.preventDefault();
    $('claim').scrollIntoView({ block: 'center' });
    toggle(true);
  });
  form.addEventListener('input', () => report('write'));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.getAttribute('aria-disabled') === 'true') return;
    send.setAttribute('aria-disabled', 'true');
    answer = null;
    tell();
    try {
      const response = await fetch('/support/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          network: $('claim-network').value,
          txHash: $('claim-hash').value.trim(),
          name: $('claim-name').value,
          message: $('claim-message').value,
        }),
      });
      const body = await response.json();
      answer = response.ok && body.ok === true ? 'ok' : (body.error?.code ?? 'unknown');
      if (answer === 'ok') form.reset();
    } catch {
      answer = 'network';
    }
    tell();
    report(answer === 'ok' ? 'sent' : 'sendFailed');
    send.removeAttribute('aria-disabled');
  });
}

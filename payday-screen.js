// Slip: the paycheck is a piece of paper. The shading on each piece is its true
// share of the paycheck, and the last piece, torn off, is the instruction.
import { createFlow, formatMoney, longDate, editor, actions, resultView, wire, explainBox } from './payday-flow.js';

function showSlip() {
  const root = document.createElement('main');
  root.className = 'screen slip';
  const flow = createFlow(draw);

  const piece = ({ key, name, note, amount, held }) => `
    <li class="piece" style="--share:${(amount / flow.plan.paycheck) * 100}%">
      <button data-explain="${key}" aria-expanded="false" aria-controls="slip-${key}">
        <span class="name">${held ? `Held for ${name.toLowerCase()}` : name}${note ? ` <small>${note}</small>` : ''}</span>
        <span class="amount">${formatMoney(amount)}</span>
      </button>
      ${explainBox('slip-' + key)}
    </li>`;

  root.innerHTML = `
    <section class="paper" aria-label="Your paycheck">
      <ul>
        <li class="piece head">
          <button data-explain="paycheck" aria-expanded="false" aria-controls="slip-paycheck">
            <span class="name">Paycheck <small>${longDate(flow.plan.date)}</small></span>
            <span class="amount">${formatMoney(flow.plan.paycheck)}</span>
          </button>
          ${explainBox('slip-paycheck')}
        </li>
        ${flow.parts.map(piece).join('')}
        <li class="piece rest" hidden><div class="row"><span class="name">Not moved</span><span class="amount"></span></div></li>
      </ul>
    </section>
    <section class="last" aria-label="What to do next"></section>`;
  const last = root.querySelector('.last');

  // Whatever isn't moved stays on the paper, so the pieces still add up.
  const rest = root.querySelector('.rest');

  function draw() {
    const kept = flow.max - (flow.status === 'skipped' ? 0 : flow.amount);
    rest.hidden = kept === 0;
    rest.style.setProperty('--share', `${(kept / flow.plan.paycheck) * 100}%`);
    rest.querySelector('.amount').textContent = formatMoney(kept);

    if (flow.status === 'edit') last.innerHTML = editor(flow, { before: '<span class="words">Move</span>', after: '<span class="words">to starter savings</span>' });
    else if (flow.status === 'ask') last.innerHTML = `
      <h1 tabindex="-1"><span class="words">Move</span>
        <button class="big" data-explain="left" aria-expanded="false" aria-controls="slip-left">${formatMoney(flow.amount)}</button>
        <span class="words">to starter savings</span></h1>
      ${explainBox('slip-left')}
      <p class="why">${flow.why()}</p>${actions}`;
    else last.innerHTML = resultView(flow);
  }

  draw();
  wire(root, flow);
  document.body.append(root);
}

showSlip();

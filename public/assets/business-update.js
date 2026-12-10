/* A labelled scripted example. No AI, storage, network or real business action. */
(() => {
  const select = document.getElementById('example-update');
  const result = document.getElementById('example-result');
  const effect = document.getElementById('example-effect');
  if (!select || !result) return;
  const examples = {
    delayed: 'The expected payment is after the supplier date. Confirm the timing and review your options before relying on it.',
    unknown: 'The payment date is unknown. Ask for a current estimate and review the supplier commitment without assuming this invoice will cover it.',
    original: 'The recorded dates are two days apart. Check whether the customer still expects to pay on 14 Dec. An unchanged record does not confirm payment.',
  };
  const effects = {
    delayed: 'Only the expected date changes in this demonstration. No message, payment or business record is sent or saved.',
    unknown: 'The old promise is treated as uncertain; no new date is invented. No message, payment or business record is sent or saved.',
    original: 'No new update was supplied. The original record stays visible, without being presented as newly confirmed. Nothing is sent or saved.',
  };
  select.addEventListener('change', () => { result.textContent = examples[select.value] || examples.unknown; if (effect) effect.textContent = effects[select.value] || effects.unknown; });
})();

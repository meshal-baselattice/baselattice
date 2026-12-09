/* Extra-work calculator on the fit-out sample plan. Nothing typed here is saved or sent. */
(() => {
const $ = id => document.getElementById(id);
const money = new Intl.NumberFormat('en-AE', { maximumFractionDigits: 0 });
const projectValue = $('project-value');
if (projectValue) {
const extraWork = $('extra-work');
function calculate() {
  const value = projectValue.valueAsNumber;
  const percent = Number(extraWork.value);
  $('extra-percent').textContent = `${percent}%`;
  extraWork.setAttribute('aria-valuetext', `${percent} percent`);
  extraWork.style.setProperty('--range-progress', `${((percent - 1) / 19) * 100}%`);
  const valid = Number.isFinite(value) && projectValue.validity.valid;
  projectValue.setAttribute('aria-invalid', String(!valid));
  if (!valid) {
    $('revenue-exposed').textContent = '—';
    $('result-context').textContent = 'Enter a project value between AED 1,000 and AED 100,000,000.';
    return;
  }
  $('revenue-exposed').innerHTML = `<small>AED</small> ${money.format(value * percent / 100)}`;
  $('result-context').textContent = `${money.format(value)} × ${percent}% in extra work`;
}
projectValue.addEventListener('input', calculate);
extraWork.addEventListener('input', calculate);
calculate();
}
})();

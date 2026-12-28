/* Homepage examples stay local: no entered business figures are stored or sent. */
const $ = id => document.getElementById(id);
const menuToggle = $('menu-toggle');
const mobileNav = $('mobile-nav');
/* Phone menu: a panel that slides in from the left over a blurred page. It moves out of the
   header first, because the header's blur would otherwise hold it inside the header. */
document.body.append(mobileNav);
const scrim = document.createElement('div');
scrim.className = 'nav-scrim';
document.body.append(scrim);
function setMenu(open) {
  mobileNav.hidden = !open;
  document.documentElement.classList.toggle('nav-open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  if (open) mobileNav.querySelector('.mn-close')?.focus({ preventScroll: true, focusVisible: false });
}
const closeMenu = () => setMenu(false);
menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
mobileNav.querySelector('.mn-close')?.addEventListener('click', () => { closeMenu(); menuToggle.focus(); });
mobileNav.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !mobileNav.hidden) { closeMenu(); menuToggle.focus(); }
});
document.addEventListener('click', event => { if (!event.target.closest('.site-header, #mobile-nav')) closeMenu(); });
matchMedia('(min-width: 1024px)').addEventListener('change', event => { if (event.matches) closeMenu(); });

const previews = {
  margin: {
    metrics: [['Changes agreed', '<small>AED</small> 18,000', 'Priced before work begins'], ['Awaiting approval', '<small>AED</small> 6,000', 'Your next opportunity'], ['Changes to price', '2', 'Ready for team follow-up']],
    chart: 'Value of changes agreed', unit: 'AED, cumulative', axis: ['18k', '12k', '6k'], points: [116, 91, 60, 17],
    title: 'Illustrative cumulative value of changes agreed',
    description: 'Week 1: AED 2,000. Week 2: AED 6,000. Week 3: AED 11,000. Week 4: AED 18,000. These are sample figures.',
    action: ['Agree the price. Then start the work.', 'Project manager · Before work begins', 'Protect profit'],
  },
  cash: {
    metrics: [['Collected', '<small>AED</small> 45,000', 'Across the sample project'], ['Due at handover', '<small>AED</small> 15,000', 'Prepare the final invoice'], ['Payment terms', '7 <small>days</small>', 'An agreed follow-up date']],
    chart: 'Payments received', unit: 'AED, cumulative', axis: ['45k', '30k', '15k'], points: [104, 79, 79, 17],
    title: 'Illustrative cumulative payments received',
    description: 'Week 1: AED 10,000. Week 2: AED 20,000. Week 3: AED 20,000. Week 4: AED 45,000. These are sample figures.',
    action: ['Make handover a payment milestone.', 'Accounts · Confirm the amount and due date', 'Move cash'],
  },
  team: {
    metrics: [['Actions completed', '12 <small>/ 15</small>', 'Everyone knows their next step'], ['Need follow-up', '3', 'With a named owner'], ['Next review', 'Friday', 'Check progress together']],
    chart: 'Team actions completed', unit: 'Actions, cumulative', axis: ['12', '8', '4'], points: [110, 91, 54, 17],
    title: 'Illustrative cumulative team actions completed',
    description: 'Week 1: 2 actions. Week 2: 4 actions. Week 3: 8 actions. Week 4: 12 actions. These are sample figures.',
    action: ['A clear owner. A clear deadline.', 'Site lead · Review the outstanding changes', 'Team clarity'],
  },
};
const previewTabs = [...document.querySelectorAll('[data-preview]')];
function showPreview(tab) {
  const data = previews[tab.dataset.preview];
  previewTabs.forEach(button => {
    const selected = button === tab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  $('preview-panel').setAttribute('aria-labelledby', tab.id);
  data.metrics.forEach(([label, value, note], index) => {
    $(`metric-label-${index + 1}`).textContent = label;
    $(`metric-value-${index + 1}`).innerHTML = value; // Static local example strings, never user input.
    $(`metric-note-${index + 1}`).textContent = note;
  });
  $('chart-title').textContent = data.chart;
  $('chart-unit').textContent = data.unit;
  $('chart-accessible-title').textContent = data.title;
  $('chart-accessible-desc').textContent = data.description;
  ['axis-top', 'axis-mid', 'axis-low'].forEach((id, index) => { $(id).textContent = data.axis[index]; });
  const line = data.points.map((y, index) => `${index ? 'L' : 'M'}${38 + index * 128} ${y}`).join(' ');
  $('chart-line').setAttribute('d', line);
  $('chart-area').setAttribute('d', `${line}V128H38Z`);
  [...$('chart-points').children].forEach((point, index) => point.setAttribute('cy', data.points[index]));
  $('action-title').textContent = data.action[0];
  $('action-description').textContent = data.action[1];
  $('action-tag').textContent = data.action[2];
}
previewTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => showPreview(tab));
  tab.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % previewTabs.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + previewTabs.length) % previewTabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = previewTabs.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    showPreview(previewTabs[next]);
    previewTabs[next].focus();
  });
});

// The extra-work calculator now lives on the sample page (calc.js).

if ('IntersectionObserver' in window && $('mobile-start')) {
  // Pages whose hero has its own button: the bar waits until that button scrolls away (phones too).
  const heroActions = document.querySelector('.bz-actions') || document.querySelector('.hero2-actions');
  const heroHasButton = !!document.querySelector('.bz-actions');
  let heroVisible = true;
  let footerVisible = false;
  const stickyStart = $('mobile-start');
  // Phones: the bar is the page's one call to action, shown from the first screen (the hero has no button).
  const phone = matchMedia('(max-width: 639px)');
  // The cookie choice may lie over the hero's button on a short screen: the bar then shows, with the choice above it.
  const covered = () => {
    const box = document.getElementById('bl-consent'), button = heroActions?.querySelector('.btn');
    return !!box && !!button && phone.matches && button.getBoundingClientRect().bottom > innerHeight - 20 - box.offsetHeight;
  };
  const updateStickyStart = () => {
    stickyStart.hidden = (heroVisible && !covered() && (heroHasButton || !phone.matches)) || footerVisible || !mobileNav.hidden;
    document.documentElement.style.setProperty('--bl-start-bar', stickyStart.hidden ? '0px' : `${stickyStart.offsetHeight}px`);
  };
  document.addEventListener('bl-consent', updateStickyStart);
  addEventListener('resize', updateStickyStart);
  addEventListener('scroll', () => { if (document.getElementById('bl-consent')) updateStickyStart(); }, { passive: true });
  phone.addEventListener('change', updateStickyStart);
  const heroObserver = new IntersectionObserver(entries => {
    heroVisible = entries[0].isIntersecting;
    updateStickyStart();
  }, { threshold: 0 });
  if (heroActions) heroObserver.observe(heroActions);
  const footerObserver = new IntersectionObserver(entries => {
    footerVisible = entries[0].isIntersecting;
    updateStickyStart();
  }, { threshold: 0 });
  const closing = document.querySelector('.closing-section, .bz-closing');
  if (closing) footerObserver.observe(closing);
  updateStickyStart();
  new MutationObserver(updateStickyStart).observe(mobileNav, { attributes: true, attributeFilter: ['hidden'] });
}



// Tracker: compare "Without a plan" and "With BaseLattice". Auto-plays until the visitor takes over.
(() => {
  const card = document.querySelector('.tracker[data-mode]');
  if (!card) return;
  const btns = [...card.querySelectorAll('.tk-switch button')];
  const stats = [...card.querySelectorAll('.tracker-stats dd')];
  const set = mode => {
    if (card.dataset.mode === mode) return;
    card.dataset.mode = mode;
    card.classList.remove('replay'); void card.offsetWidth; if (mode === 'with') card.classList.add('replay');
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    stats.forEach(d => { d.textContent = d.dataset[mode]; d.className = mode === 'with' ? 'ok' : 'bad'; });
  };
  let timer = 0;
  const stop = () => { clearInterval(timer); timer = 0; };
  btns.forEach(b => b.addEventListener('click', () => { stop(); set(b.dataset.mode); }));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setTimeout(() => {
    if (!timer && card.dataset.stopped) return;
    timer = setInterval(() => set(card.dataset.mode === 'with' ? 'without' : 'with'), 4500);
  }, 4200);
  card.addEventListener('pointerenter', () => { card.dataset.stopped = '1'; stop(); });
  card.addEventListener('focusin', () => { card.dataset.stopped = '1'; stop(); });
})();

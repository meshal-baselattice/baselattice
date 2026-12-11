/* Style the character's name without changing the surrounding copy or form data.
   A complete text run stays together so the Page text editor can still match it. */
(() => {
  const RUN = '[data-rodo-word-run]';
  const SKIP = 'script,style,noscript,template,input,textarea,select,option,code,pre,svg,math,[contenteditable]:not([contenteditable="false"]),[data-rodo-font-skip]';
  const DATA = '.ws-ai-say.me,.ws-ai-file,.ws-top-business,.ws-table tbody,.ws-ai-review dd,.ws-ai-act>.t';
  const rendered = new WeakMap();

  function excluded(parent) {
    if (!parent || parent.closest(SKIP) || parent.closest(DATA)) return true;
    const message = parent.closest('.ws-ai-say.ai');
    // Keep recorded conversation content plain; the speaker name and controls are UI.
    return Boolean(message && !parent.closest('.rd-who,button,[role="status"]'));
  }

  function words(value) {
    const found = [];
    for (const match of value.matchAll(/\brodo\b/gi)) {
      const before = value[match.index - 1] || '', after = value[match.index + match[0].length] || '';
      if (/[\p{L}\p{N}_]/u.test(before + after)) continue;
      const lead = value.slice(0, match.index).match(/\S*$/)?.[0] || '';
      const tail = value.slice(match.index + match[0].length).match(/^\S*/)?.[0] || '';
      const token = lead + match[0] + tail;
      if (/^(?:[a-z][a-z\d+.-]*:|www\.|\/)|@/i.test(token)) continue;
      found.push(match);
    }
    return found;
  }

  function decorateRun(run) {
    if (!run?.matches?.(RUN)) return;
    const value = run.textContent, previous = rendered.get(run);
    if (previous?.value === value && previous.nodes.length === run.childNodes.length && previous.nodes.every((node, index) => node === run.childNodes[index])) return;
    const fragment = document.createDocumentFragment();
    let at = 0;
    for (const match of words(value)) {
      if (match.index > at) fragment.append(document.createTextNode(value.slice(at, match.index)));
      // Neutral inline tags avoid existing component rules that style every span.
      const name = document.createElement('rodo-word');
      name.className = 'rodo-word erica-one-regular'; name.textContent = match[0];
      fragment.append(name); at = match.index + match[0].length;
    }
    if (at < value.length || !fragment.childNodes.length) fragment.append(document.createTextNode(value.slice(at)));
    run.replaceChildren(fragment);
    rendered.set(run, { value, nodes: [...run.childNodes] });
  }

  function decorateText(node) {
    const parent = node.parentElement;
    if (excluded(parent) || parent.closest(RUN) || !words(node.nodeValue).length) return;
    const run = document.createElement('rodo-text');
    run.setAttribute('data-rodo-word-run', ''); run.textContent = node.nodeValue;
    // Synchronous transfer preserves the original/applied copy in shared/text.js.
    document.dispatchEvent(new CustomEvent('rodo:word-run', { detail: { source: node, run } }));
    node.replaceWith(run); decorateRun(run);
  }

  function refresh(root = document.body) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { decorateText(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    if (root.matches?.(RUN)) { decorateRun(root); return; }
    if (root.nodeType === Node.ELEMENT_NODE && excluded(root)) return;
    const nodes = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: node => excluded(node.parentElement) || node.parentElement.closest(RUN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    nodes.forEach(decorateText);
  }

  window.RodoBrand = { refresh, decorateRun };
  const start = () => {
    refresh();
    new MutationObserver(list => {
      const pending = new Set();
      for (const change of list) {
        const parent = change.target.nodeType === Node.TEXT_NODE ? change.target.parentElement : change.target;
        const run = parent?.closest?.(RUN);
        if (run) { pending.add(run); continue; }
        if (change.type === 'characterData') pending.add(change.target);
        else change.addedNodes.forEach(node => pending.add(node));
      }
      pending.forEach(refresh);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();

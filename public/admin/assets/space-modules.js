/* The admin's own modules, drawn from their config (docs/module-config/SPEC.md: modules are data).
   One generic screen for all of them: a list of records with the list fields as columns, a search,
   and a sheet to add or edit a record with one input per field kind. Nothing here knows any one module.
   admin.js turns each visible module into a space with window.ADMIN_MODULE_SPACE(module).
   Server: /api/admin/modules in server/admin-rodo.js. */
(() => {
  const S = {};   // per module: { records, error, q }
  const st = key => S[key] ||= { records: null, error: null, q: '' };
  const show = (f, v) => v == null || v === '' ? '' : f.type === 'yesno' ? (v ? 'Yes' : 'No') : f.type === 'money' ? `$${Number(v).toFixed(2)}` : String(v);

  function input(c, f, v) {
    const id = `mf-${f.key}`, req = f.required ? ' required' : '', val = v == null ? '' : c.esc(v);
    const label = `<label for="${id}">${c.esc(f.label)}${f.required ? '' : ' <span class="sub">(optional)</span>'}</label>`;
    const help = f.help ? `<p class="sub mf-help">${c.esc(f.help)}</p>` : '';
    switch (f.type) {
      case 'longtext': return `<div class="field">${label}<textarea id="${id}" name="${f.key}" rows="4" maxlength="5000"${req}>${val}</textarea>${help}</div>`;
      case 'select': return `<div class="field">${label}<select id="${id}" name="${f.key}"${req}><option value="">Choose…</option>${f.options.map(o => `<option${o === v ? ' selected' : ''}>${c.esc(o)}</option>`).join('')}</select>${help}</div>`;
      case 'yesno': return `<div class="field mf-check"><label><input type="checkbox" name="${f.key}"${v ? ' checked' : ''}> ${c.esc(f.label)}</label>${help}</div>`;
      default: {
        const type = { number: 'number', money: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' }[f.type] || 'text';
        const step = f.type === 'money' ? ' step="0.01" inputmode="decimal"' : f.type === 'number' ? ' step="any"' : '';
        return `<div class="field">${label}<input id="${id}" name="${f.key}" type="${type}"${step} value="${val}" maxlength="${f.type === 'url' ? 500 : 200}"${req}>${help}</div>`;
      }
    }
  }
  function valuesOf(form, m) {
    const out = {};
    for (const f of m.item.fields) {
      const el = form.elements[f.key];
      if (!el) continue;
      if (f.type === 'yesno') out[f.key] = el.checked;
      else if (['number', 'money'].includes(f.type)) out[f.key] = el.value === '' ? null : Number(el.value);
      else out[f.key] = el.value.trim() === '' ? null : el.value.trim();
    }
    return out;
  }

  /* The module's document (SPEC block "document"): its template filled from one record, on a clean
     printable page with the BaseLattice logo. The browser saves it as PDF; nothing goes through the
     server. Template: "# " title, "## " heading, blank lines between paragraphs, {{field_key}},
     {{business}}, {{today}}. */
  function printDoc(c, m, values) {
    const doc = m.item.document;
    const fill = t => c.esc(t).replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (_, k) => {
      if (k === 'business') return 'BaseLattice';
      if (k === 'today') return new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
      const f = m.item.fields.find(x => x.key === k);
      return f ? c.esc(show(f, values[f.key])) : '';
    });
    const body = doc.template.split(/\n{2,}/).map(b => b.trim()).filter(Boolean).map(b =>
      b.startsWith('## ') ? `<h2>${fill(b.slice(3))}</h2>` : b.startsWith('# ') ? `<h1>${fill(b.slice(2))}</h1>` : `<p>${fill(b).replace(/\n/g, '<br>')}</p>`).join('');
    const w = window.open('', '_blank');
    if (!w) { c.notice('Allow pop-ups for this site to make the PDF.', 'error'); return; }
    w.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${c.esc(doc.name)}</title>
      <style>@page{margin:18mm}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#111;max-width:720px;margin:32px auto;padding:0 20px}
      .logo{height:40px;margin-bottom:32px}h1{font-size:26px;margin:0 0 18px;color:${doc.color || '#000'}}h2{font-size:17px;margin:26px 0 8px;color:${doc.color || '#000'}}p{margin:0 0 12px}
      .bar{position:sticky;top:0;display:flex;gap:10px;justify-content:flex-end;padding:10px 0;background:#fff}.bar button{font:inherit;padding:8px 16px;border-radius:999px;border:1px solid #111;background:#111;color:#fff;cursor:pointer}
      @media print{.bar{display:none}body{margin:0}}</style></head>
      <body><div class="bar"><button onclick="print()">Save as PDF</button></div><img class="logo" src="${location.origin}/admin/assets/bl-wordmark.webp" alt="BaseLattice">${body}</body></html>`);
    w.document.close();
  }

  async function load(c, m) {
    const s = st(m.key);
    try { s.records = (await c.api(`/api/admin/modules/${encodeURIComponent(m.key)}/records`)).records; s.error = null; }
    catch (e) { s.error = e.message; }
    paint(c, m);
  }
  function listHtml(c, m) {
    const s = st(m.key);
    if (s.error) return `<p class="msg err">Could not load: ${c.esc(s.error)}</p>`;
    if (!s.records) return '<p class="sub">Loading…</p>';
    const cols = m.item.fields.filter(f => f.list).slice(0, 5);
    const title = m.item.fields.find(f => f.key === m.item.title) || m.item.fields[0];
    const q = s.q.toLowerCase();
    const rows = s.records.filter(r => !q || JSON.stringify(r.values).toLowerCase().includes(q));
    if (!s.records.length) return `<div class="md-empty"><p>${c.esc(m.item.empty || `No ${m.item.plural.toLowerCase()} yet.`)}</p><button class="btn" type="button" data-md-add>${c.esc(m.item.add)}</button></div>`;
    return `<p class="sub">${rows.length} of ${s.records.length} ${c.esc(m.item.plural.toLowerCase())}</p>
      <div class="md-list">${rows.map(r => `<button type="button" class="md-row" data-md-open="${c.esc(r.id)}"><b>${c.esc(show(title, r.values[title.key]) || 'Untitled')}</b>
        <span class="md-cells">${cols.filter(f => f.key !== title.key).map(f => show(f, r.values[f.key]) ? `<span><small>${c.esc(f.label)}</small>${c.esc(show(f, r.values[f.key]))}</span>` : '').join('')}</span></button>`).join('') || '<p class="sub">Nothing matches.</p>'}</div>`;
  }
  function paint(c, m) { const n = c.$('md-body'); if (n) { n.innerHTML = listHtml(c, m); bind(c, m); } }

  function openRecord(c, m, record, trigger) {
    const s = st(m.key), editing = !!record;
    const dlg = c.openDialog(`<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(editing ? m.item.name : m.item.add)}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <form id="md-form" class="md-form">${m.item.fields.map(f => input(c, f, record?.values[f.key])).join('')}
        <div class="adm-actions"><button class="btn" type="submit">${editing ? 'Save' : 'Add'}</button>${editing && m.item.document ? `<button class="btn ghost" type="button" id="md-doc">${c.esc(m.item.document.name)} PDF</button>` : ''}${editing ? '<button class="linkbtn" type="button" id="md-del">Delete</button>' : ''}</div></form>`, trigger);
    const form = dlg.querySelector('#md-form');
    form.querySelector('input, textarea, select')?.focus();
    form.addEventListener('submit', e => {
      e.preventDefault();
      c.action(`md-save-${m.key}`, form, async () => {
        const url = `/api/admin/modules/${encodeURIComponent(m.key)}/records${editing ? `/${encodeURIComponent(record.id)}` : ''}`;
        const r = await c.api(url, { values: valuesOf(form, m) });
        s.records = editing ? s.records.map(x => (x.id === r.record.id ? r.record : x)) : [r.record, ...s.records];
        c.closeDialog(); paint(c, m);
      }, editing ? 'Saved.' : `${m.item.name} added.`);
    });
    // Made from what is in the form now, so an edit shows before it is saved.
    dlg.querySelector('#md-doc')?.addEventListener('click', () => printDoc(c, m, { ...record.values, ...valuesOf(form, m) }));
    dlg.querySelector('#md-del')?.addEventListener('click', e => {
      if (!confirm(`Delete this ${m.item.name.toLowerCase()}? This cannot be undone.`)) return;
      c.action(`md-del-${record.id}`, e.currentTarget, async () => {
        await c.api(`/api/admin/modules/${encodeURIComponent(m.key)}/records/${encodeURIComponent(record.id)}`, {}, 'DELETE');
        s.records = s.records.filter(x => x.id !== record.id);
        c.closeDialog(); paint(c, m);
      }, 'Deleted.');
    });
  }
  function bind(c, m) {
    const s = st(m.key);
    c.$('dash').querySelectorAll('[data-md-add]').forEach(b => b.onclick = () => openRecord(c, m, null, b));
    c.$('dash').querySelectorAll('[data-md-open]').forEach(b => b.onclick = () => openRecord(c, m, s.records.find(r => r.id === b.dataset.mdOpen), b));
  }

  window.ADMIN_MODULE_SPACE = m => ({
    key: `m-${m.key}`, label: m.name, icon: m.icon, order: 30, module: true,
    render: c => `<div class="md-head"><div><h1 class="adm-h1">${c.esc(m.name)}</h1>${m.purpose ? `<p class="sub">${c.esc(m.purpose)}</p>` : ''}</div><button class="btn" type="button" data-md-add>${c.esc(m.item.add)}</button></div>
      <div class="field md-search"><label class="sr" for="md-q">Search</label><input id="md-q" type="search" placeholder="Search ${c.esc(m.item.plural.toLowerCase())}" value="${c.esc(st(m.key).q)}"></div>
      <div id="md-body">${listHtml(c, m)}</div>
      <p class="md-foot sub">Made with BaseLattice. <button class="linkbtn" type="button" id="md-hide">Hide this module</button> (its records are kept).</p>`,
    mount: c => {
      c.$('md-q').addEventListener('input', e => { st(m.key).q = e.target.value; paint(c, m); });
      c.$('md-hide').addEventListener('click', e => {
        if (!confirm(`Hide ${m.name} from your menu? Its records are kept, and you can show it again from More.`)) return;
        c.action(`md-hide-${m.key}`, e.currentTarget, async () => { await c.api(`/api/admin/modules/${encodeURIComponent(m.key)}/hide`, { hidden: true }); location.hash = `#${c.home()}`; await c.refreshModules(); }, `${m.name} is hidden. Show it again from More.`);
      });
      bind(c, m);
      load(c, m);
    },
  });
})();

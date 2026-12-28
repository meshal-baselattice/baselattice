/* Reads a spreadsheet in the browser: an Excel (.xlsx) sheet or CSV text becomes CSV text, whole rows only.
   Used by Rodo's chat and the import (assistant.js) and by the onboarding interview (onboard.js). */
window.BLSheet = (() => {
  const csvCell = v => (/[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const colIndex = ref => [...ref.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), files = {};
    let end = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('bad zip');
    let off = dv.getUint32(end + 16, true);
    for (let n = dv.getUint16(end + 10, true); n > 0 && dv.getUint32(off, true) === 0x02014b50; n--) {
      const nlen = dv.getUint16(off + 28, true), name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nlen));
      files[name] = { method: dv.getUint16(off + 10, true), size: dv.getUint32(off + 20, true), at: dv.getUint32(off + 42, true) };
      off += 46 + nlen + dv.getUint16(off + 30, true) + dv.getUint16(off + 32, true);
    }
    return async name => {
      const f = files[name]; if (!f) return null;
      const start = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true), data = u8.subarray(start, start + f.size);
      if (f.method === 0) return new TextDecoder().decode(data);
      const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return new TextDecoder().decode(out);
    };
  }
  async function xlsxToCsv(buf) {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open Excel files. Save the sheet as CSV and attach that.');
    const read = await unzip(buf), xml = s => new DOMParser().parseFromString(s, 'application/xml');
    const shared = [];
    const ss = await read('xl/sharedStrings.xml');
    if (ss) for (const si of xml(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map(t => t.textContent).join(''));
    let sheet = null;
    for (let i = 1; i <= 30 && !sheet; i++) sheet = await read(`xl/worksheets/sheet${i}.xml`);
    if (!sheet) throw new Error('We could not find a sheet in that file.');
    const rows = [], sourceRows = [...xml(sheet).getElementsByTagName('row')];
    let cut = false, total = 0;
    for (const row of sourceRows) {
      // Past what is read, rows are only counted, so the owner and Rodo hear the file's true size (B13).
      if (rows.length >= 2000) { if (row.getElementsByTagName('v').length || row.getElementsByTagName('t').length) total++; continue; }
      const cells = [];
      for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        const val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v;
        const col = colIndex((c.getAttribute('r') || '').replace(/\d+/g, ''));
        cells[col >= 0 ? col : cells.length] = val;
      }
      if (cells.some(v => String(v ?? '').trim())) { rows.push(Array.from(cells, v => csvCell(v ?? '')).join(',')); total++; }
    }
    const workbook = await read('xl/workbook.xml');
    if (total > rows.length || (workbook && xml(workbook).getElementsByTagName('sheet').length > 1)) cut = true;
    return { ...fitRows(rows.join('\n'), cut), rows: Math.max(0, total - 1) };
  }
  /* A whole row at a time, so Rodo never reads half a row; kept = the data rows that fit (the first row is the headings). */
  function fitRows(all, cut = false) {
    let text = all;
    if (text.length > 40000) { const end = text.lastIndexOf('\n', 40000); text = text.slice(0, end > 0 ? end : 40000); cut = true; }
    return { text, cut, kept: Math.max(0, text.split(/\r?\n/).filter(l => l.trim()).length - 1) };
  }
  return { csvCell, xlsxToCsv, fitRows };
})();

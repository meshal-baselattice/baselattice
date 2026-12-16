/* Builds the light business look for the interview (/onboard) and pilot (/pilot) pages.
   It reads the stylesheets each page loads, keeps only the declarations that set a colour,
   turns dark greys light and light greys dark, and writes one file that loads last:
     public/app/assets/onboard-light.css   (from onboard.html's stylesheets)
     public/app/assets/pilot-light.css     (from pilot.html's stylesheets)
   Brand touches (burgundy buttons, the new logo) are in public/app/assets/app-brand.css.
   Run again after changing colours in any of those stylesheets:
     node tools/make-light-css.mjs */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
const hex2 = n => n.toString(16).padStart(2, '0');
// Non-grey colours made for a dark page: mint accents become burgundy, dark green panels a soft
// burgundy tint, bright warning colours their darker light-page versions.
const COLOR = { ff453a: 'c62828', ff3b30: 'c62828', ff5a4e: 'c62828', ff8a80: 'c62828', ff9d8a: 'c62828', e5735f: 'c62828',
  '30d158': '1e8e3e', '34c759': '1e8e3e', '34c779': '1e8e3e', '34d399': '059669', ffd60a: 'b26a00', ff9f0a: 'b26a00', e6b450: 'b26a00', eab27f: 'b26a00',
  '9cbdb7': '800020', '9ed8cc': '800020', b3d0ca: '800020', '9fd3c9': '800020', '8fb8b0': '800020', '55c597': '800020', '3fb68b': '800020', '8fc7bd': '800020',
  '0f1f19': 'f5e9ed', '0b1513': 'f5e9ed', '04140b': 'f5e9ed', '1f3d27': 'f5e9ed', '2d3638': 'f6f4f0',
  '23463a': 'ecd6de', '3d6e5c': 'ecd6de', '2f5f3b': 'ecd6de', '5a2420': 'fdecea', '3a1d18': 'fdecea', '2a0705': 'fdecea' };
const RGB = { '156,189,183': '128,0,32', '158,216,204': '128,0,32', '160,214,204': '128,0,32', '48,209,88': '30,142,62', '255,157,138': '198,40,40', '236,178,130': '178,106,0' };
const isGrey = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) <= 8;
// Dark surfaces become white or a soft grey; light text becomes charcoal.
const mapGrey = v => (v >= 0x60 ? Math.round(0x18 + (255 - v) * 0.9) : v <= 10 ? 255 : Math.round(255 - v * 0.75));

function mapValue(val) {
  let n = 0;
  val = val.replace(/#([0-9a-fA-F]{3,8})\b/g, (m, h) => {
    if (![3, 4, 6, 8].includes(h.length)) return m;
    const full = (h.length <= 4 ? [...h].map(c => c + c).join('') : h).toLowerCase();
    const rgb = full.slice(0, 6), al = full.slice(6);
    if (COLOR[rgb]) { n++; return '#' + COLOR[rgb] + al; }
    const r = parseInt(rgb.slice(0, 2), 16), g = parseInt(rgb.slice(2, 4), 16), b = parseInt(rgb.slice(4, 6), 16);
    if (!isGrey(r, g, b)) return m;
    if (rgb === '000000' && al) return m;           // shadows stay
    n++; return '#' + hex2(mapGrey(Math.round((r + g + b) / 3))).repeat(3) + al;
  });
  val = val.replace(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*([,/]\s*[\d.]+%?\s*)?\)/g, (m, r, g, b, a) => {
    r = +r; g = +g; b = +b;
    const key = `${r},${g},${b}`;
    if (RGB[key]) { n++; return `rgba(${RGB[key]},${a ? a.replace(/^[,/]\s*/, '').trim() : '1'})`; }
    if (!isGrey(r, g, b)) return m;
    if (r + g + b === 0 && a) return m;             // shadows stay
    const v = mapGrey(Math.round((r + g + b) / 3)); n++;
    const alpha = a ? a.replace(/^[,/]\s*/, '').trim() : '1';
    return `rgba(${v},${v},${v},${alpha})`;
  });
  val = val.replace(/rgba\(0,\s*0,\s*0,\s*([\d.]+)\)/g, (m, a) => { if (+a <= .2) return m; n++; return `rgba(0,0,0,${(+a * .22).toFixed(3)})`; });
  val = val.replace(/(^|[\s,(])(white|black)(?=$|[\s,);!])/gi, (m, pre, w) => { n++; return pre + (w.toLowerCase() === 'white' ? '#181818' : '#ffffff'); });
  return n ? val : null;
}

// A small CSS reader: rules, @media/@supports/@container blocks; @keyframes and @font-face are skipped.
function strip(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }
function parse(css, i = 0, out = []) {
  while (i < css.length) {
    const open = css.indexOf('{', i), close = css.indexOf('}', i);
    if (close !== -1 && (open === -1 || close < open)) return { out, i: close + 1 };
    if (open === -1) break;
    const head = css.slice(i, open).trim();
    if (/^@(media|supports|container|layer)\b/.test(head)) {
      const r = parse(css, open + 1);
      out.push({ at: head, rules: r.out }); i = r.i; continue;
    }
    // find the matching close for a plain block
    let depth = 1, j = open + 1;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    if (!/^@/.test(head)) out.push({ sel: head, body: css.slice(open + 1, j - 1) });
    i = j;
  }
  return { out, i };
}
const COLOUR_PROP = /(^--)|color|background|border|outline|shadow|fill|stroke|caret|accent|text-decoration/i;
function decls(body) {
  const res = []; let cur = '', depth = 0;
  for (const ch of body) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ';' && !depth) { res.push(cur); cur = ''; } else cur += ch; }
  if (cur.trim()) res.push(cur);
  return res.map(d => d.trim()).filter(Boolean);
}
// Keep every rule off the workspace (body.ws-mode): it has its own dark/light setting.
const BODY_CLASS = /^\.(onboarding-page|interview-page|pilot-page|access-page|invite-mode)\b/;
function splitTop(sel) { const out = []; let cur = '', d = 0; for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()).filter(Boolean); }
function scope(sel) {
  return splitTop(sel).map(x => {
    if (/^(:root|html)\b/.test(x)) return x.replace(/^(:root|html)/, "$1:not(:has(body.ws-mode))");
    if (/^body\b/.test(x)) return x.replace(/^body/, 'body:not(.ws-mode)');
    if (BODY_CLASS.test(x)) return 'body:not(.ws-mode)' + x;
    return 'body:not(.ws-mode) ' + x;
  }).join(',');
}
function emit(nodes, indent = '') {
  let s = '';
  for (const n of nodes) {
    if (n.at && /print|prefers-color-scheme/.test(n.at)) continue;
    if (n.at) { const inner = emit(n.rules, indent + '  '); if (inner) s += `${indent}${n.at}{\n${inner}${indent}}\n`; continue; }
    if (/(^|[\s,>+~(])\.ws\b|\.ws-|data-theme/.test(n.sel)) continue;   // the workspace has its own dark/light setting
    const kept = [];
    for (const d of decls(n.body)) {
      const k = d.indexOf(':'); if (k < 0) continue;
      const prop = d.slice(0, k).trim(), val = d.slice(k + 1).trim();
      if (!COLOUR_PROP.test(prop)) continue;
      if (prop === 'color-scheme') continue;
      const m = mapValue(val); if (m) kept.push(`${prop}:${m}`);
    }
    if (kept.length) s += `${indent}${scope(n.sel.replace(/\s+/g, ' '))}{${kept.join(';')}}\n`;
  }
  return s;
}

function build(page, outName) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const files = [...html.matchAll(/<link rel="stylesheet" href="\/app\/assets\/([^"]+\.css)">/g)].map(m => m[1])
    .filter(f => !/-light\.css$|app-brand\.css$/.test(f));
  let out = `/* Generated by tools/make-light-css.mjs from ${page}'s stylesheets: do not edit by hand. */\n`;
  for (const f of files) {
    let p = path.join(ROOT, 'app/assets', f);
    if (!fs.existsSync(p)) p = path.join(ROOT, 'shared', f);
    if (!fs.existsSync(p)) { console.warn('missing', f); continue; }
    const body = emit(parse(strip(fs.readFileSync(p, 'utf8'))).out);
    if (body) out += `/* ${f} */\n${body}`;
  }
  fs.writeFileSync(path.join(ROOT, 'app/assets', outName), out);
  console.log(outName, out.length, 'bytes from', files.length, 'files');
}
build('onboard.html', 'onboard-light.css');
build('pilot.html', 'pilot-light.css');

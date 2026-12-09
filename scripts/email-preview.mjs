/* Writes every email to a folder and opens a preview page: npm run email:preview
   Shows each one at desktop and phone width. Nothing is sent. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { renderInvite, renderRequestReceived } from '../server/mail.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baselattice-email-'));
fs.mkdirSync(path.join(dir, 'assets'));
fs.copyFileSync(path.join(ROOT, 'public/assets/logo-white.png'), path.join(dir, 'assets/logo-white.png'));
const site = 'https://baselattice.com';
const local = html => html.replaceAll(`${site}/assets/`, 'assets/');
const expiresAt = new Date(Date.now() + 30 * 864e5).toISOString();
const link = `${site}/start.html?code=K7QM-4XPA`;
const emails = [
  ['friends', 'Friends and family invite', renderInvite({ theme: 'friends', name: 'Sam', business: 'Sam Trading', code: 'K7QM-4XPA', link, expiresAt })],
  ['request', 'Approved request invite', renderInvite({ theme: 'request', name: 'Aisha', business: 'Noor Interiors', code: 'K7QM-4XPA', link, expiresAt })],
  ['received', 'Request received', renderRequestReceived({ name: 'Aisha', business: 'Noor Interiors', site })],
];
for (const [id, , e] of emails) fs.writeFileSync(path.join(dir, `${id}.html`), local(e.html));
fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>BaseLattice emails</title>
<body style="margin:0;background:#1a1a1a;font:14px -apple-system,sans-serif;color:#ddd;padding:24px">
${emails.map(([id, label, e]) => `<h2 style="font-weight:600;margin:28px 0 4px">${label}</h2><p style="margin:0 0 12px;color:#999">Subject: <b style="color:#fff">${e.subject}</b></p>
<div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start">
<iframe src="${id}.html" style="width:680px;height:900px;border:1px solid #333;border-radius:8px;background:#000"></iframe>
<iframe src="${id}.html" style="width:375px;height:900px;border:1px solid #333;border-radius:24px;background:#000"></iframe></div>`).join('')}</body>`);
const index = path.join(dir, 'index.html');
console.log(`Preview: ${index}`);
if (process.platform === 'darwin') execFile('open', [index]);

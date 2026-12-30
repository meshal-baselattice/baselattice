/* Render customer email previews without loading .env or sending mail.
   npm run email:preview
   npm run email:preview -- --output docs/email-review/2026-12-11 --no-open */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const usage = 'Usage: npm run email:preview -- [--output <directory>] [--no-open]';
let output;
let open = true;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--no-open') open = false;
  else if (args[i] === '--output' && args[i + 1] && !args[i + 1].startsWith('--') && !output) output = args[++i];
  else if (args[i] === '--help') { console.log(usage); process.exit(0); }
  else { console.error(`Invalid or incomplete option: ${args[i]}\n${usage}`); process.exit(1); }
}

// config.js skips its .env loader on Lambda. Set this before importing mail.js,
// and explicitly disable mail even when the calling shell has SES credentials.
process.env.AWS_LAMBDA_FUNCTION_NAME = 'baselattice-email-preview';
process.env.MAIL_FROM = '';
const { renderInvite, renderRequestReceived, renderPilotAccess, mailEnabled } = await import('../server/mail.js');
if (mailEnabled) throw new Error('Email previews require outgoing mail to be disabled.');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = output ? path.resolve(output) : fs.mkdtempSync(path.join(os.tmpdir(), 'baselattice-email-'));
fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
for (const logo of ['bl-email-orbitron.png', 'bl-email-orbitron-dark.png']) fs.copyFileSync(path.join(ROOT, 'public/assets', logo), path.join(dir, 'assets', logo));

const site = 'https://baselattice.com';
const reviewDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }).format(new Date());
const local = html => html.replaceAll(`${site}/assets/`, 'assets/');
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const expiresAt = new Date(Date.now() + 30 * 864e5).toISOString();
const link = `${site}/start?code=DEMO-ONLY`;
const variants = [
  ['received', 'Request received', renderRequestReceived({ name: 'Aisha', business: 'Noor Interiors', site })],
  ['request', 'Approved request invite', renderInvite({ theme: 'request', name: 'Aisha', business: 'Noor Interiors', code: 'DEMO-ONLY', link, expiresAt, site })],
  ['friends', 'Friends and family invite', renderInvite({ theme: 'friends', name: 'Sam', business: 'Sam Trading', code: 'DEMO-ONLY', link, expiresAt, site })],
  ['call', 'After a call invite', renderInvite({ theme: 'call', name: 'Sam', business: 'Sam Trading', code: 'DEMO-ONLY', link, expiresAt, site })],
  ['access', 'Workspace sign-in link', renderPilotAccess({ name: 'Aisha', business: 'Noor Interiors', link: `${site}/pilot?token=demo-preview-not-a-live-token`, expiresAt: new Date(Date.now() + 5 * 60e3).toISOString(), site })],
];
const emails = variants.map(([id, label, email]) => ({
  id, label, subject: email.subject, preheader: email.preheader || '', text: email.text,
  htmlFile: `${id}.html`, textFile: `${id}.txt`,
}));
for (let i = 0; i < variants.length; i++) {
  fs.writeFileSync(path.join(dir, emails[i].htmlFile), local(variants[i][2].html));
  fs.writeFileSync(path.join(dir, emails[i].textFile), `${emails[i].text}\n`);
}
fs.writeFileSync(path.join(dir, 'emails.json'), `${JSON.stringify(emails, null, 2)}\n`);

fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BaseLattice customer email review</title>
<style>
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#151515;color:#dedede;font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}a{color:#b8e0d7;text-underline-offset:3px}a:focus-visible{outline:2px solid #b8e0d7;outline-offset:5px}.skip{position:absolute;left:16px;top:-80px;padding:10px;background:#000}.skip:focus{top:10px}.page{max-width:1190px;margin:auto;padding:40px 28px 64px}h1,h2,h3{color:#fff;line-height:1.25}h1{font-size:34px;letter-spacing:-.035em;margin:0 0 16px}h2{font-size:24px;margin:0 0 16px}h3{font-size:16px;margin:0 0 10px}p{margin:0 0 16px}.kicker{color:#a4bfb9;font-size:12px;letter-spacing:.1em;text-transform:uppercase}.intro{max-width:830px}.muted{color:#adadad}.jump{display:flex;flex-wrap:wrap;gap:10px 20px;margin:24px 0 32px}.audit{padding:24px;background:#1c1c1c;border:1px solid #363636;border-radius:12px;margin-bottom:36px}.table-scroll{overflow:auto}table{border-collapse:collapse;width:100%;min-width:660px;margin:4px 0 20px;text-align:left}th,td{padding:12px 14px;border-bottom:1px solid #393939;vertical-align:top}th{color:#fff;font-size:13px}td{font-size:14px}.email{scroll-margin-top:24px;margin-top:44px;border-top:1px solid #393939;padding-top:28px}.email-meta{margin:0 0 18px}.email-meta div{display:grid;grid-template-columns:90px 1fr;gap:10px;margin:6px 0}.email-meta dt{color:#999}.email-meta dd{margin:0;overflow-wrap:anywhere}.downloads{display:flex;flex-wrap:wrap;gap:10px 20px;margin-bottom:24px}.frames{display:grid;grid-template-columns:minmax(0,680px) 375px;gap:24px;align-items:start}.frame{min-width:0;margin:0}.frame figcaption{color:#bdbdbd;font-size:13px;margin-bottom:10px}.screen-scroll{max-width:100%;overflow:auto;border:1px solid #444;border-radius:8px;background:#000}.screen-scroll.phone{border-radius:22px}iframe{display:block;border:0;height:1000px;background:#000}.desktop iframe{width:680px}.phone iframe{width:375px}.closing{margin:40px 0 0;font-size:13px;color:#aaa}@media(max-width:1140px){.frames{grid-template-columns:minmax(0,1fr)}.frame{max-width:682px}.frame.mobile{max-width:377px}}@media(max-width:600px){.page{padding:28px 16px 40px}h1{font-size:28px}h2{font-size:22px}.audit{padding:18px}.email-meta div{grid-template-columns:1fr;gap:0}.frames{gap:24px}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style></head><body>
<a class="skip" href="#email-previews">Skip to email previews</a>
<main class="page">
<header class="intro"><p class="kicker">BaseLattice · Customer email review · ${esc(reviewDate)}</p>
<h1>Clearer emails for every customer step.</h1>
<p>Four customer email versions, reviewed for clear outcomes, relevant next steps and accurate access instructions. These previews use fictional names and inactive example codes and links. Generating this review does not send email.</p>
<p class="muted">The three internal notifications for access requests, data imports and AI credit requests are outside this customer copy review.</p></header>
<nav class="jump" aria-label="Email versions">${emails.map(email => `<a href="#${email.id}">${esc(email.label)}</a>`).join('')}<a href="emails.json">Download copy data</a></nav>
<section class="audit" aria-labelledby="review-title"><h2 id="review-title">What the copy changes address</h2>
<div class="table-scroll"><table><thead><tr><th scope="col">Customer step</th><th scope="col">Copy improvement</th><th scope="col">Proposed success signal</th></tr></thead><tbody>
<tr><th scope="row">Request received</th><td>Confirm receipt; explain that an invitation follows if approved, without an unsupported response-time promise.</td><td>Track review delay and requests for clarification.</td></tr>
<tr><th scope="row">Approved invitation</th><td>Explain the useful outcome, how to start and when the invitation expires.</td><td>Invitation redemption, first answer and plan approval.</td></tr>
<tr><th scope="row">Friends and family</th><td>Keep a personal welcome; explain what to try and invite specific feedback.</td><td>Invitation redemption, first answer and useful feedback.</td></tr>
<tr><th scope="row">Workspace access</th><td>Use sign-in wording that fits repeat visits; make the one-use link and its expiry clear.</td><td>Successful workspace sign-in.</td></tr>
</tbody></table></div>
<p>Measure each stage against the previous copy using a recorded template version and comparable customer groups. These are proposed measures: no campaign-attributed performance report was inspected, and no conversion rates or uplift are claimed.</p>
<p class="muted">The application’s <code>sent: true</code> means SES accepted the send request. AWS distinguishes Send from Delivery, which means the recipient mail server accepted the message; neither proves inbox placement. <a href="https://docs.aws.amazon.com/ses/latest/dg/monitor-using-event-publishing.html">AWS SES event definitions</a>. Privacy features also limit open tracking, so assess customer actions as the primary outcomes. <a href="https://www.apple.com/legal/privacy/data/en/mail-privacy-protection/">Apple Mail Privacy Protection</a>.</p>
<p class="muted">Future opportunities: customers currently receive no email notice for a declined access request, a data import request or an AI credit request. Any new notices would need explicit send triggers and copy suited to the outcome. This review adds no automations.</p>
<p class="muted" style="margin-bottom:0">Review both the HTML and plain-text copy below. Each email is shown at 680px desktop width and 375px phone width. On narrower screens, scroll the preview horizontally to preserve the simulated width.</p></section>
<div id="email-previews">${emails.map(email => `<article class="email" id="${email.id}" aria-labelledby="${email.id}-title">
<h2 id="${email.id}-title">${esc(email.label)}</h2>
<dl class="email-meta"><div><dt>Subject</dt><dd>${esc(email.subject)}</dd></div><div><dt>Preheader</dt><dd>${esc(email.preheader)}</dd></div></dl>
<div class="downloads"><a href="${email.htmlFile}">Open full email</a><a href="${email.textFile}">Read plain text</a></div>
<div class="frames"><figure class="frame"><figcaption>Desktop · 680px</figcaption><div class="screen-scroll desktop"><iframe src="${email.htmlFile}" title="${esc(email.label)} — desktop preview" loading="lazy"></iframe></div></figure>
<figure class="frame mobile"><figcaption>Phone · 375px</figcaption><div class="screen-scroll phone"><iframe src="${email.htmlFile}" title="${esc(email.label)} — phone preview" loading="lazy"></iframe></div></figure></div></article>`).join('')}</div>
<p class="closing">Local copy review. Preview links are examples; use the live service to request a valid invitation or sign-in link.</p>
</main></body></html>`);

const index = path.join(dir, 'index.html');
console.log(`Preview: ${index}`);
if (open && process.platform === 'darwin') execFile('open', [index], error => {
  if (error) console.error(`Could not open preview automatically: ${error.message}`);
});

// Email through Amazon SES. If mail is not configured, nothing is sent and the
// site keeps working: the admin page still shows each code to copy by hand.
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { config } from './config.js';

const m = config.mail;
// On Lambda the function's own role sends mail; elsewhere AWS keys are needed.
export const mailEnabled = Boolean(m.from && m.region && (process.env.AWS_LAMBDA_FUNCTION_NAME || (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY)));
const client = mailEnabled ? new SESv2Client({ region: m.region }) : null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SITE = () => config.publicUrl || 'https://baselattice.com';

/* Brand: black, white type, Geist, one green "ready" signal, a white button. Built with tables
   and inline styles so it looks the same in Gmail, Outlook and Apple Mail. */
const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const P = 'margin:0 0 16px;font-size:15px;line-height:1.7;color:#b3b3b3';

function wrap({ title, eyebrow, preheader, body, site = SITE() }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>:root{color-scheme:dark}body{margin:0!important;padding:0!important;background:#000000}a{color:#ffffff}
@media (max-width:600px){.pad{padding:28px 22px!important}.h1{font-size:24px!important}.code{font-size:24px!important}}</style></head>
<body style="margin:0;padding:0;background:#000000;font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#000000">${esc(preheader || '')}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000000"><tr><td align="center" style="padding:36px 14px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 6px 26px"><a href="${esc(site)}" style="text-decoration:none"><img src="${esc(site)}/assets/logo-white.png" width="120" height="30" alt="BaseLattice, strategy &amp; research" style="display:block;border:0;width:120px;height:auto"></a></td></tr>
<tr><td class="pad" style="background:#0a0a0a;border:1px solid #222222;border-radius:14px;padding:38px 34px">
${eyebrow ? `<p style="margin:0 0 14px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">${esc(eyebrow)}</p>` : ''}
<h1 class="h1" style="margin:0 0 20px;font-family:${FONT};font-size:28px;line-height:1.2;letter-spacing:-.02em;font-weight:600;color:#ffffff">${esc(title)}</h1>
${body}
</td></tr>
<tr><td style="padding:26px 6px 0;font-size:12px;line-height:1.7;color:#6b6b6b">
<p style="margin:0 0 6px">We don’t sell your business information. Our privacy notice explains how it is used and the choices you have. Contact <a href="mailto:hello@baselattice.com" style="color:#aaaaaa">hello@baselattice.com</a>.</p>
<p style="margin:0;font-family:${MONO};font-size:11px;letter-spacing:.04em">BASELATTICE · STRATEGY &amp; RESEARCH · <a href="${esc(site)}" style="color:#8a8a8a;text-decoration:none">${esc(site.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table></td></tr></table></body></html>`;
}

function codeBlock(code, link, until) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626;border-radius:12px">
<tr><td style="padding:20px 22px">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#30d158;margin-right:8px;vertical-align:1px"></span>Your code · ready</p>
<p class="code" style="margin:0 0 18px;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.12em;font-weight:500;color:#ffffff">${esc(code)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:#ffffff">
<a href="${esc(link)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:10px">Start my plan &rarr;</a></td></tr></table>
<p style="margin:16px 0 0;font-family:${MONO};font-size:11px;letter-spacing:.04em;color:#6b6b6b">SAVES AS YOU GO · VALID UNTIL ${esc(until.toUpperCase())}</p>
</td></tr></table>`;
}

async function send({ to, subject, text, html, replyTo }) {
  if (!mailEnabled) return { sent: false, reason: 'Email is not set up.' };
  try {
    await client.send(new SendEmailCommand({
      FromEmailAddress: m.from,
      Destination: { ToAddresses: [to] },
      ReplyToAddresses: replyTo ? [replyTo] : m.replyTo ? [m.replyTo] : undefined,
      Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: text, Charset: 'UTF-8' }, Html: { Data: html, Charset: 'UTF-8' } } } },
    }));
    return { sent: true };
  } catch (e) {
    console.error('[mail] send failed:', e.name, e.message);
    return { sent: false, reason: e.message };
  }
}

/* Invite emails. theme "request": someone asked for a code and we approved it.
   theme "friends": a personal invite to friends and family supporting us as a startup. */
export const INVITE_THEMES = ['request', 'friends'];

export function renderInvite({ name, business, code, link, expiresAt, theme = 'request', site }) {
  const until = new Date(expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const hi = name ? `Hi ${name},` : 'Hello,';
  site ||= (() => { try { return new URL(link).origin; } catch { return SITE(); } })();

  if (theme === 'friends') {
    const title = 'Your invitation is ready.';
    const text = `${hi}

Thank you for helping shape BaseLattice.

Tell Rodo what your business offers, why customers choose you and what you want to improve. Your sent answers are saved, so you can pause and return.

Your code: ${code}
Start here: ${link}

Your feedback will help shape what comes next.

The code works once and is valid until ${until}.

BaseLattice`;
    const html = wrap({ site, title, eyebrow: 'Your invitation', preheader: 'Start your plan with Rodo. Thank you for helping shape BaseLattice.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thank you for helping shape BaseLattice.</p>
<p style="${P};margin-bottom:8px">Tell Rodo what your business offers, why customers choose you and what you want to improve. Your sent answers are saved, so you can pause and return.</p>
${codeBlock(code, link, until)}
<p style="${P};margin:0;color:#ffffff">Your feedback will help shape what comes next.</p>
<p style="margin:6px 0 0;font-size:14px;color:#8a8a8a">BaseLattice</p>` });
    return { subject: 'Your invite to BaseLattice', text, html };
  }

  const title = 'You’re invited to BaseLattice.';
  const text = `${hi}

Your invitation for ${business || 'your business'} is ready. Use the code below to start your plan.

Your code: ${code}
Start here: ${link}

Tell Rodo what your business offers, why customers choose you and what you want to improve. Your sent answers are saved, so you can pause and return.

The code works once and is valid until ${until}.

BaseLattice`;
  const html = wrap({ site, title, eyebrow: 'Your invitation', preheader: `Your code for ${business || 'your business'} is inside.`, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P};margin-bottom:8px">Your invitation for <b style="color:#ffffff;font-weight:600">${esc(business || 'your business')}</b> is ready. Use the code below to start your plan.</p>
${codeBlock(code, link, until)}
<p style="margin:0 0 8px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">Before you start</p>
<p style="${P};margin:0">Tell Rodo what your business offers, why customers choose you and what you want to improve. Your sent answers are saved, so you can pause and return.</p>` });
  return { subject: 'Your BaseLattice invitation code', text, html };
}
export const sendInvite = ({ to, ...rest }) => send({ to, ...renderInvite(rest) });

export function renderRequestReceived({ name, business, site = SITE() }) {
  const hi = name ? `Hi ${name},` : 'Hello,';
  const text = `${hi}

We’ll review your request for ${business} and email you about access. If approved, the email will include a code and a link to start your plan.

Think about what customers value and what you want to improve. Examples from your work and rough numbers are enough to begin.

BaseLattice`;
  const html = wrap({ site, title: 'Request received.', eyebrow: 'Free early access', preheader: 'We’ll review your request and email you about access.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">We’ll review your request for <b style="color:#ffffff;font-weight:600">${esc(business)}</b> and email you about access. If approved, the email will include a code and a link to start your plan.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;border-top:1px solid #222222"><tr><td style="padding-top:20px">
<p style="margin:0 0 8px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">While you wait</p>
<p style="${P};margin:0">Think about what customers value and what you want to improve. Examples from your work and rough numbers are enough to begin.</p></td></tr></table>` });
  return { subject: 'We have your BaseLattice request', text, html };
}
export const sendRequestReceived = ({ to, ...rest }) => send({ to, ...renderRequestReceived(rest) });

/* A pilot access link signs the owner in once; expiring it never deletes pilot progress. */
export function renderPilotAccess({ name, business, link, expiresAt, site = SITE() }) {
  const hi = name ? `Hi ${name},` : 'Hello,';
  const expiry = new Date(expiresAt);
  const until = Number.isFinite(expiry.getTime())
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(expiry) + ' UAE time'
    : 'a short time after this link was created';
  const title = 'Your workspace is ready.';
  const text = `${hi}

Your workspace for ${business || 'your business'} is ready. Your tasks, roles and measures are prepared.

Open your workspace: ${link}

This sign-in link works once and expires at ${until}. Your workspace stays saved. Set a password in Settings to sign in without a link.

Add a live project and your starting figures to put your plan to work. Keep this link private: it gives access to your workspace.

BaseLattice`;
  const html = wrap({ site, title, eyebrow: 'Your next step', preheader: 'Your owner workspace is ready. The sign-in link works once.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Your workspace for <b style="color:#ffffff;font-weight:600">${esc(business || 'your business')}</b> is ready. Your tasks, roles and measures are prepared.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626;border-radius:12px"><tr><td style="padding:22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:8px">Open my workspace</a></td></tr></table>
<p style="margin:16px 0 0;font-family:${MONO};font-size:11px;line-height:1.7;letter-spacing:.04em;color:#a3a3a3">ONE USE · EXPIRES AT ${esc(until.toUpperCase())}</p>
</td></tr></table>
<p style="${P}">This sign-in link works once and expires at ${esc(until)}. Your workspace stays saved. Set a password in Settings to sign in without a link.</p>
<p style="${P};margin-bottom:0">Add a live project and your starting figures to put your plan to work. Keep this link private: it gives access to your workspace.</p>` });
  return { subject: 'Your BaseLattice workspace is ready', text, html };
}
export const sendPilotAccess = ({ to, ...rest }) => send({ to, ...renderPilotAccess(rest) });

export function notifyAdminOfImport(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `Email: ${r.email || '-'}`, `Data is in: ${r.systems || '-'}`, `What to move: ${r.what || '-'}`, `Size: ${r.size || '-'}`, `Details: ${r.details || '-'}`];
  const text = `New data import request.\n\n${lines.join('\n')}\n\nReview it: ${base}/admin`;
  const html = wrap({ site: base, title: `Import request: ${r.business || 'a workspace'}`, eyebrow: 'Admin', preheader: r.systems || 'Data import', body: `
<p style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0"><a href="${esc(base)}/admin" style="color:#ffffff">Open the admin page</a></p>` });
  return send({ to: m.adminTo, subject: `Import request: ${r.business || 'a workspace'}`, text, html, ...(r.email ? { replyTo: r.email } : {}) });
}
export function notifyAdminOfRequest(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Name: ${r.name}`, `Email: ${r.email}`, `Business: ${r.business}`, `Type: ${r.sector || '-'}`, `Requesting: ${r.offer === 'pilot' ? 'free plan and interest in guided support' : 'free plan and workspace'}`, `Note: ${r.note || '-'}`];
  const text = `New access request.\n\n${lines.join('\n')}\n\nReview it: ${base}/admin`;
  const html = wrap({ site: base, title: `New request: ${r.business}`, eyebrow: 'Admin', preheader: `${r.name} · ${r.sector || ''}`, body: `
<p style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0"><a href="${esc(base)}/admin" style="color:#ffffff">Open the admin page</a> <span style="color:#8a8a8a">to send a code or decline.</span></p>` });
  return send({ to: m.adminTo, subject: `New request: ${r.business}`, text, html, replyTo: r.email });
}

export function notifyAdminOfCredits(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `Email: ${r.email || '-'}`, `Assistant messages used: ${r.used ?? '-'}`];
  const text = `A workspace owner requested more AI credits.\n\n${lines.join('\n')}\n\nAdd credits: ${base}/admin#pilots`;
  const html = wrap({ site: base, title: `AI credit request: ${r.business || 'a workspace'}`, eyebrow: 'Admin', preheader: 'Credit request', body: `
<p style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0"><a href="${esc(base)}/admin#pilots" style="color:#ffffff">Open workspaces in admin</a></p>` });
  return send({ to: m.adminTo, subject: `AI credit request: ${r.business || 'a workspace'}`, text, html });
}

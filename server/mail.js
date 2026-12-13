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
<tr><td class="pad" style="background:#0a0a0a;border:1px solid #222222;padding:38px 34px">
${eyebrow ? `<p style="margin:0 0 14px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">${esc(eyebrow)}</p>` : ''}
<h1 class="h1" style="margin:0 0 20px;font-family:${FONT};font-size:28px;line-height:1.2;letter-spacing:-.02em;font-weight:600;color:#ffffff">${esc(title)}</h1>
${body}
</td></tr>
<tr><td style="padding:26px 6px 0;font-size:12px;line-height:1.7;color:#6b6b6b">
<p style="margin:0 0 6px">We don’t sell your business information. Our privacy notice explains how it is used and the choices you have. Contact <a href="mailto:hello@baselattice.com" style="color:#aaaaaa">hello@baselattice.com</a>.</p>
<p style="margin:0;font-family:${MONO};font-size:11px;letter-spacing:.04em">BASELATTICE · STRATEGY &amp; RESEARCH · <a href="${esc(site)}" style="color:#8a8a8a;text-decoration:none">${esc(site.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table></td></tr></table></body></html>`;
}

const RODO = '#9cbdb7'; // Rodo's name colour on the website
const rodo = `<b style="color:${RODO};font-weight:600">Rodo</b>`;
// "meshal" -> "Meshal" for the greeting; the stored name is left as typed.
const firstName = name => { const f = String(name || '').trim().split(/\s+/)[0] || ''; return f ? f.charAt(0).toUpperCase() + f.slice(1) : ''; };

function codeBlock(code, link, until, button = 'Start chatting with Rodo') {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626">
<tr><td style="padding:20px 22px">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">Your invite code</p>
<p class="code" style="margin:0 0 18px;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.12em;font-weight:500;color:#ffffff">${esc(code)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#ffffff">
<a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">${esc(button)} &rarr;</a></td></tr></table>
<p style="margin:16px 0 0;font-size:12.5px;line-height:1.6;color:#8a8a8a">The button signs you in with the code. It works once and is valid until ${esc(until)}.</p>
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
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const biz = business || 'your business';
  site ||= (() => { try { return new URL(link).origin; } catch { return SITE(); } })();
  const how = 'We’ll start with an easy chat: what you sell, who buys from you and how a normal order runs. Type or talk, whichever suits you. Everything saves as you go, so you can stop and come back any time.';

  if (theme === 'friends') {
    const title = first ? `You’re in, ${first}.` : 'You’re in.';
    const text = `${hi}

Thanks for trying Rodo this early. It means a lot.

${how}

Your code: ${code}
Start here: ${link}
It works once and is valid until ${until}.

Tell us honestly what works and what doesn’t. Just reply to this email.

See you inside,
Rodo and the BaseLattice team`;
    const html = wrap({ site, title, preheader: 'Your invite code is inside. Thanks for trying Rodo early.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thanks for trying ${rodo} this early. It means a lot.</p>
<p style="${P};margin-bottom:8px">${esc(how)}</p>
${codeBlock(code, link, until)}
<p style="${P}">Tell us honestly what works and what doesn’t. Just reply to this email.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#ffffff">See you inside,<br><span style="color:#8a8a8a">${rodo} and the BaseLattice team</span></p>` });
    return { subject: 'You’re in: your Rodo invite', text, html };
  }

  const title = first ? `You’re in, ${first}.` : 'You’re in.';
  const text = `${hi}

Good news: your request for ${biz} is approved, and Rodo is ready for you.

${how}

Your code: ${code}
Start here: ${link}
It works once and is valid until ${until}.

Questions? Just reply to this email.

See you inside,
Rodo and the BaseLattice team`;
  const html = wrap({ site, title, preheader: `Your request for ${biz} is approved. Your invite code is inside.`, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Good news: your request for <b style="color:#ffffff;font-weight:600">${esc(biz)}</b> is approved, and ${rodo} is ready for you.</p>
<p style="${P};margin-bottom:8px">${esc(how)}</p>
${codeBlock(code, link, until)}
<p style="${P}">Questions? Just reply to this email.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#ffffff">See you inside,<br><span style="color:#8a8a8a">${rodo} and the BaseLattice team</span></p>` });
  return { subject: 'You’re in: your Rodo invite', text, html };
}
export const sendInvite = ({ to, ...rest }) => send({ to, ...renderInvite(rest) });

export function renderRequestReceived({ name, business, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const text = `${hi}

Thanks for asking about Rodo. We’ve got your request for ${business}.

We read every request ourselves. As soon as yours is approved, you’ll get an email with your invite code and a link to start.

Nothing to prepare. When you start, Rodo will ask about your business in plain words, and a rough idea of how things run day to day is plenty.

Rodo and the BaseLattice team`;
  const html = wrap({ site, title: 'Your request is in.', preheader: 'We read every request ourselves and will email you soon.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thanks for asking about ${rodo}. We’ve got your request for <b style="color:#ffffff;font-weight:600">${esc(business)}</b>.</p>
<p style="${P}">We read every request ourselves. As soon as yours is approved, you’ll get an email with your invite code and a link to start.</p>
<p style="${P}">Nothing to prepare. When you start, ${rodo} will ask about your business in plain words, and a rough idea of how things run day to day is plenty.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#8a8a8a">${rodo} and the BaseLattice team</p>` });
  return { subject: 'Got it: your Rodo request is in', text, html };
}
export const sendRequestReceived = ({ to, ...rest }) => send({ to, ...renderRequestReceived(rest) });

/* A pilot access link signs the owner in once; expiring it never deletes pilot progress. */
export function renderPilotAccess({ name, business, link, expiresAt, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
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
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626"><tr><td style="padding:22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">Open my workspace &rarr;</a></td></tr></table>
<p style="margin:16px 0 0;font-family:${MONO};font-size:11px;line-height:1.7;letter-spacing:.04em;color:#a3a3a3">ONE USE · EXPIRES AT ${esc(until.toUpperCase())}</p>
</td></tr></table>
<p style="${P}">This sign-in link works once and expires at ${esc(until)}. Your workspace stays saved. Set a password in Settings to sign in without a link.</p>
<p style="${P};margin-bottom:0">Add a live project and your starting figures to put your plan to work. Keep this link private: it gives access to your workspace.</p>` });
  return { subject: 'Your BaseLattice workspace is ready', text, html };
}
export const sendPilotAccess = ({ to, ...rest }) => send({ to, ...renderPilotAccess(rest) });

/* Sent when the first draft of the plan is written, to owners who set a sign-in while they waited. */
export function renderPlanReady({ name, business, link, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const title = 'Your plan is ready.';
  const text = `${hi}

Rodo has written the plan for ${business || 'your business'}. Have a look, check what he understood, and confirm it to open your workspace.

Review my plan: ${link}

Sign in with the email and password you chose while the plan was being written.

BaseLattice`;
  const html = wrap({ site, title, eyebrow: 'Your plan', preheader: 'Rodo has written your plan. Sign in to review it.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Rodo has written the plan for <b style="color:#ffffff;font-weight:600">${esc(business || 'your business')}</b>. Have a look, check what he understood, and confirm it to open your workspace.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">Review my plan &rarr;</a></td></tr></table>
<p style="${P};margin-bottom:0">Sign in with the email and password you chose while the plan was being written.</p>` });
  return { subject: 'Your BaseLattice plan is ready', text, html };
}
export const sendPlanReady = ({ to, ...rest }) => send({ to, ...renderPlanReady(rest) });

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

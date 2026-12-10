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
<p style="margin:0 0 6px">We use your information to prepare and support your action plan and workspace. It is never sold. Our privacy notice explains AI processing and your data controls. Questions: <a href="mailto:hello@baselattice.com" style="color:#aaaaaa">hello@baselattice.com</a>.</p>
<p style="margin:0;font-family:${MONO};font-size:11px;letter-spacing:.04em">BASELATTICE · STRATEGY &amp; RESEARCH · <a href="${esc(site)}" style="color:#8a8a8a;text-decoration:none">${esc(site.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table></td></tr></table></body></html>`;
}

function codeBlock(code, link, until) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626;border-radius:12px">
<tr><td style="padding:20px 22px">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#30d158;margin-right:8px;vertical-align:1px"></span>Your code · ready</p>
<p class="code" style="margin:0 0 18px;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.12em;font-weight:500;color:#ffffff">${esc(code)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:#ffffff">
<a href="${esc(link)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:10px">Start my onboarding &rarr;</a></td></tr></table>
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
    const title = 'Thank you for being part of our start.';
    const text = `${hi}

Thank you for supporting BaseLattice as we start out. Your time means a lot to us, and we are glad to have you with us as we grow together.

Your guided conversation is ready. Share your business story, what customers value and what you want to improve. Your sent answers save as you go, so you can pause and return.

Your code: ${code}
Start here: ${link}

We look forward to seeing you onboarded soon.

The code works once and is valid until ${until}.

BaseLattice`;
    const html = wrap({ site, title, eyebrow: 'Friends & family invite', preheader: 'Your onboarding is ready. Thank you for supporting us.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thank you for supporting BaseLattice as we start out. Your time means a lot to us, and we are glad to have you with us as we grow together.</p>
<p style="${P};margin-bottom:8px">Your guided conversation is ready. Share your business story, what customers value and what you want to improve. Your sent answers save as you go, so you can pause and return.</p>
${codeBlock(code, link, until)}
<p style="${P};margin:0;color:#ffffff">We look forward to seeing you onboarded soon.</p>
<p style="margin:6px 0 0;font-size:14px;color:#8a8a8a">BaseLattice</p>` });
    return { subject: 'Your invite to BaseLattice', text, html };
  }

  const title = 'Your onboarding is ready.';
  const text = `${hi}

Your free BaseLattice onboarding for ${business || 'your business'} is ready.

Your code: ${code}
Start here: ${link}

Start with your business story: what customers value, the choices you make and what you want to improve. Examples from day-to-day work help make the plan specific. Your sent answers save as you go, so you can pause and return.

The code works once and is valid until ${until}.

BaseLattice`;
  const html = wrap({ site, title, eyebrow: 'Free onboarding', preheader: `Your code for ${business || 'your business'} is inside.`, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P};margin-bottom:8px">Your free BaseLattice onboarding for <b style="color:#ffffff;font-weight:600">${esc(business || 'your business')}</b> is ready.</p>
${codeBlock(code, link, until)}
<p style="margin:0 0 8px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">Before you start</p>
<p style="${P};margin:0">Start with your business story: what customers value, the choices you make and what you want to improve. Examples from day-to-day work help make the plan specific. Your sent answers save as you go, so you can pause and return.</p>` });
  return { subject: 'Your BaseLattice onboarding code', text, html };
}
export const sendInvite = ({ to, ...rest }) => send({ to, ...renderInvite(rest) });

export function renderRequestReceived({ name, business, site = SITE() }) {
  const hi = name ? `Hi ${name},` : 'Hello,';
  const text = `${hi}

Thank you for requesting a free BaseLattice action plan for ${business}. We review each request and will email you about access. If approved, your invitation will include a code and a link to begin.

While you wait, think about your business story, why customers choose you, and the risks or recurring problems you want to manage as you grow.

BaseLattice`;
  const html = wrap({ site, title: 'Your request has been received.', eyebrow: 'Request received', preheader: 'We will review your request and email you about access.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thank you for requesting a free BaseLattice action plan for <b style="color:#ffffff;font-weight:600">${esc(business)}</b>. We will review your request and email you about access. If approved, your invitation will include a code and a link to begin.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;border-top:1px solid #222222"><tr><td style="padding-top:20px">
<p style="margin:0 0 8px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">While you wait</p>
<p style="${P};margin:0">Think about your business story, why customers choose you, and the risks or recurring problems you want to manage as you grow.</p></td></tr></table>` });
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

Your BaseLattice workspace for ${business || 'your business'} is ready. Your confirmed workflow, team actions and measures are prepared.

Open your workspace: ${link}

This link signs you in once and works until ${until}. Your workspace stays saved after that. Once inside, choose a password in Settings so you can sign in any time without a link.

Add one live project and your starting figures to begin tracking progress. Keep this link private: it gives access to your business's workspace.

BaseLattice`;
  const html = wrap({ site, title, eyebrow: 'Your next step', preheader: 'Your owner workspace is ready. The sign-in link works once.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Your BaseLattice workspace for <b style="color:#ffffff;font-weight:600">${esc(business || 'your business')}</b> is ready. Your confirmed workflow, team actions and measures are prepared.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626;border-radius:12px"><tr><td style="padding:22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:8px">Open my workspace</a></td></tr></table>
<p style="margin:16px 0 0;font-family:${MONO};font-size:11px;line-height:1.7;letter-spacing:.04em;color:#a3a3a3">ONE USE · EXPIRES AT ${esc(until.toUpperCase())}</p>
</td></tr></table>
<p style="${P}">The link signs you in once and works until ${esc(until)}. Your workspace stays saved after that. Once inside, choose a password in Settings so you can sign in any time without a link.</p>
<p style="${P};margin-bottom:0">Add one live project and your starting figures to begin tracking progress. Keep the link private: it gives access to your business’s workspace.</p>` });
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
  const lines = [`Name: ${r.name}`, `Email: ${r.email}`, `Business: ${r.business}`, `Type: ${r.sector || '-'}`, `Requesting: ${r.offer === 'pilot' ? 'free plan and the 3-month pilot' : 'free action plan'}`, `Note: ${r.note || '-'}`];
  const text = `New onboarding request.\n\n${lines.join('\n')}\n\nReview it: ${base}/admin`;
  const html = wrap({ site: base, title: `New request: ${r.business}`, eyebrow: 'Admin', preheader: `${r.name} · ${r.sector || ''}`, body: `
<p style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0"><a href="${esc(base)}/admin" style="color:#ffffff">Open the admin page</a> <span style="color:#8a8a8a">to send a code or decline.</span></p>` });
  return send({ to: m.adminTo, subject: `New request: ${r.business}`, text, html, replyTo: r.email });
}

export function notifyAdminOfCredits(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `Email: ${r.email || '-'}`, `Assistant messages used: ${r.used ?? '-'}`];
  const text = `A pilot owner asked for more assistant messages.\n\n${lines.join('\n')}\n\nAdd credits: ${base}/admin#pilots`;
  const html = wrap({ site: base, title: `More assistant messages: ${r.business || 'a pilot'}`, eyebrow: 'Admin', preheader: 'Credit request', body: `
<p style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0"><a href="${esc(base)}/admin#pilots" style="color:#ffffff">Open Pilots in admin</a></p>` });
  return send({ to: m.adminTo, subject: `More assistant messages: ${r.business || 'a pilot'}`, text, html });
}

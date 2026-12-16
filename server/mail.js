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
/* The BaseLattice iPhone app on the App Store. Empty until Apple approves the app; then set it, and the
   invitation email and the admin's invite message say "Prefer your iPhone? Get the app". */
export const IOS_APP_URL = '';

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
<tr><td style="padding:0 6px 26px"><a href="${esc(site)}" style="text-decoration:none"><img src="${esc(site)}/assets/bl-email-logo.png" width="72" height="40" alt="BaseLattice" style="display:block;border:0;width:72px;height:40px"></a></td></tr>
<tr><td class="pad" style="background:#0a0a0a;border:1px solid #222222;padding:38px 34px">
${eyebrow ? `<p style="margin:0 0 14px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">${esc(eyebrow)}</p>` : ''}
<h1 class="h1" style="margin:0 0 20px;font-family:${FONT};font-size:28px;line-height:1.2;letter-spacing:-.02em;font-weight:600;color:#ffffff">${esc(title)}</h1>
${body}
</td></tr>
<tr><td style="padding:26px 6px 0;font-size:12px;line-height:1.7;color:#6b6b6b">
<p style="margin:0 0 6px">Help: <a href="mailto:hello@baselattice.com" style="color:#aaaaaa">hello@baselattice.com</a> · <a href="${esc(site)}/privacy" style="color:#aaaaaa">Privacy notice</a> · <a href="${esc(site)}/terms" style="color:#aaaaaa">Early-access terms</a></p>
<p style="margin:0;font-family:${MONO};font-size:11px;letter-spacing:.04em">RODO BY BASELATTICE · <a href="${esc(site)}" style="color:#8a8a8a;text-decoration:none">${esc(site.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table></td></tr></table></body></html>`;
}

const RODO = '#9cbdb7'; // Rodo's name colour on the website
const rodo = `<b style="color:${RODO};font-weight:600">Rodo</b>`;
// "meshal" -> "Meshal" for the greeting; the stored name is left as typed.
const firstName = name => { const f = String(name || '').trim().split(/\s+/)[0] || ''; return f ? f.charAt(0).toUpperCase() + f.slice(1) : ''; };
const textFooter = site => `\n\nHelp: hello@baselattice.com\nPrivacy notice: ${site}/privacy\nEarly-access terms: ${site}/terms`;
function expiryLabel(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Dubai' }).format(date) + ' UAE time (UTC+4)'
    : null;
}

function codeBlock(code, link, expiry, button = 'Start with Rodo') {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626">
<tr><td style="padding:20px 22px">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">Your invite code</p>
<p class="code" style="margin:0 0 18px;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.12em;font-weight:500;color:#ffffff">${esc(code)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#ffffff">
<a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">${esc(button)} &rarr;</a></td></tr></table>
<p style="margin:16px 0 0;font-size:12.5px;line-height:1.6;color:#8a8a8a">Your code is filled in. Confirm on the next page to begin.<br>${esc(expiry)} Keep your code private.</p>
</td></tr></table>`;
}

const appText = () => IOS_APP_URL ? `\nPrefer your iPhone? Get the BaseLattice app and enter the same code: ${IOS_APP_URL}\n` : '';
const appHtml = () => IOS_APP_URL ? `<p style="${P}">Prefer your iPhone? <a href="${esc(IOS_APP_URL)}" style="color:#ffffff;font-weight:600">Get the BaseLattice app</a> and enter the same code.</p>` : '';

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
  const until = expiryLabel(expiresAt);
  const expiry = until ? `Use your invitation before ${until}.` : 'If your invitation has expired, email hello@baselattice.com for help.';
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const biz = business || 'your business';
  site ||= (() => { try { return new URL(link).origin; } catch { return SITE(); } })();
  const how = 'Start by telling Rodo about your business: what you sell, who buys from you and how a normal order runs. Rodo will help you turn the conversation into a draft business plan for you to review. Rough figures and real examples are enough.';
  const saved = 'The answers you send are saved. Keep the private planning link shown in your conversation so you can return later.';
  const access = 'Your plan and workspace are free during early access. No payment details needed.';

  if (theme === 'friends') {
    const title = 'Help us shape Rodo.';
    const preheader = 'Try it with a real business. We’d love your honest feedback.';
    const tryIt = 'Tell Rodo about a real business: what it sells, who buys and how orders run. Rough figures and real examples are enough.';
    const text = `${hi}

Thanks for helping us try Rodo early. We’re building an AI business companion to help owners think through decisions, draft a plan and organise their next steps.

${tryIt}

Your code: ${code}
Try Rodo: ${link}
Your code is filled in. Confirm on the next page to begin.
${expiry} Keep your code private.${appText()}

${access}

${saved}

After you’ve tried it, email hello@baselattice.com with what felt useful or confusing. Your feedback will help us improve Rodo.

The BaseLattice team${textFooter(site)}`;
    const html = wrap({ site, title, preheader, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thanks for helping us try ${rodo} early. We’re building an AI business companion to help owners think through decisions, draft a plan and organise their next steps.</p>
<p style="${P};margin-bottom:8px">${esc(tryIt)}</p>
${codeBlock(code, link, expiry, 'Try Rodo')}
${appHtml()}<p style="${P}">${esc(access)}</p>
<p style="${P}">${esc(saved)}</p>
<p style="${P}">After you’ve tried it, email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a> with what felt useful or confusing. Your feedback will help us improve ${rodo}.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#8a8a8a">The BaseLattice team</p>` });
    return { subject: 'An early invite to try Rodo', preheader, text, html };
  }

  const title = 'Turn your ideas into a plan.';
  const preheader = 'Your early access is approved. Talk through your business and review a draft plan.';
  const text = `${hi}

Your early-access request for ${biz} is approved. Meet Rodo, your AI business companion from BaseLattice.

${how}

Your code: ${code}
Start with Rodo: ${link}
Your code is filled in. Confirm on the next page to begin.
${expiry} Keep your code private.${appText()}

${access}

${saved}

For help getting started, email hello@baselattice.com.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, preheader, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Your early-access request for <b style="color:#ffffff;font-weight:600">${esc(biz)}</b> is approved. Meet ${rodo}, your AI business companion from BaseLattice.</p>
<p style="${P};margin-bottom:8px">${esc(how)}</p>
${codeBlock(code, link, expiry)}
${appHtml()}<p style="${P}">${esc(access)}</p>
<p style="${P}">${esc(saved)}</p>
<p style="${P}">For help getting started, email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a>.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#8a8a8a">The BaseLattice team</p>` });
  return { subject: 'Your Rodo invite is ready', preheader, text, html };
}
export const sendInvite = ({ to, ...rest }) => send({ to, ...renderInvite(rest) });

export function renderRequestReceived({ name, business, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const biz = business || 'your business';
  const preheader = 'We’ll review your request and email an invitation if it’s approved.';
  const text = `${hi}

Thanks for requesting early access to Rodo for ${biz}.

We’ll review your request. If approved, we’ll email your invitation code and a link to get started. There’s nothing else you need to do now.

Rodo is your AI business companion. When you get started, Rodo will ask how your business runs day to day. Real examples and rough figures are enough.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title: 'Your request is in.', preheader, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Thanks for requesting early access to ${rodo} for <b style="color:#ffffff;font-weight:600">${esc(biz)}</b>.</p>
<p style="${P}">We’ll review your request. If approved, we’ll email your invitation code and a link to get started. There’s nothing else you need to do now.</p>
<p style="${P}">${rodo} is your AI business companion. When you get started, Rodo will ask how your business runs day to day. Real examples and rough figures are enough.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#8a8a8a">The BaseLattice team</p>` });
  return { subject: 'We’ve received your Rodo access request', preheader, text, html };
}
export const sendRequestReceived = ({ to, ...rest }) => send({ to, ...renderRequestReceived(rest) });

/* A pilot access link signs the owner in once; expiring it never deletes pilot progress. */
export function renderPilotAccess({ name, business, link, expiresAt, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const until = expiryLabel(expiresAt);
  const expiry = until ? `This sign-in link works once and expires at ${until}.` : 'This sign-in link works once and expires shortly after it is sent.';
  const title = 'Open your Rodo workspace.';
  const preheader = 'Your private sign-in link for your saved workspace. Use it once to sign in.';
  const text = `${hi}

Here’s your sign-in link for ${business || 'your business'}. Open your saved workspace to review your priorities and continue with Rodo.

Open your workspace: ${link}

The next page asks you to confirm before signing in.

${expiry} Keep it private: it gives access to your workspace.

If the link has expired or been used, request a new one at ${site}/pilot. Your saved work stays in place.

For future visits, you can set a password in Settings.

If you didn’t request this link, you can ignore this email.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Workspace sign-in', preheader, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Here’s your sign-in link for <b style="color:#ffffff;font-weight:600">${esc(business || 'your business')}</b>. Open your saved workspace to review your priorities and continue with ${rodo}.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626"><tr><td style="padding:22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">Open my workspace &rarr;</a></td></tr></table>
<p style="margin:16px 0 0;font-size:12.5px;line-height:1.6;color:#a3a3a3">The next page asks you to confirm before signing in.</p>
<p style="margin:12px 0 0;font-size:12.5px;line-height:1.6;color:#a3a3a3">${esc(expiry)} Keep it private: it gives access to your workspace.</p>
</td></tr></table>
<p style="${P}">If the link has expired or been used, request a new one on the <a href="${esc(site)}/pilot">sign-in page</a>. Your saved work stays in place.</p>
<p style="${P}">For future visits, you can set a password in Settings.</p>
<p style="${P}">If you didn’t request this link, you can ignore this email.</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:#8a8a8a">The BaseLattice team</p>` });
  return { subject: 'Your Rodo workspace sign-in link', preheader, text, html };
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

/* The 6-digit code that confirms an owner's email (at the end of onboarding, and to sign in). */
export function renderSignInCode({ name, code, minutes = 10, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const title = 'Your sign-in code';
  const text = `${hi}

Your BaseLattice code is: ${code}

It works for ${minutes} minutes. If you didn’t ask for it, you can ignore this email.

BaseLattice${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Sign in', preheader: `Your code is ${code}`, body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">Enter this code in BaseLattice to carry on with ${rodo}.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#050505;border:1px solid #262626"><tr><td style="padding:20px 22px">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a">Your code</p>
<p class="code" style="margin:0;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.2em;font-weight:500;color:#ffffff">${esc(code)}</p>
</td></tr></table>
<p style="${P};margin-bottom:0">It works for ${minutes} minutes. If you didn’t ask for it, you can ignore this email.</p>` });
  return { subject: `${code} is your BaseLattice code`, text, html };
}
export const sendSignInCode = ({ to, ...rest }) => send({ to, ...renderSignInCode(rest) });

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
  const lines = [`Name: ${r.name}`, `Email: ${r.email}`, ...(r.phone ? [`Phone: ${r.phone}`] : []), ...(r.source === 'start-full' ? ['From: Start, when the day’s conversations were full'] : []), `Business: ${r.business}`, `Type: ${r.sector || '-'}`, `Requesting: ${r.offer === 'pilot' ? 'free plan and interest in guided support' : 'free plan and workspace'}`, `Note: ${r.note || '-'}`];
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

/* A short update for the workspace owner (module ready to test, import needs attention, a request is live…). */
export function renderOwnerNotice({ name, title, text, link, button = 'Open my workspace', site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const plain = `${hi}\n\n${text}\n\n${button}: ${link}${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Your workspace', preheader: text.slice(0, 120), body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">${esc(text)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 8px"><tr><td style="background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">${esc(button)} &rarr;</a></td></tr></table>` });
  return { subject: title, text: plain, html };
}
export const sendOwnerNotice = ({ to, ...rest }) => send({ to, ...renderOwnerNotice(rest) });
export function notifyAdminOfIncident(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `File: ${r.file || '-'}`, `Rows affected: ${r.rows ?? '-'}`, `Error: ${r.error || '-'}`];
  const text = `An import needs review.\n\n${lines.join('\n')}\n\nOpen the incident queue: ${base}/admin#incidents`;
  const html = wrap({ site: base, title: `Import incident: ${r.business || 'a workspace'}`, eyebrow: 'Admin', preheader: r.error || 'Import incident', body: `
<p style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0"><a href="${esc(base)}/admin#incidents" style="color:#ffffff">Open the incident queue</a></p>` });
  return send({ to: m.adminTo, subject: `Import incident: ${r.business || 'a workspace'}`, text, html });
}

/* Students programme: the invitation to the students portal (students.baselattice.com). The link
   is single-use and opens the portal on a computer, where the student fills in their dates and
   hours and chooses a password. */
export function renderStudentInvite({ name, link, expiresAt, track, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const until = expiryLabel(expiresAt);
  const title = 'Welcome to the BaseLattice students programme';
  const area = track ? ` You will start in ${track}.` : '';
  const steps = ['Open the link on a laptop or desktop computer (the portal does not open on phones).', 'Fill in your joining date, end date and daily hours, and choose a password.', 'Watch the onboarding videos, then start your first standup with Rodo.'];
  const text = `${hi}

You are invited to the BaseLattice students programme.${area}

${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Open the students portal: ${link}
${until ? `The link works once, until ${until}.` : 'The link works once.'}

BaseLattice${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Students programme', preheader: 'Set up your students portal account on a computer.', body: `
<p style="${P}">${esc(hi)}</p>
<p style="${P}">You are invited to the BaseLattice students programme.${esc(area)} Every day you will talk with ${rodo} at standup, work through your week’s tasks and send your end-of-day note by 4:30.</p>
<ol style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.7;color:#b3b3b3">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="background:#ffffff"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#000000;text-decoration:none">Open the students portal &rarr;</a></td></tr></table>
<p style="${P};margin-bottom:0;font-size:12.5px;color:#8a8a8a">${esc(until ? `The link works once, until ${until}.` : 'The link works once.')} Keep it private.</p>` });
  return { subject: 'Your BaseLattice students programme invitation', text, html };
}
export const sendStudentInvite = ({ to, ...rest }) => send({ to, ...renderStudentInvite(rest) });

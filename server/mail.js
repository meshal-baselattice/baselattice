// Email through Amazon SES. If mail is not configured, nothing is sent and the
// site keeps working: the admin page still shows each code to copy by hand.
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { config } from './config.js';

const m = config.mail;
// On Lambda the function's own role sends mail; elsewhere AWS keys are needed.
export const mailEnabled = Boolean(m.from && m.region && (process.env.AWS_LAMBDA_FUNCTION_NAME || (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY)));
const client = mailEnabled ? new SESv2Client({ region: m.region }) : null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function wrap(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0a0a0a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e2e2e2;border-radius:12px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 8px;font-size:15px;font-weight:700;letter-spacing:-.01em">BaseLattice</td></tr>
<tr><td style="padding:8px 28px 28px;font-size:15px;line-height:1.6">
<h1 style="font-size:20px;line-height:1.3;margin:0 0 14px">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #eeeeee;font-size:12px;color:#666666">BaseLattice · Strategy and research for growing businesses<br>Your information stays private. We use it only to build your plan.</td></tr>
</table></td></tr></table></body></html>`;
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

export function sendInvite({ to, name, business, code, link, expiresAt, theme = 'request' }) {
  const until = new Date(expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const hi = name ? `Hi ${name},` : 'Hello,';
  const button = `<p style="margin:0 0 6px;font-size:13px;color:#666666">Your code</p>
<p style="margin:0 0 20px;font:700 22px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.08em">${esc(code)}</p>
<p style="margin:0 0 22px"><a href="${esc(link)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Start my onboarding</a></p>`;
  const validity = `<p style="margin:0;font-size:13px;color:#666666">The code works once and is valid until ${esc(until)}.</p>`;

  if (theme === 'friends') {
    const text = `${hi}

Thank you for supporting BaseLattice as we start out. Your time means a lot to us, and we are glad to have you with us as we grow together.

Your onboarding is ready. It takes 20 to 30 minutes and saves as you go, so you can stop and come back.

Your code: ${code}
Start here: ${link}

We look forward to seeing you onboarded soon.

The code works once and is valid until ${until}.

The BaseLattice team`;
    const html = wrap('Thank you for being part of our start', `
<p style="margin:0 0 14px">${esc(hi)}</p>
<p style="margin:0 0 14px">Thank you for supporting BaseLattice as we start out. Your time means a lot to us, and we are glad to have you with us as we grow together.</p>
<p style="margin:0 0 18px">Your onboarding is ready. It takes 20 to 30 minutes and saves as you go, so you can stop and come back.</p>
${button}
<p style="margin:0 0 14px">We look forward to seeing you onboarded soon.</p>
${validity}`);
    return send({ to, subject: 'Your invite to BaseLattice', text, html });
  }

  const text = `${hi}

Your free BaseLattice onboarding for ${business || 'your business'} is ready.

Your code: ${code}
Start here: ${link}

It takes 20 to 30 minutes and saves as you go, so you can stop and come back. Have a recent project or sale in mind: how you won it, what you agreed and what changed along the way.

The code works once and is valid until ${until}.

BaseLattice`;
  const html = wrap('Your onboarding is ready', `
<p style="margin:0 0 14px">${esc(hi)}</p>
<p style="margin:0 0 18px">Your free BaseLattice onboarding for <b>${esc(business || 'your business')}</b> is ready.</p>
${button}
<p style="margin:0 0 14px">It takes 20 to 30 minutes and saves as you go. Have a recent project or sale in mind: how you won it, what you agreed and what changed along the way.</p>
${validity}`);
  return send({ to, subject: 'Your BaseLattice onboarding code', text, html });
}

export function sendRequestReceived({ to, name, business }) {
  const hi = name ? `Hi ${name},` : 'Hello,';
  const text = `${hi}

Thank you for requesting a free BaseLattice onboarding for ${business}. We review each request and will email you a code to start.

While you wait, think of a recent project or sale: how you won it, what went well and where your team had to chase.

BaseLattice`;
  const html = wrap('We have your request', `
<p style="margin:0 0 14px">${esc(hi)}</p>
<p style="margin:0 0 14px">Thank you for requesting a free BaseLattice onboarding for <b>${esc(business)}</b>. We review each request and will email you a code to start.</p>
<p style="margin:0">While you wait, think of a recent project or sale: how you won it, what went well and where your team had to chase.</p>`);
  return send({ to, subject: 'We have your BaseLattice request', text, html });
}

export function notifyAdminOfRequest(r, base = config.publicUrl) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Name: ${r.name}`, `Email: ${r.email}`, `Business: ${r.business}`, `Type: ${r.sector || '-'}`, `Note: ${r.note || '-'}`];
  const text = `New onboarding request.\n\n${lines.join('\n')}\n\nReview it: ${base}/admin`;
  const html = wrap('New onboarding request', `<p style="margin:0 0 14px">${lines.map(esc).join('<br>')}</p><p style="margin:0"><a href="${esc(base)}/admin">Open the admin page</a> to send a code or decline.</p>`);
  return send({ to: m.adminTo, subject: `New request: ${r.business}`, text, html, replyTo: r.email });
}

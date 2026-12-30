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

/* Brand (30 Dec 2026): black, white and grey, as the website and the workspace. The title and the logo are in Orbitron
   (a mail app that blocks web fonts, such as Gmail, shows the title in its own font; the logo is a picture). In a mail app
   set to dark mode (Apple Mail, iOS Mail, Outlook) it turns near-black with a white logo; Gmail applies its own dark
   colours, so the black logo has a thin white edge. Built with tables and inline styles, so the light look holds in every
   client; the dark one is a stylesheet on top (classes below). */
// The logo always comes from the main site: the students' site and a test site may not have the picture.
const LOGO = 'https://baselattice.com/assets/bl-email-orbitron';
const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const HEAD = `Orbitron,${FONT}`;
const MONO = "'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const INK = '#111111', TEXT = '#3d3d3d', MUTE = '#666666', LINE = '#e5e5e5', SOFT = '#f4f4f4', ACCENT = INK;
const P = `margin:0 0 16px;font-size:15px;line-height:1.7;color:${TEXT}`;
// Dark mode: the same rules for clients that honour prefers-color-scheme and for Outlook.com ([data-ogsc]/[data-ogsb]).
const DARK = {
  '.bg': 'background:#111111!important', '.tx': 'color:#cfcfcf!important', '.ink': 'color:#f5f5f5!important',
  '.mu': 'color:#9a9a9a!important', '.box': 'background:#1b1b1b!important;border-color:#2c2c2c!important',
  '.hr': 'border-color:#2c2c2c!important', '.rd,.lnk,a': 'color:#f5f5f5!important', '.btn': 'background:#ffffff!important',
  '.btn a': 'color:#111111!important', '.mu a,.mu .lnk': 'color:#9a9a9a!important', '.lg-l': 'display:none!important', '.lg-d': 'display:block!important;max-height:none!important;overflow:visible!important',
};
const darkCss = Object.entries(DARK).map(([k, v]) => `${k}{${v}}`).join('');
const ogCss = Object.entries(DARK).map(([k, v]) => k.split(',').map(x => `[data-ogsc] ${x}`).join(',') + `{${v}}`).join('').replace(/\[data-ogsc\] (\.bg|\.box|\.btn)\{/g, '[data-ogsb] $1{');

function wrap({ title, eyebrow, preheader, body, site = SITE() }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600&family=Orbitron:wght@600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0!important;padding:0!important;background:#ffffff}a{color:${ACCENT}}
@media (max-width:600px){.pad{padding:28px 22px 8px!important}.top{padding:0 20px 20px!important}.h1{font-size:21px!important}.code{font-size:26px!important}}
@media (prefers-color-scheme:dark){${darkCss}}${ogCss}</style></head>
<body class="bg" style="margin:0;padding:0;background:#ffffff;font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#ffffff">${esc(preheader || '')}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table class="bg" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff"><tr><td align="center" style="padding:32px 14px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td class="hr top" style="padding:0 32px 24px;border-bottom:1px solid ${LINE}"><a href="${esc(site)}" style="text-decoration:none">
<img class="lg-l" src="${LOGO}.png" width="154" height="30" alt="BaseLattice" style="display:block;border:0;width:154px;height:30px">
<!--[if !mso]><!--><div class="lg-d" style="display:none;max-height:0;overflow:hidden;mso-hide:all"><img src="${LOGO}-dark.png" width="154" height="30" alt="BaseLattice" style="display:block;border:0;width:154px;height:30px"></div><!--<![endif]-->
</a></td></tr>
<tr><td class="pad" style="padding:34px 34px 8px">
${eyebrow ? `<p class="mu" style="margin:0 0 12px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${MUTE}">${esc(eyebrow)}</p>` : ''}
<h1 class="h1 ink" style="margin:0 0 20px;font-family:${HEAD};font-size:24px;line-height:1.3;font-weight:600;color:${INK}">${esc(title)}</h1>
${body}
</td></tr>
<tr><td class="pad" style="padding:28px 34px 0">
<table class="hr" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE}"><tr><td class="mu" style="padding-top:20px;font-size:12px;line-height:1.7;color:${MUTE}">
<p style="margin:0 0 6px">Help: <a href="mailto:hello@baselattice.com" class="lnk" style="color:${MUTE}">hello@baselattice.com</a> · <a href="${esc(site)}/privacy" class="lnk" style="color:${MUTE}">Privacy notice</a> · <a href="${esc(site)}/terms" class="lnk" style="color:${MUTE}">Early-access terms</a></p>
<p style="margin:0;font-family:${MONO};font-size:11px;letter-spacing:.04em">BASELATTICE · <a href="${esc(site)}" class="lnk" style="color:${MUTE};text-decoration:none">${esc(site.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table></td></tr></table></td></tr></table></body></html>`;
}

const rodo = `<b class="rd" style="color:${ACCENT};font-weight:600">BaseLattice</b>`;
const strong = t => `<b class="ink" style="color:${INK};font-weight:600">${esc(t)}</b>`;
const signoff = `<p class="mu" style="margin:0;font-size:15px;line-height:1.6;color:${MUTE}">The BaseLattice team</p>`;
const box = (inner, margin = '8px 0 24px') => `<table class="box" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:${margin};background:${SOFT};border:1px solid ${SOFT};border-radius:16px"><tr><td style="padding:20px 22px">${inner}</td></tr></table>`;
const label = t => `<p class="mu" style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${MUTE}">${esc(t)}</p>`;
const small = (t, margin = '16px 0 0') => `<p class="mu" style="margin:${margin};font-size:12.5px;line-height:1.6;color:${MUTE}">${t}</p>`;
// The white glass button of the site: the table cell carries the colour and the edge, so Outlook draws it too (flat).
const btn = (link, text, margin = '8px 0 24px') => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:${margin}"><tr><td class="btn" style="background:#ffffff;background-image:linear-gradient(180deg,#ffffff,#ffffff 46%,#ededed);border:1px solid #8e8e94;border-radius:999px;box-shadow:0 1px 2px rgba(0,0,0,.09),0 9px 20px -12px rgba(0,0,0,.36)"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:${INK};text-decoration:none;border-radius:999px">${esc(text)} &rarr;</a></td></tr></table>`;
const adminLink = (href, t) => `<a href="${esc(href)}" class="lnk" style="color:${ACCENT};font-weight:600">${esc(t)}</a>`;
const firstName = name => { const f = String(name || '').trim().split(/\s+/)[0] || ''; return f ? f.charAt(0).toUpperCase() + f.slice(1) : ''; };
const textFooter = site => `\n\nHelp: hello@baselattice.com\nPrivacy notice: ${site}/privacy\nEarly-access terms: ${site}/terms`;
function expiryLabel(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Dubai' }).format(date) + ' UAE time (UTC+4)'
    : null;
}

function codeBlock(code, link, expiry, button = 'Start with BaseLattice') {
  return box(`${label('Your invite code')}
<p class="code ink" style="margin:0 0 18px;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.12em;font-weight:500;color:${INK}">${esc(code)}</p>
${btn(link, button, '0')}
${small(`Your code is filled in. Confirm on the next page to begin.<br>${esc(expiry)} Keep your code private.`)}`);
}

const appText = () => IOS_APP_URL ? `\nPrefer your iPhone? Get the BaseLattice app and enter the same code: ${IOS_APP_URL}\n` : '';
const appHtml = () => IOS_APP_URL ? `<p class="tx" style="${P}">Prefer your iPhone? <a href="${esc(IOS_APP_URL)}" class="lnk" style="color:${ACCENT};font-weight:600">Get the BaseLattice app</a> and enter the same code.</p>` : '';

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
   theme "friends": a personal invite to friends and family supporting us as a startup.
   theme "call": business owners Meshal spoke to after they watched the video (Mira's dress). */
export const INVITE_THEMES = ['request', 'friends', 'call'];

export function renderInvite({ name, business, code, link, expiresAt, theme = 'request', site }) {
  const until = expiryLabel(expiresAt);
  const expiry = until ? `Use your invitation before ${until}.` : 'If your invitation has expired, email hello@baselattice.com for help.';
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const biz = business || 'your business';
  site ||= (() => { try { return new URL(link).origin; } catch { return SITE(); } })();
  const how = 'Start by telling BaseLattice about your business: what you sell, who buys from you and how a normal order runs. BaseLattice will help you turn the conversation into a draft business plan for you to review. Rough figures and real examples are enough.';
  const saved = 'The answers you send are saved. Keep the private planning link shown in your conversation so you can return later.';
  const access = 'Your plan and workspace are free during early access. No payment details needed.';

  if (theme === 'call') {
    const title = 'Welcome to BaseLattice.';
    const preheader = 'Your personal invitation link, and how to get started in about 10 minutes.';
    const does = [
      ['Talk it through in your own words.', 'No forms or templates. Just explain what’s happening in your business.'],
      ['Get a draft plan.', 'BaseLattice turns the conversation into priorities, risks, next actions and who does what.'],
      ['Work through hard decisions.', 'BaseLattice lays out the options and you make the call.'],
      ['Stay in control.', 'Nothing in your plan is final until you approve it.'],
      ['Keep track as things change.', 'Everything stays in one place, so you and your team always know what’s next.'],
    ];
    const steps = [
      'Open your invitation link and confirm your code to begin.',
      'Start a conversation with BaseLattice about the one thing on your mind right now, whether that’s a launch, a busy season, hiring, or a problem you keep putting off.',
      'Review the draft plan BaseLattice prepares. Change anything you like, then approve it.',
    ];
    const head = t => `<p class="ink" style="margin:26px 0 10px;font-size:16px;font-weight:600;color:${INK}">${esc(t)}</p>`;
    const text = `${hi}

Thank you for the call, and for choosing to onboard to BaseLattice. It means a lot that the story of Mira’s dress made you think of your own business.

Here’s your personal invitation:
Your code: ${code}
Open your invitation: ${link}
${expiry} Keep your code private.${appText()}

WHAT BASELATTICE WILL DO FOR YOU
BaseLattice is your business assistant for planning, deciding and staying organised. Like Mira in the video, you can:
${does.map(([b, t]) => `- ${b} ${t}`).join('\n')}

GETTING STARTED (ABOUT 10 MINUTES)
${steps.map((t, i) => `${i + 1}. ${t}`).join('\n')}

FREE DURING EARLY ACCESS
BaseLattice is free while we’re in early access. As one of our first users, your feedback directly shapes what we build next. If something feels confusing or missing, just reply to this email. It comes straight to me.

A small note: BaseLattice uses AI and can make mistakes, so you always have the final say on every decision.

We’re excited to work alongside you. Let’s build your business’s success together, one clear plan at a time.

Warm regards,
Meshal
Founder, BaseLattice
baselattice.com${textFooter(site)}`;
    const html = wrap({ site, title, preheader, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">Thank you for the call, and for choosing to onboard to ${rodo}. It means a lot that the story of Mira’s dress made you think of your own business.</p>
<p class="tx" style="${P};margin-bottom:8px">Here’s your personal invitation:</p>
${codeBlock(code, link, expiry, 'Open your invitation')}
${appHtml()}${head('What BaseLattice will do for you')}
<p class="tx" style="${P}">${rodo} is your business assistant for planning, deciding and staying organised. Like Mira in the video, you can:</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px">${does.map(([b, t]) => `<tr><td valign="top" class="rd" style="width:18px;padding:0 0 10px;font-size:15px;line-height:1.7;color:${ACCENT}">&bull;</td><td class="tx" style="padding:0 0 10px;font-size:15px;line-height:1.7;color:${TEXT}">${strong(b)} ${esc(t)}</td></tr>`).join('')}</table>
${head('Getting started (about 10 minutes)')}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px">${steps.map((t, i) => `<tr><td valign="top" class="rd" style="width:24px;padding:0 0 10px;font-size:15px;line-height:1.7;font-weight:600;color:${ACCENT}">${i + 1}.</td><td class="tx" style="padding:0 0 10px;font-size:15px;line-height:1.7;color:${TEXT}">${esc(t)}</td></tr>`).join('')}</table>
${head('Free during early access')}
<p class="tx" style="${P}">${rodo} is free while we’re in early access. As one of our first users, your feedback directly shapes what we build next. If something feels confusing or missing, just reply to this email. It comes straight to me.</p>
<p class="mu" style="margin:0 0 16px;font-size:13.5px;line-height:1.6;color:${MUTE}">A small note: BaseLattice uses AI and can make mistakes, so you always have the final say on every decision.</p>
<p class="tx" style="${P}">We’re excited to work alongside you. Let’s build your business’s success together, one clear plan at a time.</p>
<p class="tx" style="margin:0;font-size:15px;line-height:1.7;color:${TEXT}">Warm regards,<br>${strong('Meshal')}<br><span class="mu" style="color:${MUTE}">Founder, BaseLattice</span><br><a href="${esc(site)}" class="lnk" style="color:${ACCENT};text-decoration:none">${esc(site.replace(/^https?:\/\//, ''))}</a></p>` });
    return { subject: 'Welcome to BaseLattice, your invitation is inside', preheader, text, html };
  }

  if (theme === 'friends') {
    const title = 'Help us shape BaseLattice.';
    const preheader = 'Try it with a real business. We’d love your honest feedback.';
    const tryIt = 'Tell BaseLattice about a real business: what it sells, who buys and how orders run. Rough figures and real examples are enough.';
    const text = `${hi}

Thanks for helping us try BaseLattice early. We’re building an AI business companion to help owners think through decisions, draft a plan and organise their next steps.

${tryIt}

Your code: ${code}
Try BaseLattice: ${link}
Your code is filled in. Confirm on the next page to begin.
${expiry} Keep your code private.${appText()}

${access}

${saved}

After you’ve tried it, email hello@baselattice.com with what felt useful or confusing. Your feedback will help us improve BaseLattice.

The BaseLattice team${textFooter(site)}`;
    const html = wrap({ site, title, preheader, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">Thanks for helping us try ${rodo} early. We’re building an AI business companion to help owners think through decisions, draft a plan and organise their next steps.</p>
<p class="tx" style="${P};margin-bottom:8px">${esc(tryIt)}</p>
${codeBlock(code, link, expiry, 'Try BaseLattice')}
${appHtml()}<p class="tx" style="${P}">${esc(access)}</p>
<p class="tx" style="${P}">${esc(saved)}</p>
<p class="tx" style="${P}">After you’ve tried it, email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a> with what felt useful or confusing. Your feedback will help us improve ${rodo}.</p>
${signoff}` });
    return { subject: 'An early invite to try BaseLattice', preheader, text, html };
  }

  const title = 'Turn your ideas into a plan.';
  const preheader = 'Your early access is approved. Talk through your business and review a draft plan.';
  const text = `${hi}

Your early-access request for ${biz} is approved. Meet BaseLattice, your AI business companion.

${how}

Your code: ${code}
Start with BaseLattice: ${link}
Your code is filled in. Confirm on the next page to begin.
${expiry} Keep your code private.${appText()}

${access}

${saved}

For help getting started, email hello@baselattice.com.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, preheader, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">Your early-access request for ${strong(biz)} is approved. Meet ${rodo}, your AI business companion from BaseLattice.</p>
<p class="tx" style="${P};margin-bottom:8px">${esc(how)}</p>
${codeBlock(code, link, expiry)}
${appHtml()}<p class="tx" style="${P}">${esc(access)}</p>
<p class="tx" style="${P}">${esc(saved)}</p>
<p class="tx" style="${P}">For help getting started, email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a>.</p>
${signoff}` });
  return { subject: 'Your BaseLattice invite is ready', preheader, text, html };
}
export const sendInvite = ({ to, ...rest }) => send({ to, ...renderInvite(rest) });

export function renderRequestReceived({ name, business, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const biz = business || 'your business';
  const preheader = 'We’ll review your request and email an invitation if it’s approved.';
  const text = `${hi}

Thanks for requesting early access to BaseLattice for ${biz}.

We’ll review your request. If approved, we’ll email your invitation code and a link to get started. There’s nothing else you need to do now.

BaseLattice is your AI business companion. When you get started, BaseLattice will ask how your business runs day to day. Real examples and rough figures are enough.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title: 'Your request is in.', preheader, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">Thanks for requesting early access to ${rodo} for ${strong(biz)}.</p>
<p class="tx" style="${P}">We’ll review your request. If approved, we’ll email your invitation code and a link to get started. There’s nothing else you need to do now.</p>
<p class="tx" style="${P}">${rodo} is your AI business companion. When you get started, BaseLattice will ask how your business runs day to day. Real examples and rough figures are enough.</p>
${signoff}` });
  return { subject: 'We’ve received your BaseLattice access request', preheader, text, html };
}
export const sendRequestReceived = ({ to, ...rest }) => send({ to, ...renderRequestReceived(rest) });

/* A pilot access link signs the owner in once; expiring it never deletes pilot progress. */
export function renderPilotAccess({ name, business, link, expiresAt, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const until = expiryLabel(expiresAt);
  const expiry = until ? `This sign-in link works once and expires at ${until}.` : 'This sign-in link works once and expires shortly after it is sent.';
  const title = 'Open your BaseLattice workspace.';
  const preheader = 'Your private sign-in link for your saved workspace. Use it once to sign in.';
  const text = `${hi}

Here’s your sign-in link for ${business || 'your business'}. Open your saved workspace to review your priorities and continue with BaseLattice.

Open your workspace: ${link}

The next page asks you to confirm before signing in.

${expiry} Keep it private: it gives access to your workspace.

If the link has expired or been used, request a new one at ${site}/pilot. Your saved work stays in place.

For future visits, you can set a password in Settings.

If you didn’t request this link, you can ignore this email.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Workspace sign-in', preheader, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">Here’s your sign-in link for ${strong(business || 'your business')}. Open your saved workspace to review your priorities and continue with ${rodo}.</p>
${box(`${btn(link, 'Open my workspace', '0')}
${small('The next page asks you to confirm before signing in.')}
${small(`${esc(expiry)} Keep it private: it gives access to your workspace.`, '12px 0 0')}`)}
<p class="tx" style="${P}">If the link has expired or been used, request a new one on the <a href="${esc(site)}/pilot">sign-in page</a>. Your saved work stays in place.</p>
<p class="tx" style="${P}">For future visits, you can set a password in Settings.</p>
<p class="tx" style="${P}">If you didn’t request this link, you can ignore this email.</p>
${signoff}` });
  return { subject: 'Your BaseLattice workspace sign-in link', preheader, text, html };
}
export const sendPilotAccess = ({ to, ...rest }) => send({ to, ...renderPilotAccess(rest) });

/* Sent when the first draft of the plan is written, to owners who set a sign-in while they waited. */
export function renderPlanReady({ name, business, link, site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const title = 'Your plan is ready.';
  const text = `${hi}

BaseLattice has written the plan for ${business || 'your business'}. Have a look, check what it understood, and confirm it to open your workspace.

Review my plan: ${link}

Sign in with the email and password you chose while the plan was being written.

BaseLattice`;
  const html = wrap({ site, title, eyebrow: 'Your plan', preheader: 'BaseLattice has written your plan. Sign in to review it.', body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">BaseLattice has written the plan for ${strong(business || 'your business')}. Have a look, check what it understood, and confirm it to open your workspace.</p>
${btn(link, 'Review my plan', '8px 0 24px')}
<p class="tx" style="${P};margin-bottom:0">Sign in with the email and password you chose while the plan was being written.</p>` });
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
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">Enter this code in BaseLattice to carry on with ${rodo}.</p>
${box(`${label('Your code')}
<p class="code ink" style="margin:0;font-family:${MONO};font-size:30px;line-height:1.1;letter-spacing:.2em;font-weight:500;color:${INK}">${esc(code)}</p>`)}
<p class="tx" style="${P};margin-bottom:0">It works for ${minutes} minutes. If you didn’t ask for it, you can ignore this email.</p>` });
  return { subject: `${code} is your BaseLattice code`, text, html };
}
export const sendSignInCode = ({ to, ...rest }) => send({ to, ...renderSignInCode(rest) });

export function notifyAdminOfImport(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `Email: ${r.email || '-'}`, `Data is in: ${r.systems || '-'}`, `What to move: ${r.what || '-'}`, `Size: ${r.size || '-'}`, `Details: ${r.details || '-'}`];
  const text = `New data import request.\n\n${lines.join('\n')}\n\nReview it: ${base}/admin`;
  const html = wrap({ site: base, title: `Import request: ${r.business || 'a workspace'}`, eyebrow: 'Admin', preheader: r.systems || 'Data import', body: `
<p class="tx" style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0">${adminLink(`${base}/admin`, 'Open the admin page')}</p>` });
  return send({ to: m.adminTo, subject: `Import request: ${r.business || 'a workspace'}`, text, html, ...(r.email ? { replyTo: r.email } : {}) });
}
export function notifyAdminOfRequest(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Name: ${r.name}`, `Email: ${r.email}`, ...(r.phone ? [`Phone: ${r.phone}`] : []), ...(r.source === 'start-full' ? ['From: Start, when the day’s conversations were full'] : []), `Business: ${r.business}`, `Type: ${r.sector || '-'}`, `Requesting: ${r.offer === 'pilot' ? 'free plan and interest in guided support' : 'free plan and workspace'}`, `Note: ${r.note || '-'}`];
  const text = `New access request.\n\n${lines.join('\n')}\n\nReview it: ${base}/admin`;
  const html = wrap({ site: base, title: `New request: ${r.business}`, eyebrow: 'Admin', preheader: `${r.name} · ${r.sector || ''}`, body: `
<p class="tx" style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0">${adminLink(`${base}/admin`, 'Open the admin page')} <span class="mu" style="color:${MUTE}">to send a code or decline.</span></p>` });
  return send({ to: m.adminTo, subject: `New request: ${r.business}`, text, html, replyTo: r.email });
}

export function notifyAdminOfCredits(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `Email: ${r.email || '-'}`, `Assistant messages used: ${r.used ?? '-'}`];
  const what = r.out ? 'This client has used all the AI included for them, BaseLattice has stopped, and they asked us to contact them.' : 'A workspace owner requested more AI credits.', page = r.out ? 'clients' : 'pilots';
  const text = `${what}\n\n${lines.join('\n')}\n\n${r.out ? 'Add AI in the client’s sheet' : 'Add credits'}: ${base}/admin#${page}`;
  const html = wrap({ site: base, title: `AI credit request: ${r.business || 'a workspace'}`, eyebrow: 'Admin', preheader: 'Credit request', body: `
<p class="tx" style="${P}">${esc(what)}</p>
<p class="tx" style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0">${adminLink(`${base}/admin#${page}`, r.out ? 'Open clients in admin' : 'Open workspaces in admin')}</p>` });
  return send({ to: m.adminTo, subject: `AI credit request: ${r.business || 'a workspace'}`, text, html });
}

/* A short update for the workspace owner (module ready to test, import needs attention, a request is live…). */
export function renderOwnerNotice({ name, title, text, link, button = 'Open my workspace', site = SITE() }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const plain = `${hi}\n\n${text}\n\n${button}: ${link}${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Your workspace', preheader: text.slice(0, 120), body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(text)}</p>
${btn(link, button, '8px 0 8px')}` });
  return { subject: title, text: plain, html };
}
export const sendOwnerNotice = ({ to, ...rest }) => send({ to, ...renderOwnerNotice(rest) });
/* Case 02, row 13: an interview already going was stopped by an AI limit. Sent at most once an hour. */
export function notifyAdminOfLimit(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const cap = { daily: 'the daily AI budget', monthly: 'the monthly AI budget', onboarding_day: 'today’s onboarding AI budget' }[r.code] || 'an AI budget';
  const lines = [`Business: ${r.business || '-'}`, `Stopped by: ${cap}`, `Answers so far: ${r.answers ?? '-'}`, `BaseLattice can go on: ${r.when || '-'}`];
  const text = `An interview already going was stopped by ${cap}. Raise the limit, or write to the customer.\n\n${lines.join('\n')}\n\nAI cost and limits: ${base}/admin#cost`;
  const html = wrap({ site: base, title: `Interview stopped: ${r.business || 'a customer'}`, eyebrow: 'Admin', preheader: `Stopped by ${cap}`, body: `
<p class="tx" style="${P}">An interview already going was stopped by ${esc(cap)}. Raise the limit, or write to the customer.</p>
<p class="tx" style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0">${adminLink(`${base}/admin#cost`, 'Open AI cost and limits')}</p>` });
  return send({ to: m.adminTo, subject: `Interview stopped by an AI limit: ${r.business || 'a customer'}`, text, html });
}
export function notifyAdminOfIncident(r, base = SITE()) {
  if (!m.adminTo) return Promise.resolve({ sent: false, reason: 'MAIL_ADMIN_TO is not set.' });
  const lines = [`Business: ${r.business || '-'}`, `File: ${r.file || '-'}`, `Rows affected: ${r.rows ?? '-'}`, `Error: ${r.error || '-'}`];
  const text = `An import needs review.\n\n${lines.join('\n')}\n\nOpen the incident queue: ${base}/admin#incidents`;
  const html = wrap({ site: base, title: `Import incident: ${r.business || 'a workspace'}`, eyebrow: 'Admin', preheader: r.error || 'Import incident', body: `
<p class="tx" style="${P}">${lines.map(esc).join('<br>')}</p>
<p style="margin:0">${adminLink(`${base}/admin#incidents`, 'Open the incident queue')}</p>` });
  return send({ to: m.adminTo, subject: `Import incident: ${r.business || 'a workspace'}`, text, html });
}

/* Students programme: the invitation to the students portal (students.baselattice.com). The link
   is single-use and opens the portal (on a phone or a computer), where the student fills in their dates and
   hours and chooses a password. */
export function renderStudentInvite({ name, link, expiresAt, track, firstDay, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const until = expiryLabel(expiresAt);
  const title = first ? `Welcome on board, ${first}!` : 'Welcome on board!';
  const welcome = `Today is your first day in the BaseLattice student internship programme${firstDay ? ` (${firstDay})` : ''}. Your day starts at 10:00 am.`;
  const area = track ? ` You’ll start in ${track}.` : '';
  const day = 'Each day you’ll do a short standup with BaseLattice, our AI teammate, work through your week’s tasks and send a short end-of-day note by 4:30 pm.';
  const steps = ['Open the link on your phone or computer.', 'Check your dates (Monday to Friday) and hours (10:00 am to 5:00 pm), read the internship terms and choose a password.', 'Clock in, watch the onboarding videos, then start your first standup with BaseLattice.'];
  const linkNote = until ? `The link works once, until ${until}.` : 'The link works once.';
  const text = `${hi}

${welcome}${area}

${day}

To get started:
${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Open the students portal: ${link}
${linkNote} Keep it private.

We’re glad to have you with us.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Student internship programme', preheader: 'Today is your first day. Here’s how to get started.', body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(welcome)}${esc(area)}</p>
<p class="tx" style="${P}">${esc(day).replace('BaseLattice', rodo)}</p>
<p class="tx" style="${P};margin-bottom:8px">${strong('To get started:')}</p>
<ol class="tx" style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.7;color:${TEXT}">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
${btn(link, 'Open the students portal', '8px 0 18px')}
<p class="mu" style="${P};font-size:12.5px;color:${MUTE}">${esc(linkNote)} Keep it private.</p>
<p class="tx" style="${P}">We’re glad to have you with us.</p>
${signoff}` });
  return { subject: first ? `Welcome on board, ${first}: your first day at BaseLattice` : 'Welcome on board: your first day at BaseLattice', text, html };
}
export const sendStudentInvite = ({ to, ...rest }) => send({ to, ...renderStudentInvite(rest) });

/* The free course (24 Dec 2026, Paid marketing): the only email a course learner gets before they
   start. No dates, letter or tasks: the single-use link opens the portal, they choose a password
   and press play on video 1. */
/* watch: a private course that is only watched (Under the hood): no tests, any order. */
export function renderStudentCourseInvite({ name, email = '', link, expiresAt, course, videos = 9, assignments = 0, chatFirst = false, watch = false, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const until = expiryLabel(expiresAt);
  const kind = watch ? 'course' : 'free course';
  const title = first ? `Your ${kind} is ready, ${first}` : `Your ${kind} is ready`;
  const intro = `You are invited to a ${watch ? 'private' : 'free'} course from BaseLattice: ${course}. Here is your own link to the BaseLattice students portal, where the course is.`;
  const about = watch ? `It is ${videos} videos. Watch them in any order, at your own pace, on your phone or computer. There are no tests.` : `It is ${videos} short videos, explained in Malayalam with every business term in English. After each video there is a short test: 5 questions and one written answer, which BaseLattice, our AI teammate, marks. 8 out of 10 passes and opens the next video.${assignments ? ` There are also ${assignments} assignments: real work for your job, such as making a report, which BaseLattice marks too.` : ''} Pass all ${videos} tests and you get a certificate.`;
  const steps = [
    'Open the students portal with the link below, on your phone or computer.',
    email ? `Your username is your email address: ${email}` : 'Your username is your email address, the one this email came to.',
    'Check your name and choose a password. After that, sign in with your email and that password, any time.',
    watch ? 'Press play on any video. Watch at your own pace, as often as you like.' : chatFirst ? 'Have a short chat with BaseLattice about your work: what goes well and what feels hard. Then press play on video 1, and watch at your own pace, as often as you like.'
      : 'Press play on video 1. Watch at your own pace, as often as you like.',
  ];
  const linkNote = until ? `The link works once, until ${until}.` : 'The link works once.';
  const free = watch ? 'The videos are private: each link works for one hour, and only after you sign in.' : 'The course is free. It is not an internship, and there is nothing to pay.';
  const best = first ? `All the best, ${first}!` : 'All the best!';
  const text = `${hi}

${intro}

${about}

To start:
${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Open the students portal: ${link}
${linkNote} Keep it private.

${free}

${best}

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: watch ? 'Private course' : 'Free course', preheader: 'Your link to the students portal: set your password and start.', body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(intro)}</p>
<p class="tx" style="${P}">${esc(about).replace('BaseLattice', rodo)}</p>
<p class="tx" style="${P};margin-bottom:8px">${strong('To start:')}</p>
<ol class="tx" style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.7;color:${TEXT}">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
${btn(link, 'Open the students portal', '8px 0 18px')}
<p class="mu" style="${P};font-size:12.5px;color:${MUTE}">${esc(linkNote)} Keep it private.</p>
<p class="tx" style="${P}">${esc(free)}</p>
<p class="tx" style="${P}">${strong(best)}</p>
${signoff}` });
  return { subject: first ? `${first}, your ${kind} is ready: ${course.split(' · ')[0]}` : `Your ${kind} is ready: ${course.split(' · ')[0]}`, text, html };
}
export const sendStudentCourseInvite = ({ to, ...rest }) => send({ to, ...renderStudentCourseInvite({ email: to, ...rest }) });

/* A student forgot their password (or the team sent a reset): a one-use link to choose a new one. */
export function renderStudentReset({ name, link, expiresAt, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const until = expiryLabel(expiresAt);
  const why = 'Here is your link to choose a new password for the BaseLattice students portal. Your work, tasks and videos stay as they are.';
  const linkNote = until ? `The link works once, until ${until}.` : 'The link works once.';
  const notYou = 'If you did not ask for this, you can ignore this email. Your password stays the same.';
  const text = `${hi}

${why}

Choose a new password: ${link}
${linkNote} Keep it private.

${notYou}

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title: 'Choose a new password', eyebrow: 'Student internship programme', preheader: 'Your link to choose a new password.', body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(why)}</p>
${btn(link, 'Choose a new password', '8px 0 18px')}
<p class="mu" style="${P};font-size:12.5px;color:${MUTE}">${esc(linkNote)} Keep it private.</p>
<p class="tx" style="${P}">${esc(notYou)}</p>
${signoff}` });
  return { subject: 'Choose a new password for the BaseLattice students portal', text, html };
}
export const sendStudentReset = ({ to, ...rest }) => send({ to, ...renderStudentReset(rest) });

/* A message from the team (admin → Message students, "Also email it"): the same title and text the
   portal pops up, by email, with a button to the portal. Also the free course's evening reminder
   (students-workday.js), with its own eyebrow. */
export function renderStudentMessage({ name, title, body, link, eyebrow = 'Student internship programme', site = SITE() }) {
  const first = firstName(name), hi = first ? `Hi ${first},` : 'Hi there,';
  const paras = String(body || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const text = `${hi}

${title}

${paras.length ? `${paras.join('\n\n')}\n\n` : ''}Open the students portal: ${link}

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow, preheader: (paras[0] || title).slice(0, 120), body: `
<p class="tx" style="${P}">${esc(hi)}</p>
${paras.map(p => `<p class="tx" style="${P}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
${btn(link, 'Open the students portal', '8px 0 24px')}
${signoff}` });
  return { subject: title, text, html };
}
export const sendStudentMessage = ({ to, ...rest }) => send({ to, ...renderStudentMessage(rest) });

/* Sent when the admin creates the student: the account is ready, and the welcome email (with the
   portal link) comes at 9:55 am on the first Monday, in their own time. */
export function renderStudentScheduled({ name, track, start, end, at = '9:55 am', zone = 'India time', site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const title = first ? `Your account is ready, ${first}` : 'Your account is ready';
  const intro = `We’ve created your account for the BaseLattice student internship programme${track ? `, in ${track}` : ''}.`;
  const when = `On ${start}, at ${at} (${zone}), you’ll get your welcome email with the link to the students portal.`;
  const list = [['Starts', start], ['Ends', end], ['Days', 'Monday to Friday'], ['Hours', '10:00 am to 5:00 pm, lunch 1:00 to 2:00 pm'], ['Welcome email', `${start}, ${at}`]];
  const calm = 'There is nothing to do before then. Look out for the email a few minutes before your first day starts.';
  const text = `${hi}

${intro}

${when}

${list.map(([k, v]) => `${k}: ${v}`).join('\n')}

${calm}

See you on ${start.split(' ')[0]}!

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Student internship programme', preheader: `Your welcome email comes on ${start} at ${at}.`, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(intro)}</p>
<p class="tx" style="${P}">${strong(when)}</p>
${box(`${label('Your internship')}${rows(list)}`)}
<p class="tx" style="${P}">${esc(calm)}</p>
<p class="tx" style="${P}">See you on ${esc(start.split(' ')[0])}!</p>
${signoff}` });
  return { subject: `Your BaseLattice internship starts on ${start}`, text, html };
}
export const sendStudentScheduled = ({ to, ...rest }) => send({ to, ...renderStudentScheduled(rest) });

/* ---------- students programme: welcome on board, end-of-day thanks, completion ---------- */
const fmtDay = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => d ? new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '';
const hoursLabel = h => `${Number.isInteger(h) ? h : h.toFixed(h * 10 % 1 ? 2 : 1)} ${h === 1 ? 'hour' : 'hours'}`;
const hmLabel = m => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
// Label and value rows inside a box (the offer, the day, the totals).
const rows = list => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list.map(([k, v, strongRow], i) => `<tr>
<td class="mu" style="padding:${i ? '10px' : '0'} 12px 0 0;font-size:13px;line-height:1.5;color:${MUTE};vertical-align:top;white-space:nowrap">${esc(k)}</td>
<td class="${strongRow ? 'ink' : 'tx'}" align="right" style="padding:${i ? '10px' : '0'} 0 0;font-size:${strongRow ? '16px' : '14px'};line-height:1.5;color:${strongRow ? INK : TEXT};font-weight:${strongRow ? 600 : 400};text-align:right">${esc(v)}</td></tr>`).join('')}</table>`;

export function renderStudentWelcome({ name, offer: o, link, portal, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const title = first ? `Welcome on board, ${first}!` : 'Welcome on board!';
  const intro = `Your account is set up, and your place in the BaseLattice student internship programme as a ${o.role} is confirmed. This is an internship for learning, not a job. BaseLattice is not yet a registered company: your internship letter is given, and your stipend paid, by ${o.issuer || 'its founder'} personally.`;
  const lunch = o.lunch_minutes ? `, less ${o.lunch_minutes} min lunch` : '';
  const list = [
    ['Role', o.role], ['Area', o.track],
    ['Dates', `${fmtDay(o.join_date)} to ${fmtDay(o.end_date)}`], ['Working days', `${o.working_days} (${[0, 6].includes(new Date(`${o.join_date}T12:00:00Z`).getUTCDay()) ? 'your joining day, then Monday to Friday' : 'Monday to Friday'})`],
    ['Daily hours', `${o.start_time} to ${o.end_time}${lunch}: ${hoursLabel(o.daily_hours)}`],
    ['Stipend rate', `${o.money.hourly_rate} an hour`],
    ['Stipend for a full day', o.money.daily_pay], ['Estimated stipend', o.money.estimated_total, true],
  ];
  const note = 'The stipend is paid only for the hours you clock in the portal; the estimate is not a fixed amount. The internship terms you accepted are in your internship letter.';
  const text = `${hi}

${intro}

Your internship
${list.map(([k, v]) => `${k}: ${v}`).join('\n')}

${note}

Your internship letter: ${link}
The students portal: ${portal}

Each day: clock in, do a short standup with BaseLattice, take your lunch, send your end-of-day note by 4:30 pm and clock out.

We’re glad to have you with us.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Your internship', preheader: `You’re in: ${o.role}, ${o.working_days} working days.`, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(intro)}</p>
${box(`${label('Your internship')}${rows(list)}`)}
<p class="mu" style="${P};font-size:12.5px;color:${MUTE}">${esc(note)}</p>
${btn(link, 'View your internship letter', '4px 0 14px')}
<p class="tx" style="${P}">You can open your internship letter, print it or save it as a PDF at any time. Your daily work happens in the <a href="${esc(portal)}" class="lnk" style="color:${ACCENT}">students portal</a>: clock in, a short standup with ${rodo}, lunch, your end-of-day note by 4:30 pm, then clock out.</p>
<p class="tx" style="${P}">We’re glad to have you with us.</p>
${signoff}` });
  return { subject: first ? `Welcome on board, ${first}: your BaseLattice internship` : 'Welcome on board: your BaseLattice internship', text, html };
}
export const sendStudentWelcome = ({ to, ...rest }) => send({ to, ...renderStudentWelcome(rest) });

export function renderStudentDayThanks({ name, date, did, learned, worked_minutes = 0, late = false, portal, site = SITE() }) {
  const first = firstName(name);
  const friday = date && new Date(`${date}T12:00:00Z`).getUTCDay() === 5;
  const title = first ? `Thanks for today, ${first}.` : 'Thanks for today.';
  const bye = friday ? 'Have a restful weekend. See you on Monday.' : 'Rest well. See you tomorrow.';
  const lateNote = late ? 'A gentle reminder: end-of-day notes are due by 4:30 pm.' : '';
  const worked = worked_minutes ? `You’ve worked ${hmLabel(worked_minutes)} so far today. Remember to clock out when you finish.` : '';
  const text = `${first ? `Hi ${first},` : 'Hi there,'}

Your end-of-day note for ${fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' })} is in. Thank you for your work today.
${worked ? `\n${worked}\n` : ''}
What you did: ${did || '—'}
What you learned: ${learned || '—'}
${lateNote ? `\n${lateNote}\n` : ''}
${bye}

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' }) || 'End of day', preheader: 'Your end-of-day note is in. Thank you for today.', body: `
<p class="tx" style="${P}">Your end-of-day note is in. Thank you for your work today.${worked ? ` ${esc(worked)}` : ''}</p>
${box(`${label('What you did')}<p class="tx" style="margin:0 0 16px;font-size:14px;line-height:1.65;color:${TEXT}">${esc(did || '—')}</p>${label('What you learned')}<p class="tx" style="margin:0;font-size:14px;line-height:1.65;color:${TEXT}">${esc(learned || '—')}</p>`)}
${lateNote ? `<p class="mu" style="${P};font-size:13px;color:${MUTE}">${esc(lateNote)}</p>` : ''}
<p class="tx" style="${P}">${esc(bye)}</p>
<p class="mu" style="margin:0;font-size:15px;line-height:1.6;color:${MUTE}">${rodo} and the BaseLattice team</p>` });
  return { subject: `Thanks for today${first ? `, ${first}` : ''}: your note is in`, text, html };
}
export const sendStudentDayThanks = ({ to, ...rest }) => send({ to, ...renderStudentDayThanks(rest) });

export function renderStudentCompletion({ name, role, from, to_date, stats, report, certificate, contribution, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const title = first ? `Thank you, ${first}. Congratulations!` : 'Thank you. Congratulations!';
  const intro = `You’ve completed the BaseLattice student internship programme as an ${role}${from ? `, from ${fmtDay(from)} to ${fmtDay(to_date)}` : ''}.`;
  const list = [['Days present', String(stats.days_present)], ['Hours worked', hoursLabel(stats.hours)], ['End-of-day notes', String(stats.notes)], ['Tasks finished', String(stats.tasks_done)], [stats.log_label, String(stats.log_entries)]];
  const text = `${hi}

${intro}

${report.summary}

Your contributions:
${report.highlights.map(h => `- ${h}`).join('\n')}

Your experience certificate: ${certificate}
Your contribution report: ${contribution}

${report.thanks}

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Internship complete', preheader: `Your ${role} certificate and contribution report are ready.`, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(intro)}</p>
<p class="tx" style="${P}">${esc(report.summary)}</p>
${box(`${label('Your internship in numbers')}${rows(list)}`)}
${report.highlights.length ? `<p class="tx" style="${P};margin-bottom:8px">${strong('What you contributed')}</p>
<ul class="tx" style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.7;color:${TEXT}">${report.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
${btn(certificate, 'View your certificate', '8px 0 12px')}
<p class="tx" style="${P}"><a href="${esc(contribution)}" class="lnk" style="color:${ACCENT};font-weight:600">Read your contribution report &rarr;</a></p>
<p class="mu" style="${P};font-size:12.5px;color:${MUTE}">Both open on any device. Print them or save them as a PDF for your records.</p>
<p class="tx" style="${P}">${esc(report.thanks)}</p>
${signoff}` });
  return { subject: `Congratulations${first ? `, ${first}` : ''}: your BaseLattice internship certificate`, text, html };
}
export const sendStudentCompletion = ({ to, ...rest }) => send({ to, ...renderStudentCompletion(rest) });

/* The free course is passed (every test): the certificate link, sent by itself with the last pass. */
export function renderStudentCourseDone({ name, course, videos, average, total = 10, no, certificate, portal, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const title = first ? `Congratulations, ${first}!` : 'Congratulations!';
  const intro = `You passed all ${videos} tests of the free course ${course}, with an average score of ${average} out of ${total}.`;
  const check = `The certificate number is ${no}. Anyone can check it at ${site}/students?verify=${no}.`;
  const text = `${hi}

${intro}

Your course certificate: ${certificate}

${check}

You can watch the videos again any time in the portal: ${portal}

Well done.

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title, eyebrow: 'Course complete', preheader: 'Your course certificate is ready.', body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(intro)}</p>
${btn(certificate, 'View your certificate', '8px 0 12px')}
<p class="mu" style="${P};font-size:12.5px;color:${MUTE}">It opens on any device. Print it or save it as a PDF for your records. ${esc(check)}</p>
<p class="tx" style="${P}">You can watch the videos again any time in <a href="${esc(portal)}" class="lnk" style="color:${ACCENT};font-weight:600">the portal</a>.</p>
<p class="tx" style="${P}">Well done.</p>
${signoff}` });
  return { subject: `Congratulations${first ? `, ${first}` : ''}: your course certificate`, text, html };
}
export const sendStudentCourseDone = ({ to, ...rest }) => send({ to, ...renderStudentCourseDone(rest) });

/* A stipend payment: what was paid, when and how, and the private link to the receipt. */
export function renderStudentReceipt({ name, amount, paid_on, method, reference, no, link, portal, site = SITE() }) {
  const first = firstName(name);
  const hi = first ? `Hi ${first},` : 'Hi there,';
  const intro = `Your stipend payment of ${amount} was sent on ${fmtDay(paid_on)} by ${method}.`;
  const list = [['Amount', amount], ['Paid on', fmtDay(paid_on)], ['How', method], ...(reference ? [['Reference', reference]] : []), ['Receipt no.', no]];
  const check = 'When the money reaches you, open the receipt in the students portal (Profile) and press “I received this”. If it has not arrived within 3 working days, email hello@baselattice.com.';
  const text = `${hi}

${intro}

${list.map(([k, v]) => `${k}: ${v}`).join('\n')}

Your receipt: ${link}

${check}

The BaseLattice team${textFooter(site)}`;
  const html = wrap({ site, title: `Your stipend: ${amount}`, eyebrow: 'Stipend payment', preheader: `${amount} sent on ${fmtDay(paid_on)} by ${method}.`, body: `
<p class="tx" style="${P}">${esc(hi)}</p>
<p class="tx" style="${P}">${esc(intro)}</p>
${box(`${label('Payment')}${rows(list)}`)}
${btn(link, 'View your receipt', '8px 0 20px')}
<p class="mu" style="${P};font-size:13px;color:${MUTE}">${esc(check)}</p>
${signoff}` });
  return { subject: `Your BaseLattice stipend: ${amount} sent`, text, html };
}
export const sendStudentReceipt = ({ to, ...rest }) => send({ to, ...renderStudentReceipt(rest) });

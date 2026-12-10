/* Local test server with sample data, one per module so they can run side by side:
     npm run dev:website   → http://localhost:3101
     npm run dev:admin     → http://localhost:3102
     npm run dev:pilot     → http://localhost:3103
   Data lives in memory (reset on every restart), AI answers are canned (no cost), no email is sent.
   The server restarts by itself when you save a file. Open the printed phone link on the same Wi‑Fi. */
import os from 'node:os';

const PORTS = { website: 3101, admin: 3102, pilot: 3103 };
const module = process.argv[2] in PORTS ? process.argv[2] : 'website';
const port = Number(process.env.PORT) || PORTS[module];
const lan = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal)?.address;
const site = `http://${lan || 'localhost'}:${port}`;
const ADMIN_PASSWORD = 'local-admin-pass', PILOT_PASSWORD = 'local-pilot-pass';

// Set before the app loads, so nothing from .env (live AI key, AWS table, email) is used.
Object.assign(process.env, {
  PORT: String(port), AI_MODE: 'mock', STORE: 'memory', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD, SESSION_SECRET: 'local-dev-secret-'.padEnd(48, 'x'), PUBLIC_URL: site, GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { startLocalRodoWatch } = await import('../server/rodo-agent.js');
startLocalRodoWatch();
const { SAMPLE_PLAN, SAMPLE_INTERVIEW } = await import('./dev-data.mjs');

/* ---------- sample data ---------- */
const days = n => new Date(Date.now() + n * 864e5).toISOString();
await store.createRequest({ name: 'Omar', email: 'omar@example.com', business: 'Omar Interiors', sector: 'Construction or interiors', note: 'Fit-outs for clinics.', offer: 'pilot' });
await store.createRequest({ name: 'Lina', email: 'lina@example.com', business: 'Lina Florals', sector: 'Retail', note: '', offer: 'plan' });
// A fresh code, to walk the interview from the start.
const fresh = await store.createInvite({ label: 'Test interview', name: 'Test', max_sessions: 20, budget_usd: null, expires_at: days(30) });
// An owner halfway through the interview (shows in admin → Onboardings).
const mid = await store.createInvite({ label: 'Nadia Cakes', max_sessions: 1, budget_usd: null, expires_at: days(30), name: 'Nadia' });
const midToken = store.randomToken();
const midSession = await store.createSession(midToken, mid.code, 'Nadia Cakes');
await store.updateSession(midSession.id, { status: 'interview', consent_at: days(0), turns: SAMPLE_INTERVIEW.filter(m => m.role === 'user').length });
for (const m of SAMPLE_INTERVIEW) await store.addMessage(midSession.id, m.role, m.content, m.section || null);
// An owner with a confirmed plan, so a pilot and workspace exist.
const done = await store.createInvite({ label: 'Sara Bakes', max_sessions: 1, budget_usd: null, expires_at: days(30), email: 'sara@example.com', name: 'Sara' });
const doneToken = store.randomToken();
const doneSession = await store.createSession(doneToken, done.code, 'Sara Bakes');
await store.addFramework(doneSession.id, 1, JSON.stringify(SAMPLE_PLAN));
await store.updateSession(doneSession.id, { status: 'framework', business_name: 'Sara Bakes' });

const server = app.listen(port, async () => {
  // The owner checks every assumption before confirming; the sample owner says each one is right.
  const checks = Object.fromEntries(SAMPLE_PLAN.assumptions.map((_, i) => [i, 'right']));
  await fetch(`http://localhost:${port}/api/session/review`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `bl_s=${doneToken}` }, body: JSON.stringify({ version: 1, checks }) });
  const r = await fetch(`http://localhost:${port}/api/session/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `bl_s=${doneToken}` }, body: '{}' });
  // Sign in once with the one-use link and set a fixed password, so the pilot can sign in any time.
  const token = new URL((await r.json()).access.url).searchParams.get('token');
  const signed = await fetch(`http://localhost:${port}/api/pilot/access/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  const cookie = signed.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const login = await (await fetch(`http://localhost:${port}/api/pilot/password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ password: PILOT_PASSWORD }) })).json();
  const lines = {
    website: [`Home page          ${site}/`, `Request page       ${site}/start`, `Pilot request      ${site}/start?offer=pilot`],
    admin: [`Admin              ${site}/admin`, `Admin password     ${ADMIN_PASSWORD}   (local only)`],
    pilot: [`New interview      ${site}/start?code=${fresh.code}`, `Mid interview      ${site}/resume/${midToken}`, `Pilot sign-in      ${login.login?.url || '(could not create)'}`, `  email / password  ${login.login?.email} / ${PILOT_PASSWORD}   (local only)`, `First-time link    admin → Pilots → Get a sign-in link`],
  };
  const order = [module, ...Object.keys(lines).filter(k => k !== module)];
  console.log(`\nBaseLattice ${module.toUpperCase()} test server · sample data · canned AI · no email\n`);
  for (const k of order) { console.log(k === module ? `${k}:` : `${k} (also available):`); lines[k].forEach(l => console.log('  ' + l)); }
  console.log(lan ? `\nOn your phone (same Wi-Fi) the same links work as shown.` : '');
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy: is this module's test server already running?` : e.message); process.exit(1); });

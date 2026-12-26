/* AWS Lambda entry points.
   - api:    the /api/* and /resume/* requests of one app, through API Gateway (HTTP API).
             APP_NAME picks the app (website, pilot or admin); without it all three run together
             (the original single-server setup, kept until every app has moved to its own stack).
   - worker: drafts a plan in the background (invoked by api, may run for several minutes).
   Secrets live in SSM Parameter Store (SecureString) and are read once per cold start. */
import { SSMClient, GetParametersCommand } from '@aws-sdk/client-ssm';

const SECRETS = { anthropic_api_key: 'ANTHROPIC_API_KEY', admin_password: 'ADMIN_PASSWORD', session_secret: 'SESSION_SECRET', google_tts_key: 'GOOGLE_TTS_KEY' };

async function loadSecrets() {
  if (process.env.SKIP_SSM === '1') return; // local tests of the bundle pass secrets as variables
  const prefix = process.env.SECRETS_PREFIX || '/baselattice';
  // The Anthropic Admin API key reads the organization's bill, and Apple's push key sends BL Admin's
  // alerts (server/admin-push.js): only the admin app gets them.
  const wanted = { ...SECRETS, ...(['admin', undefined, ''].includes(process.env.APP_NAME) && {
    anthropic_admin_key: 'ANTHROPIC_ADMIN_KEY', apns_key: 'APNS_KEY', apns_key_id: 'APNS_KEY_ID', apns_team_id: 'APNS_TEAM_ID' }),
    // BaseLattice's Meta app, for the owner's own WhatsApp and Instagram connect (connectors.js, meta.js): the pilot app.
    ...(['pilot', undefined, ''].includes(process.env.APP_NAME) && {
      meta_app_id: 'META_APP_ID', meta_app_secret: 'META_APP_SECRET', meta_wa_config_id: 'META_WA_CONFIG_ID', meta_verify_token: 'META_VERIFY_TOKEN', ig_app_id: 'IG_APP_ID', ig_app_secret: 'IG_APP_SECRET' }) };
  const names = Object.keys(wanted).map(k => `${prefix}/${k}`);
  const r = await new SSMClient({}).send(new GetParametersCommand({ Names: names, WithDecryption: true }));
  for (const p of r.Parameters || []) process.env[wanted[p.Name.slice(prefix.length + 1)]] = p.Value;
  if (r.InvalidParameters?.length) console.warn('Missing SSM parameters:', r.InvalidParameters.join(', '));
}

/* Photos, PDFs and other files go back as bytes (base64 to API Gateway); without this they were sent as text and broke. */
export const binaryReply = headers => /^(image\/(?!svg)|audio\/|video\/|font\/|application\/(pdf|octet-stream|zip|vnd\.|msword|x-))/i.test(String(headers['content-type'] || '')) || /gzip|deflate|br/.test(String(headers['content-encoding'] || ''));

let ready;
const boot = () => (ready ||= (async () => {
  await loadSecrets();
  const name = process.env.APP_NAME;
  const [{ createApp, APP_NAMES }, { runGeneration }, { default: serverless }] = await Promise.all([import('./apps.js'), import('./generate.js'), import('serverless-http')]);
  const app = name ? createApp([name]) : createApp(APP_NAMES, { pages: true });
  return { http: serverless(app, { binary: binaryReply }), runGeneration };
})().catch(err => {
  // Settings are read once when the code loads, so a server that started without them (for
  // example before a secret was stored) cannot recover in place. Exit after replying, and AWS
  // starts a fresh server for the next request, which reads the secrets again.
  console.error('Startup failed; a fresh server will start for the next request.', err.message);
  setTimeout(() => process.exit(1), 100);
  throw err;
}));

/* The front door (core template.yaml) shows its "page not found" for any 403, for the site's missing files,
   and that hid every "only the owner can…" message from the pages and the apps ("We could not save that").
   So a refusal leaves the API as 422, with the same message in its body; local servers and tests keep 403. */
export const frontDoorStatus = status => (status === 403 ? 422 : status);

export async function api(event, context) {
  const res = await (await boot()).http(event, context);
  res.statusCode = frontDoorStatus(res.statusCode);
  // A single cookie comes back as a plain header; HTTP API expects every cookie in "cookies".
  const one = res.headers?.['set-cookie'];
  if (one) { res.cookies = [...(res.cookies || []), one]; delete res.headers['set-cookie']; }
  return res;
}
/* Every 5 minutes. Students app: send the welcome emails that are due (9:55 am on a student's first
   Monday, in their own time). Admin app: send new Home feed cards to BL Admin as push alerts. */
export const timer = async event => {
  await boot();
  if (event?.kind === 'students-mail') { const { sendDueStudentMail } = await import('./students.js'); return sendDueStudentMail(); }
  if (event?.kind === 'admin-push') { const { sendDuePush } = await import('./admin-push.js'); return sendDuePush(); }
  return null;
};
export const worker = async (event, context) => {
  await boot();
  if (event.kind === 'rodo-message') {
    const { runAssistantJob } = await import('./assistant.js');
    return runAssistantJob(String(event.sessionId || ''), String(event.jobId || ''));
  }
  if (event.kind === 'made-design') {
    const { runMadeDesign } = await import('./made.js');
    return runMadeDesign(String(event.sessionId || ''), String(event.jobId || ''));
  }
  if (event.kind === 'connector-message') {
    const { runConnectorMessage } = await import('./connectors.js');
    return runConnectorMessage(String(event.sessionId || ''), String(event.key || ''));
  }
  if (event.kind === 'rodo-watch') {
    const { runRodoWatch } = await import('./rodo-agent.js');
    return runRodoWatch(String(event.sessionId || ''), { manual: event.manual === true });
  }
  if (event.kind === 'made-run') {
    const { runModule } = await import('./made-runs.js');
    return runModule(String(event.sessionId || ''), String(event.key || ''), String(event.jobId || ''), { by: 'owner' });
  }
  if (event.kind === 'made-run-due') {
    const { runDueModules } = await import('./made-runs.js');
    return runDueModules(String(event.sessionId || ''));
  }
  if (event.kind === 'rodo-watch-sweep') {
    const [{ runScheduledRodoWatch }, { LambdaClient, InvokeCommand }] = await Promise.all([import('./rodo-agent.js'), import('@aws-sdk/client-lambda')]);
    const client = new LambdaClient({});
    const send = payload => client.send(new InvokeCommand({ FunctionName: context.functionName, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify(payload)) }));
    // The daily Rodo runs of made modules (SPEC 10a) share the hourly sweep.
    await import('./made-runs.js').then(m => m.runScheduledMadeRuns({ invoke: id => send({ kind: 'made-run-due', sessionId: id }) })).catch(e => console.error('made runs sweep failed', e?.message));
    return runScheduledRodoWatch({ invoke: id => client.send(new InvokeCommand({ FunctionName: context.functionName, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify({ kind: 'rodo-watch', sessionId: id })) })) });
  }
  return (await boot()).runGeneration(String(event.sessionId || ''));
};

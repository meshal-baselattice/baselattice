/* AWS Lambda entry points.
   - api:    every /api/* and /resume/* request, through API Gateway (HTTP API).
   - worker: drafts a plan in the background (invoked by api, may run for several minutes).
   Secrets live in SSM Parameter Store (SecureString) and are read once per cold start. */
import { SSMClient, GetParametersCommand } from '@aws-sdk/client-ssm';

const SECRETS = { anthropic_api_key: 'ANTHROPIC_API_KEY', admin_password: 'ADMIN_PASSWORD', session_secret: 'SESSION_SECRET' };

async function loadSecrets() {
  if (process.env.SKIP_SSM === '1') return; // local tests of the bundle pass secrets as variables
  const prefix = process.env.SECRETS_PREFIX || '/baselattice';
  const names = Object.keys(SECRETS).map(k => `${prefix}/${k}`);
  const r = await new SSMClient({}).send(new GetParametersCommand({ Names: names, WithDecryption: true }));
  for (const p of r.Parameters || []) process.env[SECRETS[p.Name.slice(prefix.length + 1)]] = p.Value;
  if (r.InvalidParameters?.length) console.warn('Missing SSM parameters:', r.InvalidParameters.join(', '));
}

let ready;
const boot = () => (ready ||= (async () => {
  await loadSecrets();
  const [{ app }, { runGeneration }, { default: serverless }] = await Promise.all([import('./app.js'), import('./generate.js'), import('serverless-http')]);
  return { http: serverless(app), runGeneration };
})().catch(err => { ready = null; throw err; }));

export async function api(event, context) {
  const res = await (await boot()).http(event, context);
  // A single cookie comes back as a plain header; HTTP API expects every cookie in "cookies".
  const one = res.headers?.['set-cookie'];
  if (one) { res.cookies = [...(res.cookies || []), one]; delete res.headers['set-cookie']; }
  return res;
}
export const worker = async event => { await (await boot()).runGeneration(String(event.sessionId || '')); };

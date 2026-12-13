/* One-time: store the Anthropic Admin API key that lets the admin page show the real Anthropic bill.
   Create the key in the Anthropic Console (Settings → Admin keys; it starts with sk-ant-admin).
   Run this yourself in the Terminal app, so the key never appears anywhere else:
     npm run setup:admin-key   → the live site (/baselattice)
   Then redeploy the admin app (npm run deploy:admin) so it reads the key. Only the admin app loads it. */
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm';
import Anthropic from '@anthropic-ai/sdk';

process.env.AWS_PROFILE ||= 'baselattice';
if (!process.stdin.isTTY) { console.error('Run this in your own Terminal window.'); process.exit(1); }

/* Reads a line without showing it. Typed or pasted characters are never echoed. */
function ask(question) {
  return new Promise(resolve => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let v = '';
    const onData = chunk => {
      for (const ch of chunk.replace(/\x1b\[20[01]~/g, '')) {
        if (ch === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(1); }
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData);
          process.stdout.write(v ? ' (received)\n' : '\n');
          return resolve(v.trim());
        }
        if (ch === '\u007f' || ch === '\b') { v = v.slice(0, -1); continue; }
        v += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const key = await ask('Anthropic Admin API key for the LIVE site (hidden): ');
if (!key.startsWith('sk-ant-admin')) { console.error('That does not look like an Admin API key (they start with "sk-ant-admin"). A normal API key cannot read the bill.'); process.exit(1); }

// Check the key can read this month's cost before saving it.
try {
  const start = `${new Date().toISOString().slice(0, 7)}-01T00:00:00Z`;
  await new Anthropic({ apiKey: key }).beta.organization.analytics.cost.list({ starting_at: start, limit: 1 });
} catch (e) {
  console.error(`Anthropic did not accept the key (${e?.status || 'no response'}). Check you copied the whole Admin key, and that your account is an admin of the organization.`);
  process.exit(1);
}

await new SSMClient({ region: 'us-east-1' }).send(new PutParameterCommand({ Name: '/baselattice/anthropic_admin_key', Value: key, Type: 'SecureString', Overwrite: true }));
console.log('Key works and is saved in AWS Parameter Store (us-east-1, /baselattice/anthropic_admin_key).');
console.log('Now redeploy the admin app: npm run deploy:admin');

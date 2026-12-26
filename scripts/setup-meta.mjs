/* One-time: store BaseLattice's Meta app keys in AWS Parameter Store, so owners can connect WhatsApp and Instagram
   by themselves (server/meta.js, docs/connectors-meta-setup.md). Run it yourself in the Terminal app:
     npm run setup:meta        → the live site (/baselattice)
     npm run setup:meta:test   → the online test site (/baselattice-test)
   Secrets are typed without showing. Leave a line empty to keep what is saved. Then deploy the pilot app
   (npm run deploy:pilot or deploy:pilot:test): keys are read when its server starts. */
import crypto from 'node:crypto';
import readline from 'node:readline';
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm';

process.env.AWS_PROFILE ||= 'baselattice';
if (!process.stdin.isTTY) { console.error('Run this in your own Terminal window.'); process.exit(1); }

function ask(question, { hidden = false } = {}) {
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
          process.stdout.write(hidden ? (v ? ' (received)\n' : '\n') : '\n');
          return resolve(v.trim());
        }
        if (ch === '\u007f' || ch === '\b') { if (v) { v = v.slice(0, -1); if (!hidden) process.stdout.write('\b \b'); } continue; }
        v += ch;
        if (!hidden) process.stdout.write(ch);
      }
    };
    stdin.on('data', onData);
  });
}

const TEST = process.argv[2] === 'test';
const PREFIX = TEST ? '/baselattice-test' : '/baselattice';
const ssm = new SSMClient({ region: 'us-east-1' });
const put = (name, value) => ssm.send(new PutParameterCommand({ Name: `${PREFIX}/${name}`, Value: value, Type: 'SecureString', Overwrite: true }));

console.log(`BaseLattice's Meta app keys for ${TEST ? 'the test site' : 'the live site'} (${PREFIX}). Empty keeps what is saved.\n`);
const fields = [
  ['meta_app_id', 'Meta app ID (App settings › Basic): ', /^\d{6,20}$/, false],
  ['meta_app_secret', 'Meta app secret (App settings › Basic, Show): ', /^[a-f0-9]{32}$/i, true],
  ['meta_wa_config_id', 'WhatsApp Embedded Signup configuration ID (Facebook Login for Business › Configurations): ', /^\d{6,20}$/, false],
  ['ig_app_id', 'Instagram app ID (Instagram › API setup with Instagram login): ', /^\d{6,20}$/, false],
  ['ig_app_secret', 'Instagram app secret (same page, Show): ', /^[a-f0-9]{32}$/i, true],
];
let saved = 0;
for (const [name, question, shape, hidden] of fields) {
  const v = await ask(question, { hidden });
  if (!v) continue;
  if (!shape.test(v)) { console.error(`  That does not look right, so it was not saved. Run this again for ${name}.`); continue; }
  await put(name, v); saved++;
}
const verify = crypto.randomBytes(24).toString('base64url');
const makeToken = (await ask('Make a new webhook verify token? (y/N): ')).toLowerCase() === 'y';
if (makeToken) { await put('meta_verify_token', verify); saved++; console.log(`\nWebhook verify token (paste it in the Meta app's webhook settings now; it is not shown again):\n  ${verify}\n`); }
console.log(`Saved ${saved} value${saved === 1 ? '' : 's'}. Now deploy the pilot app: npm run deploy:pilot${TEST ? ':test' : ''}`);

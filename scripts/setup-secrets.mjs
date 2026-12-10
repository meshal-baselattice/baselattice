/* One-time: store the secrets in AWS Parameter Store (encrypted).
   Run it yourself in the Terminal app, so the values never appear anywhere else:
     npm run setup:secrets        → the live site (/baselattice)
     npm run setup:secrets:test   → the online test site (/baselattice-test); the AI key is optional there */
import crypto from 'node:crypto';
import readline from 'node:readline';
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm';

// Uses the AWS profile named "baselattice" (aws configure --profile baselattice) unless AWS_PROFILE says otherwise.
process.env.AWS_PROFILE ||= 'baselattice';
if (!process.stdin.isTTY) { console.error('Run this in your own Terminal window.'); process.exit(1); }

/* Reads a line without showing it. Typed or pasted characters are never echoed. */
function ask(question) {
  return new Promise(resolve => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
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

const TEST = process.argv[2] === 'test';
const PREFIX = TEST ? '/baselattice-test' : '/baselattice';
const ssm = new SSMClient({ region: 'us-east-1' });
const put = (name, value) => ssm.send(new PutParameterCommand({ Name: `${PREFIX}/${name}`, Value: value, Type: 'SecureString', Overwrite: true }));

if (TEST) console.log('Secrets for the TEST site. The test site uses canned AI unless AI_MODE=live in deploy/settings.test.env.\n');
const key = await ask(TEST ? 'Anthropic API key for the test site (hidden; press Enter to skip, canned AI needs none): ' : 'Paste a NEW Anthropic API key for production (hidden): ');
if ((key || !TEST) && !key.startsWith('sk-ant-')) { console.error('That does not look like an Anthropic key.'); process.exit(1); }
let pw = await ask('Admin password, 20+ characters (hidden; leave empty to generate one): ');
const generated = !pw;
if (generated) pw = crypto.randomBytes(18).toString('base64url');
if (pw.length < 20) { console.error('Use at least 20 characters.'); process.exit(1); }

if (key) await put('anthropic_api_key', key);
await put('admin_password', pw);
await put('session_secret', crypto.randomBytes(32).toString('hex'));
console.log(`Saved ${key ? 3 : 2} secrets in AWS Parameter Store (us-east-1, ${PREFIX}).`);
if (generated) console.log(`\nYour admin password (save it in your password manager now; it is not shown again):\n\n  ${pw}\n`);

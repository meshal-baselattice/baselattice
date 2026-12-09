/* One-time: store the production secrets in AWS Parameter Store (encrypted).
   Run it yourself in the Terminal app, so the values never appear anywhere else:
     npm run setup:secrets */
import crypto from 'node:crypto';
import readline from 'node:readline';
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm';

// Uses the AWS profile named "baselattice" (aws configure --profile baselattice) unless AWS_PROFILE says otherwise.
process.env.AWS_PROFILE ||= 'baselattice';
if (!process.stdin.isTTY) { console.error('Run this in your own Terminal window.'); process.exit(1); }

function ask(question, hidden) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = s => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, v => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(v.trim()); });
  });
}

const ssm = new SSMClient({ region: 'us-east-1' });
const put = (name, value) => ssm.send(new PutParameterCommand({ Name: `/baselattice/${name}`, Value: value, Type: 'SecureString', Overwrite: true }));

const key = await ask('Paste a NEW Anthropic API key for production (hidden): ', true);
if (!key.startsWith('sk-ant-')) { console.error('That does not look like an Anthropic key.'); process.exit(1); }
let pw = await ask('Admin password, 20+ characters (hidden; leave empty to generate one): ', true);
const generated = !pw;
if (generated) pw = crypto.randomBytes(18).toString('base64url');
if (pw.length < 20) { console.error('Use at least 20 characters.'); process.exit(1); }

await put('anthropic_api_key', key);
await put('admin_password', pw);
await put('session_secret', crypto.randomBytes(32).toString('hex'));
console.log('Saved 3 secrets in AWS Parameter Store (us-east-1).');
if (generated) console.log(`\nYour admin password (save it in your password manager now; it is not shown again):\n\n  ${pw}\n`);

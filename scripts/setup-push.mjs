/* One-time: store Apple's push key for BL Admin's alerts in AWS Parameter Store (server/admin-push.js).
   Needs the paid Apple Developer account: developer.apple.com › Certificates, IDs & Profiles › Keys ›
   a new key with "Apple Push Notifications service (APNs)". Download the .p8 file once, then run
   this yourself in the Terminal app:
     npm run setup:push -- ~/Downloads/AuthKey_ABC123XYZ.p8        → the live site (/baselattice)
     npm run setup:push:test -- ~/Downloads/AuthKey_ABC123XYZ.p8   → the test site (/baselattice-test)
   It reads the key from the file, so the key is never typed or shown. Redeploy the admin app after,
   since secrets are read when its server starts. */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm';

process.env.AWS_PROFILE ||= 'baselattice';
if (!process.stdin.isTTY) { console.error('Run this in your own Terminal window.'); process.exit(1); }

const TEST = process.argv[2] === 'test';
const file = process.argv.slice(2).find(a => a.endsWith('.p8'));
if (!file) { console.error('Give the .p8 file: npm run setup:push -- ~/Downloads/AuthKey_XXXXXXXXXX.p8'); process.exit(1); }
const key = fs.readFileSync(file.replace(/^~/, process.env.HOME), 'utf8').trim();
if (!/-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/.test(key)) { console.error('That file is not an Apple .p8 key.'); process.exit(1); }

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const fromName = path.basename(file).match(/^AuthKey_([A-Z0-9]{10})\.p8$/)?.[1] || '';
const keyId = ((await rl.question(`Key ID (10 letters and digits)${fromName ? ` [${fromName}]` : ''}: `)).trim() || fromName).toUpperCase();
const teamId = (await rl.question('Team ID (10 letters and digits, top right of developer.apple.com): ')).trim().toUpperCase();
rl.close();
if (!/^[A-Z0-9]{10}$/.test(keyId) || !/^[A-Z0-9]{10}$/.test(teamId)) { console.error('The key ID and the team ID are 10 letters and digits each.'); process.exit(1); }

const PREFIX = TEST ? '/baselattice-test' : '/baselattice';
const ssm = new SSMClient({ region: 'us-east-1' });
const put = (name, value) => ssm.send(new PutParameterCommand({ Name: `${PREFIX}/${name}`, Value: value, Type: 'SecureString', Overwrite: true }));
await put('apns_key', key);
await put('apns_key_id', keyId);
await put('apns_team_id', teamId);
console.log(`Saved Apple's push key in AWS Parameter Store (us-east-1, ${PREFIX}). Now deploy the admin app: npm run deploy:admin${TEST ? ':test' : ''}`);

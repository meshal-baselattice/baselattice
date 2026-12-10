/* One-time: store the Google Cloud Text-to-Speech key that gives Rodo a natural voice.
   Run it yourself in the Terminal app, so the key never appears anywhere else:
     npm run setup:voice        → the live site (/baselattice)
     npm run setup:voice:test   → the online test site (/baselattice-test)
   Then redeploy the pilot app (npm run deploy:pilot or deploy:pilot:test) so it reads the key. */
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm';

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

const TEST = process.argv[2] === 'test';
const PREFIX = TEST ? '/baselattice-test' : '/baselattice';
const key = await ask(`Google Cloud Text-to-Speech API key for the ${TEST ? 'TEST' : 'LIVE'} site (hidden): `);
if (!/^AIza[\w-]{30,}$/.test(key)) { console.error('That does not look like a Google API key (they start with "AIza").'); process.exit(1); }

// Check the key works before saving it.
const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
  body: JSON.stringify({ input: { text: 'Hi' }, voice: { languageCode: 'en-US' }, audioConfig: { audioEncoding: 'MP3' } }),
});
if (!r.ok) {
  const msg = (await r.json().catch(() => ({})))?.error?.message || `status ${r.status}`;
  console.error(`Google did not accept the key: ${msg}\nCheck that the Cloud Text-to-Speech API is enabled for the project and that billing is on.`);
  process.exit(1);
}

await new SSMClient({ region: 'us-east-1' }).send(new PutParameterCommand({ Name: `${PREFIX}/google_tts_key`, Value: key, Type: 'SecureString', Overwrite: true }));
console.log(`Key works and is saved in AWS Parameter Store (us-east-1, ${PREFIX}/google_tts_key).`);
console.log(`Now redeploy the pilot app: npm run deploy:pilot${TEST ? ':test' : ''}`);

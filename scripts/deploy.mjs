/* Deploy everything from this computer:
     npm run deploy        → the live site (baselattice.com), settings in deploy/settings.env
     npm run deploy:test   → the online test site (its own address, database and secrets), settings in deploy/settings.test.env
   Builds and deploys the AWS stack with SAM, uploads the website and refreshes CloudFront.
   Needs the "baselattice" AWS profile on this computer (see deploy/DEPLOY.md). */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';
import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';

// Uses the AWS profile named "baselattice" (aws configure --profile baselattice) unless AWS_PROFILE says otherwise.
process.env.AWS_PROFILE ||= 'baselattice';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TEST = process.argv[2] === 'test';
const REGION = 'us-east-1', STACK = TEST ? 'baselattice-test' : 'baselattice';
process.chdir(ROOT);

// What is being deployed, so the test site can show which module's copy it is running.
const git = (...a) => spawnSync('git', a, { encoding: 'utf8' }).stdout.trim();
const branch = git('rev-parse', '--abbrev-ref', 'HEAD'), commit = git('rev-parse', '--short', 'HEAD'), dirty = !!git('status', '--porcelain');
console.log(`Deploying ${branch} @ ${commit}${dirty ? ' + unsaved changes' : ''} to the ${TEST ? 'TEST site' : 'LIVE site'}.`);
// The live site only gets finished, merged work: never a module copy or uncommitted changes.
if (!TEST && (branch.startsWith('module/') || dirty)) {
  console.error(branch.startsWith('module/')
    ? `\nStopped: ${branch} is a module copy. Merge it first (see docs/MODULES.md), or use npm run deploy:test.`
    : '\nStopped: there are uncommitted changes. Commit them first, or use npm run deploy:test.');
  process.exit(1);
}

const settings = Object.fromEntries(fs.readFileSync(TEST ? 'deploy/settings.test.env' : 'deploy/settings.env', 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]));
const PARAMS = { DomainName: 'DOMAIN_NAME', HostedZoneId: 'HOSTED_ZONE_ID', AiMode: 'AI_MODE', MailFrom: 'MAIL_FROM', MailReplyTo: 'MAIL_REPLY_TO', MailAdminTo: 'MAIL_ADMIN_TO', GtmId: 'GTM_ID', MetaPixelId: 'META_PIXEL_ID', AlarmEmail: 'ALARM_EMAIL', BudgetMonthlyUsd: 'BUDGET_MONTHLY_USD', BudgetDailyUsd: 'BUDGET_DAILY_USD', BudgetPerOnboardingUsd: 'BUDGET_PER_ONBOARDING_USD' };
const overrides = Object.entries(PARAMS).filter(([, k]) => settings[k]).map(([p, k]) => `${p}=${settings[k]}`);
if (TEST) overrides.push('SecretsPrefix=/baselattice-test');

const env = { ...process.env, PATH: `${ROOT}/node_modules/.bin:${process.env.HOME}/.local/bin:${process.env.PATH}`, SAM_CLI_TELEMETRY: '0' };
function run(cmd, args) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', env });
  if (r.status !== 0) { console.error(`\n${cmd} failed.`); process.exit(1); }
}

run('npm', ['test', '--silent']);
run('sam', ['build']);
run('sam', ['deploy', '--no-confirm-changeset', '--no-fail-on-empty-changeset', ...(TEST ? ['--stack-name', STACK, '--s3-prefix', STACK] : []), ...(overrides.length ? ['--parameter-overrides', ...overrides] : [])]);

const stack = (await new CloudFormationClient({ region: REGION }).send(new DescribeStacksCommand({ StackName: STACK }))).Stacks[0];
const out = Object.fromEntries(stack.Outputs.map(o => [o.OutputKey, o.OutputValue]));

// Upload public/: pages, styles and scripts are always rechecked; images cache for a day.
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.name.startsWith('.')) continue; f.isDirectory() ? walk(p) : files.push(p); } })('public');
const s3 = new S3Client({ region: REGION });
console.log(`\nUploading ${files.length} website files…`);
for (const f of files) {
  const ext = path.extname(f).toLowerCase();
  await s3.send(new PutObjectCommand({
    Bucket: out.SiteBucketName, Key: path.relative('public', f).split(path.sep).join('/'), Body: fs.readFileSync(f),
    ContentType: TYPES[ext] || 'application/octet-stream',
    CacheControl: /^\.(png|jpe?g|webp|svg|ico)$/.test(ext) ? 'public, max-age=86400' : 'no-cache',
  }));
}
// deployed.json says which branch and commit the site is running (open /deployed.json to check).
await s3.send(new PutObjectCommand({ Bucket: out.SiteBucketName, Key: 'deployed.json', ContentType: 'application/json', CacheControl: 'no-cache',
  Body: JSON.stringify({ branch, commit, uncommitted: dirty, at: new Date().toISOString() }, null, 2) }));
const keep = new Set([...files.map(f => path.relative('public', f).split(path.sep).join('/')), 'deployed.json']);
const listed = (await s3.send(new ListObjectsV2Command({ Bucket: out.SiteBucketName }))).Contents || [];
const stale = listed.filter(o => !keep.has(o.Key)).map(o => ({ Key: o.Key }));
if (stale.length) await s3.send(new DeleteObjectsCommand({ Bucket: out.SiteBucketName, Delete: { Objects: stale } }));

await new CloudFrontClient({ region: REGION }).send(new CreateInvalidationCommand({ DistributionId: out.DistributionId, InvalidationBatch: { CallerReference: String(Date.now()), Paths: { Quantity: 1, Items: ['/*'] } } }));

for (let i = 0; i < 12; i++) {
  try { const r = await fetch(`${out.SiteUrl}/api/health`); if (r.ok) { console.log(`\n${TEST ? 'Test site' : 'Live'} at ${out.SiteUrl}   (${await r.text()})`); process.exit(0); } } catch {}
  await new Promise(r => setTimeout(r, 10e3));
}
console.error(`\nDeployed, but ${out.SiteUrl}/api/health did not answer yet. CloudFront can take a few minutes; try it in a browser.`);

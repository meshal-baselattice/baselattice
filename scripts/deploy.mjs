/* Deploy one part of BaseLattice from this computer. Each app is deployed on its own:
     npm run deploy:website   | deploy:website:test     the public site
     npm run deploy:pilot     | deploy:pilot:test       interview, plan, pilot workspace
     npm run deploy:admin     | deploy:admin:test       admin
     npm run deploy:students  | deploy:students:test    students portal (students.baselattice.com)
     npm run deploy:core      | deploy:core:test        front door, database, domain (rarely)
   An app deploy updates only that app: its API stack, and its own pages and asset folder in the
   pages bucket. Production settings are in deploy/settings.env, test in deploy/settings.test.env.
   Needs the "baselattice" AWS profile on this computer (see deploy/DEPLOY.md). */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';
import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { APPS, ownsKey, uploadsFor } from './apps.mjs';

process.env.AWS_PROFILE ||= 'baselattice';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
process.chdir(ROOT);

const target = process.argv[2], TEST = process.argv[3] === 'test';
if (target !== 'core' && !APPS[target]) { console.error('Usage: node scripts/deploy.mjs <website|pilot|admin|students|core> [test]'); process.exit(1); }
const REGION = 'us-east-1';
const CORE = TEST ? 'baselattice-test' : 'baselattice';
const stackOf = app => `${CORE}-${app}`;
const where = TEST ? 'TEST' : 'LIVE';

// What is being deployed, recorded on the site so you can see which version each app runs.
const git = (...a) => spawnSync('git', a, { encoding: 'utf8' }).stdout.trim();
const branch = git('rev-parse', '--abbrev-ref', 'HEAD'), commit = git('rev-parse', '--short', 'HEAD'), dirty = !!git('status', '--porcelain');
console.log(`Deploying ${target.toUpperCase()} from ${branch} @ ${commit}${dirty ? ' + unsaved changes' : ''} to ${where}.`);

/* Live deploys only take finished work: committed, and from the app's own branch or the main
   line. The core (front door, database) only from the main line. */
const MAIN = 'plan-chat-pilot';
if (!TEST) {
  const allowed = target === 'core' ? [MAIN] : [MAIN, `module/${target}`];
  if (dirty) { console.error('\nStopped: there are uncommitted changes. Commit them first, or deploy to test.'); process.exit(1); }
  if (!allowed.includes(branch)) { console.error(`\nStopped: ${target} goes live only from ${allowed.join(' or ')} (this is ${branch}). Deploy to test instead.`); process.exit(1); }
}

const settings = Object.fromEntries(fs.readFileSync(TEST ? 'deploy/settings.test.env' : 'deploy/settings.env', 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]));
const env = { ...process.env, PATH: `${ROOT}/node_modules/.bin:${process.env.HOME}/.local/bin:${process.env.PATH}`, SAM_CLI_TELEMETRY: '0' };
function run(cmd, args) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', env });
  if (r.status !== 0) { console.error(`\n${cmd} failed.`); process.exit(1); }
}
const cfn = new CloudFormationClient({ region: REGION });
async function outputs(stack) {
  try {
    const s = (await cfn.send(new DescribeStacksCommand({ StackName: stack }))).Stacks[0];
    // A stack whose creation failed (ROLLBACK_COMPLETE) or that was deleted has nothing usable.
    if (!/COMPLETE$/.test(s.StackStatus) || s.StackStatus === 'ROLLBACK_COMPLETE' || s.StackStatus.startsWith('DELETE')) return null;
    const out = Object.fromEntries((s.Outputs || []).map(o => [o.OutputKey, o.OutputValue]));
    Object.defineProperty(out, 'params', { value: Object.fromEntries((s.Parameters || []).map(p => [p.ParameterKey, p.ParameterValue])) });
    return out;
  } catch (e) { if (/does not exist/.test(e.message)) return null; throw e; }
}
const params = (map) => Object.entries(map).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${v}`);
const SECRETS_PREFIX = TEST ? '/baselattice-test' : '/baselattice';
const sam = (template, stack, overrides) => {
  const buildDir = `.aws-sam/${stack}`;
  run('sam', ['build', '-t', template, '--build-dir', buildDir]);
  run('sam', ['deploy', '-t', `${buildDir}/template.yaml`, '--stack-name', stack, '--s3-prefix', stack, '--capabilities', 'CAPABILITY_IAM', '--resolve-s3',
    '--no-confirm-changeset', '--no-fail-on-empty-changeset', '--region', REGION, ...(overrides.length ? ['--parameter-overrides', ...overrides] : [])]);
};
async function healthy(url, label) {
  for (let i = 0; i < 12; i++) {
    try { const r = await fetch(url); if (r.ok) { console.log(`\n${label}: ${url}  ${await r.text()}`); return true; } } catch {}
    await new Promise(r => setTimeout(r, 10e3));
  }
  console.error(`\n${label} did not answer yet at ${url}. CloudFront can take a few minutes; try it in a browser.`);
  return false;
}

run('npm', ['test', '--silent']);

/* ---------- core: front door, database, pages bucket, domain ---------- */
if (target === 'core') {
  const apis = {};
  for (const app of Object.keys(APPS)) apis[app] = (await outputs(stackOf(app)))?.ApiDomain || '';
  const all = Object.values(apis).every(Boolean);
  const dropLegacy = all && process.argv.includes('--drop-legacy');
  for (const [app, api] of Object.entries(apis)) console.log(`  ${app.padEnd(8)} → ${api || 'original all-in-one API (no app stack yet)'}`);
  sam('template.yaml', CORE, [
    ...params({ DomainName: settings.DOMAIN_NAME, HostedZoneId: settings.HOSTED_ZONE_ID, AdminDomainName: settings.ADMIN_DOMAIN_NAME, StudentsDomainName: settings.STUDENTS_DOMAIN_NAME, AiMode: settings.AI_MODE, MailFrom: settings.MAIL_FROM, MailReplyTo: settings.MAIL_REPLY_TO,
      MailAdminTo: settings.MAIL_ADMIN_TO, GtmId: settings.GTM_ID, MetaPixelId: settings.META_PIXEL_ID, AlarmEmail: settings.ALARM_EMAIL, BudgetMonthlyUsd: settings.BUDGET_MONTHLY_USD,
      BudgetDailyUsd: settings.BUDGET_DAILY_USD, BudgetPerOnboardingUsd: settings.BUDGET_PER_ONBOARDING_USD, SecretsPrefix: SECRETS_PREFIX,
      WebsiteApi: apis.website, PilotApi: apis.pilot, AdminApi: apis.admin, StudentsApi: apis.students }),
    `KeepLegacyApi=${dropLegacy ? 'no' : 'yes'}`,
  ]);
  const out = await outputs(CORE);
  await new CloudFrontClient({ region: REGION }).send(new CreateInvalidationCommand({ DistributionId: out.DistributionId, InvalidationBatch: { CallerReference: String(Date.now()), Paths: { Quantity: 1, Items: ['/api/*'] } } }));
  await healthy(`${out.SiteUrl}/api/health`, `${where} front door`);
  if (all && !dropLegacy) console.log('\nAll three apps have their own stack. Once they work, remove the original API: npm run deploy:core' + (TEST ? ':test' : '') + ' -- --drop-legacy');
  process.exit(0);
}

/* ---------- one app ---------- */
const core = await outputs(CORE);
if (!core) { console.error(`\nThe ${where} core stack (${CORE}) does not exist yet. Deploy it first: npm run deploy:core${TEST ? ':test' : ''}`); process.exit(1); }
// The students portal lists videos that live in the pages bucket: upload them first, and stop
// before going live if any listed video is still missing (a student cannot get past it).
if (target === 'students') run('node', ['scripts/upload-student-videos.mjs', ...(TEST ? ['test'] : [])]);
sam('infra/app.yaml', stackOf(target), params({
  AppName: target, TableName: core.TableName, SecretsPrefix: SECRETS_PREFIX, PublicUrl: settings.DOMAIN_NAME ? `https://${settings.DOMAIN_NAME}` : '',
  StudentsUrl: settings.STUDENTS_DOMAIN_NAME ? `https://${settings.STUDENTS_DOMAIN_NAME}` : '',
  AiMode: settings.AI_MODE, MailFrom: settings.MAIL_FROM, MailReplyTo: settings.MAIL_REPLY_TO, MailAdminTo: settings.MAIL_ADMIN_TO, GtmId: settings.GTM_ID, MetaPixelId: settings.META_PIXEL_ID,
  AlarmEmail: settings.ALARM_EMAIL, BudgetMonthlyUsd: settings.BUDGET_MONTHLY_USD, BudgetDailyUsd: settings.BUDGET_DAILY_USD, BudgetPerOnboardingUsd: settings.BUDGET_PER_ONBOARDING_USD,
}));
const app = await outputs(stackOf(target));

// Upload this app's pages and asset folder only (shared files are copied into its folder).
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const uploads = uploadsFor(target);
const s3 = new S3Client({ region: REGION });
console.log(`\nUploading ${uploads.length} ${target} files…`);
for (const { key, file } of uploads) {
  const ext = path.extname(file).toLowerCase();
  // Apple reads /.well-known/apple-app-site-association as JSON; it has no file extension.
  const type = key.startsWith('.well-known/') ? 'application/json' : TYPES[ext] || 'application/octet-stream';
  await s3.send(new PutObjectCommand({ Bucket: core.SiteBucketName, Key: key, Body: fs.readFileSync(file), ContentType: type,
    CacheControl: /^\.(png|jpe?g|webp|svg|ico|woff2)$/.test(ext) ? 'public, max-age=86400' : 'no-cache' }));
}
const versionKey = APPS[target].versionKey;
await s3.send(new PutObjectCommand({ Bucket: core.SiteBucketName, Key: versionKey, ContentType: 'application/json', CacheControl: 'no-cache',
  Body: JSON.stringify({ app: target, branch, commit, uncommitted: dirty, at: new Date().toISOString() }, null, 2) }));
// Remove this app's old files that are no longer in the folder; other apps' files are never touched.
const keep = new Set([...uploads.map(u => u.key), versionKey]);
let token, stale = [];
do {
  const page = await s3.send(new ListObjectsV2Command({ Bucket: core.SiteBucketName, ContinuationToken: token }));
  stale.push(...(page.Contents || []).filter(o => ownsKey(target, o.Key) && !keep.has(o.Key)).map(o => ({ Key: o.Key })));
  token = page.NextContinuationToken;
} while (token);
// Before the other apps have deployed their own folders, their pages still use the old shared
// /assets/ files, so the website keeps those until pilot and admin have each deployed once.
const present = new Set();
for (let t; ;) { const page = await s3.send(new ListObjectsV2Command({ Bucket: core.SiteBucketName, Prefix: 'deployed/', ContinuationToken: t })); (page.Contents || []).forEach(o => present.add(o.Key)); if (!(t = page.NextContinuationToken)) break; }
const othersMoved = target !== 'website' || (present.has(APPS.pilot.versionKey) && present.has(APPS.admin.versionKey));
if (stale.length && !othersMoved) console.log(`Keeping ${stale.length} old files until the pilot and admin apps have deployed their own folders.`);
else if (stale.length) { console.log(`Removing ${stale.length} old ${target} files.`); await s3.send(new DeleteObjectsCommand({ Bucket: core.SiteBucketName, Delete: { Objects: stale } })); }
await new CloudFrontClient({ region: REGION }).send(new CreateInvalidationCommand({ DistributionId: core.DistributionId,
  InvalidationBatch: { CallerReference: String(Date.now()), Paths: { Quantity: APPS[target].invalidate.length, Items: APPS[target].invalidate } } }));

await healthy(`https://${app.ApiDomain}/api/health`, `${where} ${target} API`);
console.log(`${where} ${target} pages: ${core.SiteUrl}${APPS[target].home}   (version: ${core.SiteUrl}/${versionKey})`);
const PARAM = { website: 'WebsiteApi', pilot: 'PilotApi', admin: 'AdminApi', students: 'StudentsApi' }[target];
if (core.params[PARAM] !== app.ApiDomain) {
  console.log(`\nThe front door does not send ${target}'s addresses to this server yet (first deploy of its own stack).`);
  console.log(`Switch them over with: npm run deploy:core${TEST ? ':test' : ''}`);
}

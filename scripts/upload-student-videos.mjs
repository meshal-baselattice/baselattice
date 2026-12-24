/* Upload the onboarding videos for the students portal into the pages bucket, once (and again only
   when a video changes). They are large, so they are not part of any app deploy, and no deploy
   removes them (scripts/apps.mjs, STUDENT_MEDIA_PREFIX).
     npm run upload:student-videos          live
     npm run upload:student-videos:test     test
   Reads the files from ../points/doc/core-videos (or STUDENT_VIDEO_DIR) and, for the area videos
   (TRACK_VIDEOS), from the sibling folder each names (role-videos, technical-videos), and for the
   courses (COURSES) from the folder COURSE_SRC names, from this repository's folder (Paid marketing:
   ../baselattice-videos/video-05/students): for each video in server/students-videos.js,
   <id>/<id>.mp4, thumbnail.jpg, captions.vtt and chapters.vtt.
   All are served from the same core-videos/ address.
   A file already uploaded with the same size is skipped. Needs the "baselattice" AWS profile.
   npm run deploy:students runs this first, and stops if any video the portal lists is not on the
   site afterwards (a missing video blocks a student: the next one opens only after it). */
import fs from 'node:fs';
import path from 'node:path';
import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { VIDEOS, TRACK_VIDEOS, COURSES, COURSE_SRC } from '../server/students-videos.js';
import { STUDENT_MEDIA_PREFIX } from './apps.mjs';

process.env.AWS_PROFILE ||= 'baselattice';
const TEST = process.argv[2] === 'test', REGION = 'us-east-1', CORE = TEST ? 'baselattice-test' : 'baselattice';
const DIR = process.env.STUDENT_VIDEO_DIR || decodeURIComponent(new URL('../../points/doc/core-videos', import.meta.url).pathname);
const HAVE_DIR = fs.existsSync(DIR), ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname);
if (!HAVE_DIR) console.warn(`Video folder not found: ${DIR} (set STUDENT_VIDEO_DIR). Only checking what is already on the site.`);

const stack = (await new CloudFormationClient({ region: REGION }).send(new DescribeStacksCommand({ StackName: CORE }))).Stacks[0];
const out = Object.fromEntries((stack.Outputs || []).map(o => [o.OutputKey, o.OutputValue]));
const s3 = new S3Client({ region: REGION });
const TYPES = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.vtt': 'text/vtt; charset=utf-8' };

let sent = 0, skipped = 0;
const absent = []; // videos the portal lists that are neither on the site nor on this computer
const ALL = [...VIDEOS, ...new Map(Object.values(TRACK_VIDEOS).flat().map(v => [v.id, v])).values(),
  ...Object.entries(COURSES).flatMap(([k, list]) => list.map(v => ({ ...v, from: path.resolve(ROOT, COURSE_SRC[k]) })))];
for (const v of ALL) {
  const from = v.from || (v.dir ? path.join(DIR, '..', v.dir) : DIR);
  for (const name of [`${v.id}.mp4`, 'thumbnail.jpg', 'captions.vtt', 'chapters.vtt']) {
    const file = path.join(from, v.id, name), key = `${STUDENT_MEDIA_PREFIX}core-videos/${v.id}/${name}`;
    const have = await s3.send(new HeadObjectCommand({ Bucket: out.SiteBucketName, Key: key })).then(h => h.ContentLength, () => null);
    if (!fs.existsSync(file)) {
      if (have == null && name.endsWith('.mp4')) absent.push(`${v.id} (${file})`);
      else if (have == null) console.warn(`  missing ${file}`);
      continue;
    }
    const size = fs.statSync(file).size;
    if (have === size) { skipped++; continue; }
    console.log(`  ${key} (${(size / 1e6).toFixed(1)} MB)`);
    await s3.send(new PutObjectCommand({ Bucket: out.SiteBucketName, Key: key, Body: fs.createReadStream(file), ContentLength: size, ContentType: TYPES[path.extname(name)], CacheControl: 'public, max-age=86400' }));
    sent++;
  }
}
if (sent) await new CloudFrontClient({ region: REGION }).send(new CreateInvalidationCommand({ DistributionId: out.DistributionId, InvalidationBatch: { CallerReference: String(Date.now()), Paths: { Quantity: 1, Items: [`/${STUDENT_MEDIA_PREFIX}*`] } } }));
if (absent.length) { console.error(`\nThese videos are listed in server/students-videos.js but are not on the site, and their files are not on this computer:\n  ${absent.join('\n  ')}\nAdd the files (or remove the videos from the list) and run it again.`); process.exit(1); }
console.log(`\n${TEST ? 'TEST' : 'LIVE'}: ${sent} uploaded, ${skipped} already there. Served at ${out.SiteUrl}/${STUDENT_MEDIA_PREFIX}core-videos/`);

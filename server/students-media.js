/* STUDENTS module: private course files (25 Dec 2026).
   The videos and posters of a private course (students-videos.js, private: true) live in the
   students app's own bucket (infra/app.yaml, PRIVATE_MEDIA_BUCKET), never in the public pages
   bucket. The portal and the iPhone app get links that work for one hour, made here with the app's
   own AWS credentials (an S3 query-string signature, Signature Version 4: no SDK needed). Without a
   bucket (on a laptop, or before the first deploy) there are no links, and the portal says so.
   The files sit at <track>/<video id>/<video id>.mp4 and <track>/<video id>/thumbnail.jpg
   (scripts/upload-student-videos.mjs puts them there). */
import crypto from 'node:crypto';

export const LINK_SECONDS = 3600;

const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest();
const sha256hex = text => crypto.createHash('sha256').update(text).digest('hex');
// RFC 3986: encodeURIComponent leaves !'()* alone; S3 wants them encoded.
const enc = text => encodeURIComponent(text).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/* A GET link to one file in the private bucket that works for `seconds`, or null without a bucket
   or credentials. The link stops working sooner if the credentials that signed it end first. */
export function privateLink(key, { seconds = LINK_SECONDS, now = new Date(), env = process.env } = {}) {
  const bucket = env.PRIVATE_MEDIA_BUCKET, id = env.AWS_ACCESS_KEY_ID, secret = env.AWS_SECRET_ACCESS_KEY;
  if (!bucket || !id || !secret || !key) return null;
  const region = env.AWS_REGION || 'us-east-1', host = `${bucket}.s3.${region}.amazonaws.com`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), day = stamp.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`, path = `/${String(key).split('/').map(enc).join('/')}`;
  const params = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${id}/${scope}`, 'X-Amz-Date': stamp,
    'X-Amz-Expires': String(seconds), ...(env.AWS_SESSION_TOKEN && { 'X-Amz-Security-Token': env.AWS_SESSION_TOKEN }), 'X-Amz-SignedHeaders': 'host',
  };
  const query = Object.keys(params).sort().map(k => `${enc(k)}=${enc(params[k])}`).join('&');
  const request = ['GET', path, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256hex(request)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), 's3'), 'aws4_request');
  return `https://${host}${path}?${query}&X-Amz-Signature=${crypto.createHmac('sha256', signingKey).update(toSign).digest('hex')}`;
}

/* Where a private video's files are, and its links for now. */
export const privateKeys = (track, v) => ({ video: `${track}/${v.id}/${v.id}.mp4`, poster: `${track}/${v.id}/thumbnail.jpg` });
export function privateLinks(track, v, opts) {
  const k = privateKeys(track, v), env = opts?.env || process.env;
  // On a laptop (npm run dev:students): the files from the folder COURSE_SRC names, served by the dev server.
  if (!env.PRIVATE_MEDIA_BUCKET && env.PRIVATE_MEDIA_DEV) return { src: `${env.PRIVATE_MEDIA_DEV}${k.video}`, poster: `${env.PRIVATE_MEDIA_DEV}${k.poster}` };
  const src = privateLink(k.video, opts);
  return src ? { src, poster: privateLink(k.poster, opts), links_until: new Date((opts?.now || new Date()).getTime() + (opts?.seconds || LINK_SECONDS) * 1000).toISOString() } : { src: null, poster: null };
}

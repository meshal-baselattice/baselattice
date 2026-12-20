/* Which pages and files belong to which app, in public/ and in the pages bucket.
   Each app deploys only its own keys, and removes only its own old ones.
   public/shared/ is copied into every app's asset folder when that app deploys. */
import fs from 'node:fs';
import path from 'node:path';

export const APPS = {
  website: {
    // Everything that is not admin's or the pilot app's: /, /start, /sample, /story, /privacy, /assets/…
    assets: 'assets', home: '/', versionKey: 'deployed/website.json', invalidate: ['/*'],
  },
  pilot: {
    // team.html: the teammate page (/team), the web version of the iPhone app's teammate home.
    pages: ['onboard.html', 'pilot.html', 'team.html'], assets: 'app/assets', home: '/onboard', versionKey: 'deployed/pilot.json',
    invalidate: ['/onboard*', '/pilot*', '/team*', '/app/*', '/deployed/pilot.json'],
  },
  admin: {
    pages: ['admin.html'], assets: 'admin/assets', home: '/admin', versionKey: 'deployed/admin.json',
    invalidate: ['/admin*', '/deployed/admin.json'],
  },
  students: {
    pages: ['students.html'], assets: 'students/assets', home: '/students', versionKey: 'deployed/students.json',
    invalidate: ['/students.html', '/students', '/students/*', '/deployed/students.json'],
  },
};
/* The onboarding videos for students (large files) are uploaded once with
   scripts/upload-student-videos.mjs (which deploy:students runs first), and no deploy ever removes them. */
export const STUDENT_MEDIA_PREFIX = 'students-media/';

const owner = key => {
  if (key.startsWith(STUDENT_MEDIA_PREFIX)) return null;
  for (const name of ['pilot', 'admin', 'students']) {
    const a = APPS[name];
    if (a.pages.includes(key) || key.startsWith(a.assets + '/') || key === a.versionKey) return name;
  }
  if (key === 'deployed.json' || key.startsWith('deployed/') && key !== APPS.website.versionKey) return null; // older version notes
  return 'website';
};
export const ownsKey = (app, key) => owner(key) === app || (app === 'website' && key === 'deployed.json');

// Hidden files are skipped, except /.well-known/ (the iPhone app's Universal Links file, owned by the website).
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.name.startsWith('.') && f.name !== '.well-known' ? [] : f.isDirectory() ? walk(path.join(dir, f.name)) : [path.join(dir, f.name)]);
const keyOf = file => path.relative('public', file).split(path.sep).join('/');

/* The files one app uploads: its own (by owner), plus every shared file inside its asset folder. */
export function uploadsFor(app) {
  const own = walk('public').map(file => ({ key: keyOf(file), file })).filter(({ key }) => !key.startsWith('shared/') && owner(key) === app);
  const shared = walk(path.join('public', 'shared')).map(file => ({ key: `${APPS[app].assets}/${path.relative(path.join('public', 'shared'), file).split(path.sep).join('/')}`, file }));
  const taken = new Set(own.map(u => u.key));
  return [...own, ...shared.filter(u => !taken.has(u.key))];
}

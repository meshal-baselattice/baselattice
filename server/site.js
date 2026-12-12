/* WEBSITE module: the public site visitors land on, and the request form that turns them into leads.
   See docs/MODULES.md for which files each module owns. */
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config, ROOT } from './config.js';
import { sendRequestReceived, notifyAdminOfRequest } from './mail.js';
import * as store from './store.js';
import { clean } from './generate.js';
import { wrap, baseUrl, limited } from './http.js';
import { installTrackingRoutes } from './analytics.js';

export function installSiteRoutes({ app }) {
  installTrackingRoutes({ app, wrap, limited });
  app.get('/api/public-config', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json(config.analytics);
  });

  /* Published page wording from the admin's "Page text" tab (see public/shared/text.js).
     With ?preview=<token> it returns the uploaded, unpublished wording instead. */
  app.get('/api/text', wrap(async (req, res) => {
    const t = await store.getSetting('page_text', null);
    const token = typeof req.query.preview === 'string' ? req.query.preview.slice(0, 80) : '';
    if (token && t?.draft?.token && token === t.draft.token) return res.json({ v: `draft-${t.draft.at}`, map: t.draft.map || {}, preview: true });
    res.json({ v: t?.live?.v || 0, map: t?.live?.map || {} });
  }));

  app.post('/api/access-request', wrap(async (req, res) => {
    if (await limited(req, 'req', 5, 3600e3)) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    const b = req.body || {};
    const r = { name: clean(b.name, 120), email: clean(b.email, 200), business: clean(b.business, 160), sector: clean(b.sector, 80), note: clean(b.note, 1500), offer: b.offer === 'pilot' ? 'pilot' : 'plan' };
    if (!r.name || !r.business || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) return res.status(400).json({ error: 'Please add your name, business and a valid email.' });
    if (b.consent !== true) return res.status(400).json({ error: 'Confirm that we can store your details and contact you about your request.' });
    await store.createRequest(r);
    // On Lambda the function may freeze after the reply, so the emails are sent first.
    await Promise.all([sendRequestReceived({ to: r.email, name: r.name, business: r.business, site: baseUrl(req) }), notifyAdminOfRequest(r, baseUrl(req))]);
    res.json({ ok: true });
  }));
}

/* On AWS the pages come from S3 through CloudFront; this serves them for local runs.
   Old addresses (/start.html) move to clean ones (/start), the same as CloudFront's edge function.
   Each app has its own asset folder (/assets, /admin/assets, /app/assets); files in public/shared
   are copied into every app's folder when that app deploys, so here they fill in for all three.
   Installed last, after every app's API routes. */
export function installStaticSite({ app }) {
  app.get(/^\/([a-z0-9-]+)\.html$/, (req, res) => {
    const q = req.originalUrl.indexOf('?');
    res.redirect(301, (req.params[0] === 'index' ? '/' : `/${req.params[0]}`) + (q >= 0 ? req.originalUrl.slice(q) : ''));
  });
  // baselattice.com/pilot/<business> is the pilot page (CloudFront's edge function does the same).
  app.get(/^\/pilot\/[a-z0-9-]{3,44}\/?$/, (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(ROOT, 'public', 'pilot.html')); });
  app.use('/shared', (req, res) => res.status(404).end()); // only reachable through an app's folder
  // The iPhone app's Universal Links file (no extension; served as JSON, as Apple requires).
  app.get('/.well-known/apple-app-site-association', (req, res) => { res.type('application/json'); res.sendFile(path.join(ROOT, 'public', '.well-known', 'apple-app-site-association'), { dotfiles: 'allow' }); });
  const files = { extensions: ['html'], setHeaders: (res, file) => res.set('Cache-Control', /\.(png|jpe?g|webp|svg|ico)$/.test(file) ? 'public, max-age=86400' : 'no-cache') };
  app.get(/^\/[a-z0-9-]+\/$/, (req, res) => res.redirect(301, req.path.slice(0, -1)));
  // /admin is the page admin.html, not the admin/ folder (the same as CloudFront's edge function).
  app.get(/^\/[a-z0-9-]+$/, (req, res, next) => {
    const page = path.join(ROOT, 'public', `${req.path.slice(1)}.html`);
    fs.existsSync(page) ? (res.set('Cache-Control', 'no-cache'), res.sendFile(page)) : next();
  });
  app.use(express.static(path.join(ROOT, 'public'), { ...files, redirect: false }));
  for (const folder of ['/assets', '/admin/assets', '/app/assets']) app.use(folder, express.static(path.join(ROOT, 'public', 'shared'), files));
}

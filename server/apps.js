/* The three standalone apps. Each one runs as its own server in production (its own AWS stack,
   chosen by APP_NAME); locally and in tests all three run together in one server (app.js).
     website            → site.js (+ visitor tracking in analytics.js)
     pilot & interview  → onboarding.js, pilot.js, workspace.js, assistant.js, team.js
     admin              → admin.js (+ activity report in analytics.js)
     students           → students.js (students.baselattice.com; the admin side is admin-students.js)
   Shared file: change it only for something every app needs. See CLAUDE.md. */
import express from 'express';
import cookieParser from 'cookie-parser';
import { config, checkConfig } from './config.js';
import * as store from './store.js';
import { installPilotRoutes } from './pilot.js';
import { installWorkspaceRoutes } from './workspace.js';
import { installAssistantRoutes } from './assistant.js';
import { installRequirementRoutes } from './requirements.js';
import { installDeliveryRoutes } from './delivery.js';
import { installReportRoutes } from './reports.js';
import { installConnectorRoutes } from './connectors.js';
import { installTeamRoutes } from './team.js';
import { installSiteRoutes, installStaticSite } from './site.js';
import { installOnboardingRoutes, needSession } from './onboarding.js';
import { installAdminRoutes } from './admin.js';
import { installStudentRoutes } from './students.js';
import { wrap, baseUrl, limited, cookieOpts } from './http.js';

export const APP_NAMES = ['website', 'pilot', 'admin', 'students'];

const INSTALL = {
  website: app => installSiteRoutes({ app }),
  pilot: app => {
    installOnboardingRoutes({ app });
    const { needPilot } = installPilotRoutes({ app, wrap, needSession, baseUrl, limited, cookieOpts });
    installWorkspaceRoutes({ app, wrap, needPilot, limited });
    installAssistantRoutes({ app, wrap, needPilot, limited });
    installRequirementRoutes({ app, wrap, needPilot, limited });
    installDeliveryRoutes({ app, wrap, needPilot, limited });
    installReportRoutes({ app, wrap, needPilot, limited });
    installConnectorRoutes({ app, wrap, needPilot });
    installTeamRoutes({ app, wrap, needPilot, limited, cookieOpts, baseUrl });
  },
  admin: app => installAdminRoutes({ app }),
  students: app => installStudentRoutes({ app }),
};

/* names: which apps this server runs. pages: also serve the pages from public/ (local runs;
   on AWS the pages come from S3 through CloudFront). */
export function createApp(names = APP_NAMES, { pages = false } = {}) {
  const problems = checkConfig();
  if (problems.length) throw new Error('Configuration problems:\n- ' + problems.join('\n- '));
  const unknown = names.filter(n => !INSTALL[n]);
  if (unknown.length) throw new Error(`Unknown app: ${unknown.join(', ')}`);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  // Workspace setup and profile carry a small logo image; every other request stays small.
  // The admin's page-text upload can be larger too.
  // The pilot assistant, the requirements interview, a teammate's note to Rodo and the admin's Rodo chat also take one attached file
  // (a picture, a PDF or a spreadsheet as text). A record's photo (/api/ws/made/image) is up to 320,000 characters of base64.
  const jsonSmall = express.json({ limit: '64kb' }), jsonLogo = express.json({ limit: '300kb' }), jsonFile = express.json({ limit: '1600kb' });
  // An Excel file for import goes up whole as base64 (up to 3 MB, about 4 MB as text): B33, 24 Dec 2026.
  const jsonSheet = express.json({ limit: '4200kb' });
  // Meta's webhook (connectors.js) reads its body raw, to check Meta's signature.
  app.use((req, res, next) => (req.path === '/api/pilot/meta/webhook' ? next() : (req.path === '/api/ws/data/convert' ? jsonSheet : /^\/api\/ws\/(setup|profile)$/.test(req.path) || /^\/api\/student\/logs\/[a-z0-9]{8,40}\/shots$/.test(req.path) || req.path === '/api/admin/text/draft' ? jsonLogo : req.path === '/api/assistant' || req.path === '/api/ws/interview/answer' || req.path === '/api/pilot/member/notes' || req.path === '/api/admin/rodo/chat' || req.path === '/api/ws/made/image' ? jsonFile : jsonSmall)(req, res, next)));
  app.use(cookieParser());
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });

  // Every app answers its own health check (deploys use it to confirm the app came up).
  app.get('/api/health', (req, res) => res.json({ ok: true, apps: names, store: store.storeKind, ai: config.aiMode }));
  for (const name of names) INSTALL[name](app);
  if (pages) installStaticSite({ app });
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  app.use((err, req, res, next) => {
    // Errors written for the owner (pilot rules, a workspace record changed in another window).
    if ((err.ownerMessage || err instanceof store.WorkspaceConflict) && !res.headersSent) return res.status(err.status).json({ error: err.message });
    // A request body over its limit (a photo or file too large to send) says so, rather than "Something went wrong".
    if (err.type === 'entity.too.large' && !res.headersSent) return res.status(413).json({ error: 'That is too large to send. Please choose a smaller file or photo.' });
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}

/* Puts the three modules together. Each module's routes live in its own file:
     website            → site.js
     pilot & interview  → onboarding.js, pilot.js, workspace.js, assistant.js
     admin              → admin.js
   Shared file: change it only for something every module needs. See docs/MODULES.md. */
import express from 'express';
import cookieParser from 'cookie-parser';
import { config, checkConfig } from './config.js';
import { mailEnabled } from './mail.js';
import * as store from './store.js';
import { PilotError, installPilotRoutes } from './pilot.js';
import { installWorkspaceRoutes } from './workspace.js';
import { installAssistantRoutes } from './assistant.js';
import { installSiteRoutes, installStaticSite } from './site.js';
import { installOnboardingRoutes, needSession } from './onboarding.js';
import { installAdminRoutes } from './admin.js';
import { wrap, baseUrl, limited, cookieOpts } from './http.js';

const problems = checkConfig();
if (problems.length) throw new Error('Configuration problems:\n- ' + problems.join('\n- '));

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
// Workspace setup and profile carry a small logo image; every other request stays small.
const jsonSmall = express.json({ limit: '64kb' }), jsonLogo = express.json({ limit: '300kb' });
app.use((req, res, next) => (/^\/api\/ws\/(setup|profile)$/.test(req.path) ? jsonLogo : jsonSmall)(req, res, next));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

// Website
installSiteRoutes({ app });
// Pilot & interview
installOnboardingRoutes({ app });
const { needPilot } = installPilotRoutes({ app, wrap, needSession, baseUrl, limited, cookieOpts });
installWorkspaceRoutes({ app, wrap, needPilot, limited });
installAssistantRoutes({ app, wrap, needPilot, limited });
// Admin
installAdminRoutes({ app });
// Pages (local runs; on AWS they come from S3) and the API's 404. Must stay last.
installStaticSite({ app });

app.use((err, req, res, next) => {
  if ((err instanceof PilotError || err instanceof store.WorkspaceConflict) && !res.headersSent) return res.status(err.status).json({ error: err.message });
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

export const describe = () => `AI mode: ${config.aiMode}, data: ${store.storeKind}, email: ${mailEnabled ? 'on' : 'off'}`;

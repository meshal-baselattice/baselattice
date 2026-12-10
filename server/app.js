/* All three apps in one server, with the pages: used for local runs (npm start, npm run dev:*)
   and the tests. In production each app runs on its own (see apps.js and lambda.js). */
import { config } from './config.js';
import { mailEnabled } from './mail.js';
import * as store from './store.js';
import { createApp, APP_NAMES } from './apps.js';

export const app = createApp(APP_NAMES, { pages: true });

export const describe = () => `AI mode: ${config.aiMode}, data: ${store.storeKind}, email: ${mailEnabled ? 'on' : 'off'}`;

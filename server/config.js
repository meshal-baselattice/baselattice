import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (Node 18 has no --env-file). Real environment variables win.
const envFile = path.join(ROOT, '.env');
if (!process.env.AWS_LAMBDA_FUNCTION_NAME && fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const num = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? Number(process.env[k]) : d);
const str = (k, d) => process.env[k] || d;

export const config = {
  port: num('PORT', 3000),
  // Empty on AWS until a domain is attached: links then use the address the visitor came in on.
  publicUrl: str('PUBLIC_URL', process.env.AWS_LAMBDA_FUNCTION_NAME ? '' : 'http://localhost:3000'),
  // DynamoDB table on AWS. Empty = keep data in memory (local runs and tests only; lost on restart).
  tableName: str('TABLE_NAME', ''),
  // On AWS, plan drafting runs in this second function so it is not cut off by the 30-second API limit.
  workerFunction: str('WORKER_FUNCTION', ''),
  // Marketing tags, loaded on the public pages only after the visitor accepts cookies.
  analytics: { gtmId: str('GTM_ID', ''), metaPixelId: str('META_PIXEL_ID', '') },
  // The students portal's own address (https://students.baselattice.com). Empty = <site>/students.
  studentsUrl: str('STUDENTS_URL', ''),
  adminPassword: str('ADMIN_PASSWORD', ''),
  sessionSecret: str('SESSION_SECRET', ''),

  // "live" calls Claude; "mock" returns canned answers at zero cost (for testing the flow).
  aiMode: str('AI_MODE', 'mock'),
  models: {
    interview: str('AI_MODEL_INTERVIEW', 'claude-opus-5-5'),
    framework: str('AI_MODEL_FRAMEWORK', 'claude-opus-5-5'),
    assistant: str('AI_MODEL_ASSISTANT', 'claude-sonnet-5-5'),
    checkup: str('AI_MODEL_ASSISTANT', 'claude-sonnet-5-5'),
    // Setup chat: the notes read once more after the owner corrects a fact (corrections.js).
    correction: str('AI_MODEL_ASSISTANT', 'claude-sonnet-5-5'),
    // A message with a file: the same model, with more room for the records it proposes.
    assistant_file: str('AI_MODEL_ASSISTANT', 'claude-sonnet-5-5'),
    design: str('AI_MODEL_DESIGN', 'claude-opus-5-5'),
    // A module's daily Rodo run (SPEC 10a): the owner asked for the best drafts, so the top model.
    made_run: str('AI_MODEL_MADE_RUN', 'claude-opus-5-5'),
  },
  effort: {
    interview: str('AI_EFFORT_INTERVIEW', 'low'),
    framework: str('AI_EFFORT_FRAMEWORK', 'medium'),
    assistant: str('AI_EFFORT_ASSISTANT', 'low'),
    checkup: str('AI_EFFORT_ASSISTANT', 'low'),
    correction: str('AI_EFFORT_ASSISTANT', 'low'),
    assistant_file: str('AI_EFFORT_ASSISTANT', 'low'),
    design: str('AI_EFFORT_DESIGN', 'low'),
    made_run: str('AI_EFFORT_MADE_RUN', 'medium'),
  },
  maxTokens: {
    interview: num('AI_MAX_TOKENS_INTERVIEW', 4000),
    framework: num('AI_MAX_TOKENS_FRAMEWORK', 16000),
    assistant: num('AI_MAX_TOKENS_ASSISTANT', 3000),
    checkup: num('AI_MAX_TOKENS_ASSISTANT', 3000),
    correction: 2500,
    // Up to FILE_ACTIONS records from a spreadsheet or photo, each with its fields, plus the reply.
    assistant_file: num('AI_MAX_TOKENS_ASSISTANT_FILE', 6000),
    // Rodo designs a whole set of modules (with document templates) in one answer; it runs on the worker.
    // L03 (28 Dec 2026): 12,000 cut off 5 of a new customer's first 6 answers; 20,000 take about 2½ of the worker's 5 minutes.
    design: num('AI_MAX_TOKENS_DESIGN', 20000),
    made_run: num('AI_MAX_TOKENS_MADE_RUN', 8000),
  },
  // Messages each pilot owner can send the workspace assistant before asking for more.
  assistantCredits: num('ASSISTANT_CREDITS', 100),

  // Email through Amazon SES. Leave MAIL_FROM empty to turn email off.
  mail: {
    from: str('MAIL_FROM', ''),          // e.g. BaseLattice <hello@baselattice.com>
    replyTo: str('MAIL_REPLY_TO', ''),   // e.g. meshal@baselattice.com
    adminTo: str('MAIL_ADMIN_TO', ''),   // where new-request notices go
    region: str('AWS_REGION', ''),       // the SES region, e.g. ap-south-1
  },

  // Spending limits in US dollars. Every AI call is checked against all of them
  // using its worst-case cost before it is sent.
  limits: {
    monthlyUsd: num('BUDGET_MONTHLY_USD', 50),
    dailyUsd: num('BUDGET_DAILY_USD', 10),
    perOnboardingUsd: num('BUDGET_PER_ONBOARDING_USD', 3),
    // All onboarding conversations together, per day (UTC). Once reached, Start shows a short
    // contact form instead of a new conversation. 1 = conversations already going stop too; 0 = they finish.
    onboardingDailyUsd: num('BUDGET_ONBOARDING_DAILY_USD', 5),
    onboardingCapStopsChats: num('ONBOARDING_CAP_STOPS_CHATS', 0),
    // Each workspace's Rodo, per day (UTC), so one busy workspace can't use up everyone's daily budget.
    // The site-wide daily limit above stays as the backstop.
    workspaceDailyUsd: num('BUDGET_WORKSPACE_DAILY_USD', 2),
    // All the AI one client may use, from their interview on, in US dollars; then Rodo stops for them until the team adds more.
    // 0 = no limit. Clients from before the opening (access.js: since) are not held to it.
    clientTotalUsd: num('BUDGET_CLIENT_TOTAL_USD', 10),
    maxInterviewTurns: num('MAX_INTERVIEW_TURNS', 30),
    maxFrameworkVersions: num('MAX_FRAMEWORK_VERSIONS', 3),
    maxAnswerChars: num('MAX_ANSWER_CHARS', 3000),
    maxConcurrentCalls: num('MAX_CONCURRENT_AI_CALLS', 4),
  },
};

export function checkConfig() {
  const problems = [];
  if (!config.adminPassword || config.adminPassword.length < 10) problems.push('ADMIN_PASSWORD must be set (10+ characters).');
  if (!config.sessionSecret || config.sessionSecret.length < 32) problems.push('SESSION_SECRET must be set (32+ random characters).');
  if (config.aiMode === 'live' && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) problems.push('AI_MODE=live needs ANTHROPIC_API_KEY.');
  return problems;
}

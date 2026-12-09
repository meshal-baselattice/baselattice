import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (Node 18 has no --env-file). Real environment variables win.
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const num = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? Number(process.env[k]) : d);
const str = (k, d) => process.env[k] || d;

export const config = {
  port: num('PORT', 3000),
  publicUrl: str('PUBLIC_URL', 'http://localhost:3000'),
  dbFile: str('DB_FILE', path.join(ROOT, 'data', 'baselattice.db')),
  adminPassword: str('ADMIN_PASSWORD', ''),
  sessionSecret: str('SESSION_SECRET', ''),

  // "live" calls Claude; "mock" returns canned answers at zero cost (for testing the flow).
  aiMode: str('AI_MODE', 'mock'),
  models: {
    interview: str('AI_MODEL_INTERVIEW', 'claude-opus-5-5'),
    framework: str('AI_MODEL_FRAMEWORK', 'claude-opus-5-5'),
  },
  effort: {
    interview: str('AI_EFFORT_INTERVIEW', 'low'),
    framework: str('AI_EFFORT_FRAMEWORK', 'medium'),
  },
  maxTokens: {
    interview: num('AI_MAX_TOKENS_INTERVIEW', 4000),
    framework: num('AI_MAX_TOKENS_FRAMEWORK', 16000),
  },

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

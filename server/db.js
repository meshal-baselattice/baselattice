import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
export const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS access_requests (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL, email TEXT NOT NULL, business TEXT NOT NULL,
  sector TEXT, note TEXT,
  status TEXT NOT NULL DEFAULT 'new',          -- new | invited | declined
  invite_code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  budget_usd REAL,                              -- null = use default per-onboarding limit
  max_sessions INTEGER NOT NULL DEFAULT 1,
  used_sessions INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  invite_code TEXT NOT NULL REFERENCES invites(code),
  business_name TEXT,
  status TEXT NOT NULL DEFAULT 'consent',       -- consent | interview | framework | confirmed
  consent_at TEXT,
  turns INTEGER NOT NULL DEFAULT 0,
  map_json TEXT NOT NULL DEFAULT '{}',          -- section -> {summary, status}
  insight TEXT,
  ready INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,                           -- user | assistant
  content TEXT NOT NULL,
  section TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS frameworks (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  json TEXT NOT NULL,
  feedback TEXT,                                -- owner's correction that produced the next version
  confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Kept after a session is deleted (session_id set to null) so spend history stays accurate.
CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY,
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  invite_code TEXT,
  purpose TEXT NOT NULL,                        -- interview | framework | smoke
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  stop_reason TEXT,
  ok INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  ms INTEGER,
  mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ai_calls_created ON ai_calls(created_at);
CREATE INDEX IF NOT EXISTS ai_calls_session ON ai_calls(session_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
export function inviteCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(8);
  return Array.from(b, x => abc[x % abc.length]).join('').replace(/^(.{4})/, '$1-');
}

export function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

/* Spend queries. SQLite datetime('now') is UTC, so "today" and "this month" are UTC. */
export function spend() {
  const q = where => db.prepare(`SELECT COALESCE(SUM(cost_usd),0) AS usd, COUNT(*) AS calls FROM ai_calls WHERE ${where}`).get();
  return {
    today: q("created_at >= date('now')"),
    month: q("created_at >= date('now','start of month')"),
    all: q('1=1'),
  };
}
export const sessionSpend = id => db.prepare('SELECT COALESCE(SUM(cost_usd),0) AS usd FROM ai_calls WHERE session_id = ?').get(id).usd;

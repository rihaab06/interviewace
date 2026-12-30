import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');

function resolveDatabasePath(): string {
  const rawUrl = process.env.DATABASE_URL?.trim();
  let resolvedPath = path.join(DATA_DIR, 'interviewace.db');
  if (rawUrl) {
    if (rawUrl === 'sqlite:///:memory:' || rawUrl === ':memory:') {
      return ':memory:';
    }
    if (rawUrl.startsWith('sqlite:///')) {
      const sub = rawUrl.slice('sqlite:///'.length);
      resolvedPath = path.isAbsolute(sub) ? path.resolve(sub) : path.resolve(PROJECT_ROOT, sub);
    }
  }
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  // Non-destructive one-time migration from legacy root ./interviewace.db if data/interviewace.db does not exist yet
  const legacyPath = path.join(PROJECT_ROOT, 'interviewace.db');
  if (
    resolvedPath === path.join(DATA_DIR, 'interviewace.db') &&
    !fs.existsSync(resolvedPath) &&
    fs.existsSync(legacyPath)
  ) {
    fs.copyFileSync(legacyPath, resolvedPath);
  }
  return resolvedPath;
}

export const RESOLVED_DB_PATH = resolveDatabasePath();
export const COOKIE_NAME = 'interviewace_access_token';
const JWT_SECRET =
  process.env.JWT_SECRET || 'dev-insecure-jwt-secret-change-in-prod-interviewace';
// Default 7 days (10080 minutes) so users remain signed in across browser restarts
export const JWT_EXPIRE_SECONDS = Number(process.env.JWT_EXPIRE_MINUTES || 10080) * 60;

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

class AuthSqliteStore {
  private db: DatabaseSync;

  constructor(dbPath: string = RESOLVED_DB_PATH) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        description TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        role_name TEXT NOT NULL,
        current_level TEXT NOT NULL DEFAULT 'Beginner',
        is_custom INTEGER NOT NULL DEFAULT 0,
        roadmap_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS role_topic_progress (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_role_id INTEGER NOT NULL,
        level TEXT NOT NULL,
        topic TEXT NOT NULL,
        covered INTEGER NOT NULL DEFAULT 0,
        best_score REAL NOT NULL DEFAULT 0.0,
        FOREIGN KEY (user_role_id) REFERENCES user_roles(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_role_id INTEGER NOT NULL,
        level TEXT NOT NULL,
        topic TEXT NOT NULL,
        content_score REAL NOT NULL,
        rubric_json TEXT NOT NULL,
        facial_summary_json TEXT NOT NULL,
        feedback_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_role_id) REFERENCES user_roles(id) ON DELETE CASCADE
      );
    `);

    this.db
      .prepare(
        'INSERT OR IGNORE INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)'
      )
      .run('0001_initial_schema', 'Initial persistent InterviewAce schema', new Date().toISOString());
  }

  createUser(name: string, email: string, passwordHash: string): PublicUser {
    const now = new Date().toISOString();
    const normEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    const stmt = this.db.prepare(
      'INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)'
    );
    const info = stmt.run(cleanName, normEmail, passwordHash, now);
    return {
      id: Number(info.lastInsertRowid),
      name: cleanName,
      email: normEmail,
      created_at: now,
    };
  }

  getUserByEmail(email: string): (PublicUser & { password_hash: string }) | null {
    const normEmail = email.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?')
      .get(normEmail) as (PublicUser & { password_hash: string }) | undefined;
    return row ?? null;
  }

  getUserById(id: number): PublicUser | null {
    const row = this.db
      .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
      .get(id) as PublicUser | undefined;
    return row ?? null;
  }

  deleteUserAndAllData(id: number): boolean {
    const info = this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
    return info.changes > 0;
  }

  getConnection(): DatabaseSync {
    return this.db;
  }
}

export const authStore = new AuthSqliteStore();
export const sharedDb = authStore.getConnection();

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[a-zA-Z]/.test(password)) {
    return 'Password must include at least one letter.';
  }
  return null;
}

export function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(plainPassword, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyPassword(plainPassword: string, storedHash: string): boolean {
  if (!storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  try {
    const salt = Buffer.from(parts[1], 'base64');
    const expected = Buffer.from(parts[2], 'base64');
    const actual = crypto.scryptSync(plainPassword, salt, 32, { N: 16384, r: 8, p: 1 });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function b64urlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function b64urlDecode(str: string): Buffer {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const norm = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(norm, 'base64');
}

export function createAccessToken(userId: number, email: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64urlEncode(
    JSON.stringify({
      sub: String(userId),
      email,
      iat: now,
      exp: now + JWT_EXPIRE_SECONDS,
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(signingInput).digest();
  return `${signingInput}.${b64urlEncode(sig)}`;
}

export function decodeAccessToken(token: string): { sub: string; email: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sigB64] = parts;
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest();
    const actualSig = b64urlDecode(sigB64);
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }
    const decoded = JSON.parse(b64urlDecode(payload).toString('utf-8'));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k === name) {
      return decodeURIComponent(v);
    }
  }
  return null;
}

class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();

  constructor(private maxAttempts = 10, private windowMs = 60_000) {}

  isAllowed(key: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const list = (this.hits.get(key) || []).filter((t) => t >= cutoff);
    if (list.length >= this.maxAttempts) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }
}

export const authRateLimiter = new SlidingWindowRateLimiter(10, 60_000);

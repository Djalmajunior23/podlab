import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const dataDir = resolve(process.env.DATA_DIR || 'data');
export const uploadDir = resolve(dataDir, 'uploads');
mkdirSync(uploadDir, { recursive: true });
export const db = new DatabaseSync(resolve(dataDir, 'podlab.sqlite'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','aluno')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS courses (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS units (
 id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id),
 name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', UNIQUE(course_id, name)
);
CREATE TABLE IF NOT EXISTS tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS podcasts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL,
 transcript TEXT NOT NULL DEFAULT '', audio TEXT NOT NULL, audio_name TEXT NOT NULL,
 audio_type TEXT NOT NULL, bytes INTEGER NOT NULL, duration INTEGER NOT NULL,
 cover TEXT, unit_id INTEGER NOT NULL REFERENCES units(id),
 status TEXT NOT NULL CHECK(status IN ('rascunho','publicado','oculto')),
 published_at TEXT, plays INTEGER NOT NULL DEFAULT 0, downloads INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS podcast_tags (
 podcast_id INTEGER REFERENCES podcasts(id) ON DELETE CASCADE, tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE,
 PRIMARY KEY(podcast_id,tag_id)
);
CREATE TABLE IF NOT EXISTS materials (
 id INTEGER PRIMARY KEY, podcast_id INTEGER NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
 title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('arquivo','link')), location TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS playlists (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS playlist_items (
 playlist_id INTEGER REFERENCES playlists(id) ON DELETE CASCADE, podcast_id INTEGER REFERENCES podcasts(id) ON DELETE CASCADE,
 position INTEGER NOT NULL, PRIMARY KEY(playlist_id,podcast_id)
);
CREATE TABLE IF NOT EXISTS favorites (
 user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, podcast_id INTEGER REFERENCES podcasts(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,podcast_id)
);
CREATE TABLE IF NOT EXISTS progress (
 user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, podcast_id INTEGER REFERENCES podcasts(id) ON DELETE CASCADE,
 seconds REAL NOT NULL, PRIMARY KEY(user_id,podcast_id)
);
CREATE TABLE IF NOT EXISTS captions (
 podcast_id INTEGER PRIMARY KEY REFERENCES podcasts(id) ON DELETE CASCADE,
 cues TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS podcast_activity (
 podcast_id INTEGER REFERENCES podcasts(id) ON DELETE CASCADE, day TEXT NOT NULL,
 plays INTEGER NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0, downloads INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(podcast_id, day)
);
CREATE INDEX IF NOT EXISTS activity_by_day ON podcast_activity(day);
CREATE TABLE IF NOT EXISTS play_receipts (
 id TEXT PRIMARY KEY, podcast_id INTEGER NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
 day TEXT NOT NULL, expires INTEGER NOT NULL, duration INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS receipts_by_expiry ON play_receipts(expires);
CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY);
CREATE INDEX IF NOT EXISTS podcast_publication ON podcasts(status, published_at);
`);

// Cada operação composta termina por inteiro, inclusive quando uma referência é inválida.
export function transaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
export const query = (sql, ...args) => db.prepare(sql).all(...args);
export const one = (sql, ...args) => db.prepare(sql).get(...args);
export const run = (sql, ...args) => db.prepare(sql).run(...args);

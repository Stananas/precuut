import { drizzle } from 'drizzle-orm/bun-sqlite'
import { Database } from 'bun:sqlite'
import * as schema from './schema'
import { join, dirname } from 'path'
import { mkdirSync } from 'fs'

const dbPath = join(import.meta.dir, '../../data/precuuter.db')
mkdirSync(dirname(dbPath), { recursive: true })

const sqlite = new Database(dbPath)
sqlite.run('PRAGMA journal_mode = WAL')
sqlite.run('PRAGMA foreign_keys = ON')

export const db = drizzle(sqlite, { schema })

export function initDb() {
  sqlite.run(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT 'Nouveau projet',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS paragraphs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      content TEXT NOT NULL DEFAULT '',
      "order" INTEGER NOT NULL DEFAULT 0,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS media_clips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      duration REAL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'video',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS paragraph_media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paragraph_id INTEGER NOT NULL REFERENCES paragraphs(id) ON DELETE CASCADE,
      media_clip_id INTEGER NOT NULL REFERENCES media_clips(id) ON DELETE CASCADE,
      in_point REAL DEFAULT 0,
      out_point REAL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      provider TEXT NOT NULL DEFAULT 'ollama',
      model TEXT NOT NULL DEFAULT '',
      thinking_enabled INTEGER NOT NULL DEFAULT 0,
      thinking_budget INTEGER NOT NULL DEFAULT 4096
    );
    INSERT OR IGNORE INTO settings (id, provider, model) VALUES (1, 'ollama', '');
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT 'Nouvelle conversation',
      messages TEXT NOT NULL DEFAULT '[]',
      provider TEXT NOT NULL DEFAULT 'ollama',
      model TEXT NOT NULL DEFAULT '',
      applied_actions TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  // migrate: add thinking columns if they don't exist yet
  try { sqlite.run(`ALTER TABLE settings ADD COLUMN thinking_enabled INTEGER NOT NULL DEFAULT 0`) } catch {}
  try { sqlite.run(`ALTER TABLE settings ADD COLUMN thinking_budget INTEGER NOT NULL DEFAULT 4096`) } catch {}
}

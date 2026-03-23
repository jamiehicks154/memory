import { Database, type SQLQueryBindings } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const DEFAULT_DB_PATH = join(homedir(), ".config", "opencode", "memory", "memory.db");

let defaultDb: Database | null = null;

function resolveMemoryDbPath(): string {
  return process.env.OPENCODE_MEMORY_DB_PATH || DEFAULT_DB_PATH;
}

function ensureParentDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
}

function initializeMemoryDb(db: Database): Database {
  db.run("PRAGMA journal_mode = WAL;");
  db.run("PRAGMA foreign_keys = ON;");
  db.run(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      memory_text TEXT NOT NULL,
      normalized_text TEXT NOT NULL,
      source_text TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('global', 'workspace')),
      workspace TEXT,
      category TEXT,
      confidence REAL NOT NULL DEFAULT 0.7,
      importance INTEGER NOT NULL DEFAULT 0,
      is_inferred INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'deleted')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_accessed_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_memories_scope_workspace
      ON memories (scope, workspace, status, updated_at);

    CREATE INDEX IF NOT EXISTS idx_memories_normalized
      ON memories (normalized_text, scope, workspace, status);

    CREATE TABLE IF NOT EXISTS memory_events (
      id TEXT PRIMARY KEY,
      memory_id TEXT NOT NULL,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(memory_id) REFERENCES memories(id)
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts
      USING fts5(
        memory_text,
        source_text,
        content = 'memories',
        content_rowid = 'rowid',
        tokenize = 'unicode61'
      );

    CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
      INSERT INTO memories_fts(rowid, memory_text, source_text)
      VALUES (new.rowid, new.memory_text, new.source_text);
    END;

    CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
      INSERT INTO memories_fts(memories_fts, rowid, memory_text, source_text)
      VALUES ('delete', old.rowid, old.memory_text, old.source_text);
    END;

    CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
      INSERT INTO memories_fts(memories_fts, rowid, memory_text, source_text)
      VALUES ('delete', old.rowid, old.memory_text, old.source_text);
      INSERT INTO memories_fts(rowid, memory_text, source_text)
      VALUES (new.rowid, new.memory_text, new.source_text);
    END;
  `);

  return db;
}

export function openMemoryDb(dbPath?: string): Database {
  const resolvedPath = dbPath || resolveMemoryDbPath();
  ensureParentDir(resolvedPath);
  return initializeMemoryDb(new Database(resolvedPath));
}

export function getDefaultMemoryDb(): Database {
  if (!defaultDb) {
    defaultDb = openMemoryDb();
  }
  return defaultDb;
}

export function getOne<TRow>(db: Database, sql: string, ...params: SQLQueryBindings[]): TRow | null {
  return (db.query(sql).get(...params) as TRow | null) ?? null;
}

export function getAll<TRow>(db: Database, sql: string, ...params: SQLQueryBindings[]): TRow[] {
  return db.query(sql).all(...params) as TRow[];
}

export function run(db: Database, sql: string, ...params: SQLQueryBindings[]): void {
  db.query(sql).run(...params);
}

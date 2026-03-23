import type { Database } from "bun:sqlite";
import { DEFAULT_LIMIT, type AddMemoryInput, type ListMemoriesInput, type MemoryRecord, type MemoryRow, type MemoryScope, type MemoryScopeFilter, type SearchMemoriesInput, type UpdateMemoryInput } from "./types.ts";
import { clamp01, clampImportance, normalizeMemoryText, normalizeWhitespace, normalizeWorkspace, nowIso } from "./utils.ts";
import { getAll, getOne, run } from "./db.ts";

function mapRow(row: MemoryRow): MemoryRecord {
  return {
    id: row.id,
    memoryText: row.memory_text,
    normalizedText: row.normalized_text,
    sourceText: row.source_text,
    scope: row.scope,
    workspace: row.workspace,
    category: row.category,
    confidence: row.confidence,
    importance: row.importance,
    isInferred: Boolean(row.is_inferred),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAccessedAt: row.last_accessed_at,
  };
}

function buildScopeClause(scope: MemoryScopeFilter, alias: string): string {
  if (scope === "global") {
    return `${alias}.scope = 'global'`;
  }
  if (scope === "workspace") {
    return `${alias}.scope = 'workspace' AND ${alias}.workspace = ?`;
  }
  return `(${alias}.scope = 'global' OR (${alias}.scope = 'workspace' AND ${alias}.workspace = ?))`;
}

function buildFtsQuery(query: string): string {
  const tokens = [
    ...new Set(
      normalizeMemoryText(query)
        .split(/[^a-z0-9]+/i)
        .filter((token) => token.length > 1),
    ),
  ];

  if (tokens.length === 0) {
    const phrase = normalizeWhitespace(query).replace(/"/g, '""');
    if (!phrase) {
      throw new Error("search query cannot be empty");
    }
    return `"${phrase}"`;
  }

  return tokens.map((token) => `${token}*`).join(" OR ");
}

function recordEvent(db: Database, memoryId: string, action: string, payload: unknown): void {
  run(
    db,
    `INSERT INTO memory_events (id, memory_id, action, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    memoryId,
    action,
    JSON.stringify(payload),
    nowIso(),
  );
}

export function getMemory(db: Database, id: string): MemoryRecord | null {
  const row = getOne<MemoryRow>(
    db,
    `SELECT *
     FROM memories
     WHERE id = ?
     LIMIT 1`,
    id,
  );

  if (!row) {
    return null;
  }

  const accessedAt = nowIso();
  run(
    db,
    `UPDATE memories
     SET last_accessed_at = ?
     WHERE id = ?`,
    accessedAt,
    id,
  );

  return {
    ...mapRow(row),
    lastAccessedAt: accessedAt,
  };
}

function getMemoryOrThrow(db: Database, id: string): MemoryRecord {
  const memory = getMemory(db, id);
  if (!memory) {
    throw new Error(`memory not found: ${id}`);
  }
  return memory;
}

function findActiveDuplicateMemory(
  db: Database,
  normalizedText: string,
  scope: MemoryScope,
  workspace: string | null,
  excludeId?: string,
): MemoryRow | null {
  if (excludeId) {
    return getOne<MemoryRow>(
      db,
      `SELECT *
       FROM memories
       WHERE normalized_text = ?
         AND scope = ?
         AND COALESCE(workspace, '') = COALESCE(?, '')
         AND status = 'active'
         AND id != ?
       LIMIT 1`,
      normalizedText,
      scope,
      workspace,
      excludeId,
    );
  }

  return getOne<MemoryRow>(
    db,
    `SELECT *
     FROM memories
     WHERE normalized_text = ?
       AND scope = ?
       AND COALESCE(workspace, '') = COALESCE(?, '')
       AND status = 'active'
     LIMIT 1`,
    normalizedText,
    scope,
    workspace,
  );
}

export function addMemory(db: Database, input: AddMemoryInput): { memory: MemoryRecord; created: boolean } {
  const memoryText = normalizeWhitespace(input.memoryText);
  if (!memoryText) {
    throw new Error("memory text cannot be empty");
  }

  const scope = input.scope ?? "global";
  const workspace = normalizeWorkspace(scope, input.workspace);
  const normalizedText = normalizeMemoryText(memoryText);
  const timestamp = nowIso();
  const sourceText = normalizeWhitespace(input.sourceText ?? memoryText);
  const confidence = clamp01(input.confidence, input.isInferred ? 0.85 : 0.95);
  const importance = clampImportance(input.importance);
  const isInferred = input.isInferred ? 1 : 0;
  const category = input.category ? normalizeWhitespace(input.category) : null;

  const existing = findActiveDuplicateMemory(db, normalizedText, scope, workspace);

  if (existing) {
    run(
      db,
      `UPDATE memories
       SET memory_text = ?,
           source_text = ?,
           category = ?,
           confidence = MAX(confidence, ?),
           importance = MAX(importance, ?),
           is_inferred = CASE
             WHEN is_inferred = 1 OR ? = 1 THEN 1
             ELSE 0
           END,
           updated_at = ?,
           last_accessed_at = ?
       WHERE id = ?`,
      memoryText,
      sourceText,
      category,
      confidence,
      importance,
      isInferred,
      timestamp,
      timestamp,
      existing.id,
    );

    recordEvent(db, existing.id, "upsert", {
      memoryText,
      scope,
      workspace,
      isInferred: Boolean(isInferred),
    });

    return {
      memory: getMemoryOrThrow(db, existing.id),
      created: false,
    };
  }

  const id = crypto.randomUUID();
  run(
    db,
    `INSERT INTO memories (
      id,
      memory_text,
      normalized_text,
      source_text,
      scope,
      workspace,
      category,
      confidence,
      importance,
      is_inferred,
      status,
      created_at,
      updated_at,
      last_accessed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    id,
    memoryText,
    normalizedText,
    sourceText,
    scope,
    workspace,
    category,
    confidence,
    importance,
    isInferred,
    timestamp,
    timestamp,
    timestamp,
  );

  recordEvent(db, id, "add", {
    memoryText,
    scope,
    workspace,
    isInferred: Boolean(isInferred),
  });

  return {
    memory: getMemoryOrThrow(db, id),
    created: true,
  };
}

export function listMemories(db: Database, input: ListMemoriesInput = {}): MemoryRecord[] {
  const scope = input.scope ?? "all";
  const limit = Math.max(1, Math.min(50, input.limit ?? DEFAULT_LIMIT));
  const workspace = input.workspace ? normalizeWhitespace(input.workspace) : null;
  const scopeClause = buildScopeClause(scope, "m");
  const scopeParams = scope === "global" ? [] : [workspace];

  const rows = getAll<MemoryRow>(
    db,
    `SELECT m.*
     FROM memories m
     WHERE m.status = 'active'
       AND ${scopeClause}
     ORDER BY
       CASE
         WHEN m.scope = 'workspace' AND m.workspace = ? THEN 0
         WHEN m.scope = 'global' THEN 1
         ELSE 2
        END ASC,
        m.updated_at DESC
     LIMIT ?`,
    ...scopeParams,
    workspace,
    limit,
  );

  return rows.map(mapRow);
}

export function searchMemories(db: Database, input: SearchMemoriesInput): MemoryRecord[] {
  const query = normalizeWhitespace(input.query);
  if (!query) {
    throw new Error("query cannot be empty");
  }

  const scope = input.scope ?? "all";
  const limit = Math.max(1, Math.min(20, input.limit ?? DEFAULT_LIMIT));
  const workspace = input.workspace ? normalizeWhitespace(input.workspace) : null;
  const scopeClause = buildScopeClause(scope, "m");
  const ftsQuery = buildFtsQuery(query);

  const scopeParams = scope === "global" ? [] : [workspace];
  const rows = getAll<MemoryRow>(
    db,
    `SELECT m.*
     FROM memories_fts
     JOIN memories m ON m.rowid = memories_fts.rowid
     WHERE m.status = 'active'
       AND ${scopeClause}
       AND memories_fts MATCH ?
     ORDER BY
       CASE
         WHEN m.scope = 'workspace' AND m.workspace = ? THEN 0
         WHEN m.scope = 'global' THEN 1
         ELSE 2
       END ASC,
       bm25(memories_fts) ASC,
       m.updated_at DESC
     LIMIT ?`,
    ...scopeParams,
    ftsQuery,
    workspace,
    limit,
  );

  if (rows.length > 0) {
    return rows.map(mapRow);
  }

  const normalizedQuery = normalizeMemoryText(query);
  const likeNeedle = `%${normalizedQuery}%`;
  const fallbackRows = getAll<MemoryRow>(
    db,
    `SELECT m.*
     FROM memories m
     WHERE m.status = 'active'
       AND ${scopeClause}
       AND (
         m.normalized_text LIKE ?
         OR LOWER(m.source_text) LIKE ?
       )
     ORDER BY
       CASE
         WHEN m.scope = 'workspace' AND m.workspace = ? THEN 0
         WHEN m.scope = 'global' THEN 1
         ELSE 2
       END ASC,
       m.updated_at DESC
     LIMIT ?`,
    ...scopeParams,
    likeNeedle,
    `%${query.toLowerCase()}%`,
    workspace,
    limit,
  );

  return fallbackRows.map(mapRow);
}

export function updateMemory(db: Database, input: UpdateMemoryInput): MemoryRecord {
  const existing = getMemory(db, input.id);
  if (!existing || existing.status !== "active") {
    throw new Error(`active memory not found: ${input.id}`);
  }

  const scope = input.scope ?? existing.scope;
  const memoryText =
    input.memoryText === undefined ? existing.memoryText : normalizeWhitespace(input.memoryText);
  if (!memoryText) {
    throw new Error("memory text cannot be empty");
  }

  const workspace = normalizeWorkspace(scope, input.workspace ?? existing.workspace);
  const timestamp = nowIso();
  const normalizedText = normalizeMemoryText(memoryText);
  const sourceText =
    input.sourceText === undefined ? existing.sourceText : normalizeWhitespace(input.sourceText) || existing.sourceText;
  const category =
    input.category === undefined
      ? existing.category
      : input.category
        ? normalizeWhitespace(input.category)
        : null;
  const confidence = clamp01(input.confidence, existing.confidence);
  const importance = input.importance === undefined ? existing.importance : clampImportance(input.importance);
  const isInferred = input.isInferred === undefined ? existing.isInferred : input.isInferred;
  const duplicate = findActiveDuplicateMemory(db, normalizedText, scope, workspace, input.id);

  if (duplicate) {
    throw new Error(`update would duplicate active memory: ${duplicate.id}`);
  }

  run(
    db,
    `UPDATE memories
     SET memory_text = ?,
         normalized_text = ?,
         source_text = ?,
         scope = ?,
         workspace = ?,
         category = ?,
         confidence = ?,
         importance = ?,
         is_inferred = ?,
         updated_at = ?,
         last_accessed_at = ?
     WHERE id = ?`,
    memoryText,
    normalizedText,
    sourceText,
    scope,
    workspace,
    category,
    confidence,
    importance,
    isInferred ? 1 : 0,
    timestamp,
    timestamp,
    input.id,
  );

  recordEvent(db, input.id, "update", {
    memoryText,
    scope,
    workspace,
  });

  return getMemoryOrThrow(db, input.id);
}

export function deleteMemory(db: Database, id: string): MemoryRecord {
  const existing = getMemory(db, id);
  if (!existing || existing.status !== "active") {
    throw new Error(`active memory not found: ${id}`);
  }

  const timestamp = nowIso();
  run(
    db,
    `UPDATE memories
     SET status = 'deleted',
         updated_at = ?,
         last_accessed_at = ?
     WHERE id = ?`,
    timestamp,
    timestamp,
    id,
  );

  recordEvent(db, id, "delete", {});
  return getMemoryOrThrow(db, id);
}

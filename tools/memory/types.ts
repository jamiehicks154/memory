export type MemoryScope = "global" | "workspace";
export type MemoryScopeFilter = MemoryScope | "all";
export type MemoryStatus = "active" | "deleted";

export interface MemoryRecord {
  id: string;
  memoryText: string;
  normalizedText: string;
  sourceText: string;
  scope: MemoryScope;
  workspace: string | null;
  category: string | null;
  confidence: number;
  importance: number;
  isInferred: boolean;
  status: MemoryStatus;
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string;
}

export interface MemoryRow {
  id: string;
  memory_text: string;
  normalized_text: string;
  source_text: string;
  scope: MemoryScope;
  workspace: string | null;
  category: string | null;
  confidence: number;
  importance: number;
  is_inferred: number;
  status: MemoryStatus;
  created_at: string;
  updated_at: string;
  last_accessed_at: string;
}

export interface AddMemoryInput {
  memoryText: string;
  sourceText?: string;
  scope?: MemoryScope;
  workspace?: string | null;
  category?: string | null;
  confidence?: number;
  importance?: number;
  isInferred?: boolean;
}

export interface SearchMemoriesInput {
  query: string;
  workspace?: string | null;
  scope?: MemoryScopeFilter;
  limit?: number;
}

export interface ListMemoriesInput {
  workspace?: string | null;
  scope?: MemoryScopeFilter;
  limit?: number;
}

export interface UpdateMemoryInput {
  id: string;
  memoryText?: string;
  sourceText?: string;
  scope?: MemoryScope;
  workspace?: string | null;
  category?: string | null;
  confidence?: number;
  importance?: number;
  isInferred?: boolean;
}

export interface ToolContext {
  directory?: string;
  worktree?: string;
}

export const DEFAULT_LIMIT = 10;
export const ACTIONS = new Set(["add", "search", "get", "list", "update", "delete"]);

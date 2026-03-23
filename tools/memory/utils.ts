import type { MemoryScope, MemoryScopeFilter, ToolContext } from "./types.ts";

export function nowIso(): string {
  return new Date().toISOString();
}

export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeMemoryText(value: string): string {
  return normalizeWhitespace(value).toLowerCase();
}

export function clamp01(value: number | undefined, fallback: number): number {
  if (value === undefined || Number.isNaN(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

export function clampImportance(value: number | undefined): number {
  if (value === undefined || Number.isNaN(value)) return 0;
  return Math.min(10, Math.max(0, Math.round(value)));
}

export function normalizeWorkspace(scope: MemoryScope, workspace?: string | null): string | null {
  if (scope === "global") return null;
  const value = workspace ? normalizeWhitespace(workspace) : "";
  if (!value) {
    throw new Error("workspace-scoped memories require a workspace path");
  }
  return value;
}

export function resolveScope(value: string | undefined, fallback: MemoryScope): MemoryScope {
  const resolved = value ?? fallback;
  if (resolved !== "global" && resolved !== "workspace") {
    throw new Error(`invalid memory scope: ${resolved}`);
  }
  return resolved;
}

export function resolveScopeFilter(value: string | undefined): MemoryScopeFilter {
  const resolved = value ?? "all";
  if (resolved !== "all" && resolved !== "global" && resolved !== "workspace") {
    throw new Error(`invalid memory scope filter: ${resolved}`);
  }
  return resolved;
}

export function resolveWorkspaceForTool(
  scope: MemoryScope | MemoryScopeFilter,
  workspace: string | undefined,
  context: ToolContext,
): string | null {
  if (scope === "global") {
    return null;
  }
  return workspace ?? context.worktree ?? context.directory ?? process.cwd();
}

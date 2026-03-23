import type { MemoryRecord } from "./types.ts";

export function formatMemory(memory: MemoryRecord): string {
  const parts = [
    `id: ${memory.id}`,
    `scope: ${memory.scope}${memory.workspace ? ` (${memory.workspace})` : ""}`,
    `memory: ${memory.memoryText}`,
    `source: ${memory.sourceText}`,
    `confidence: ${memory.confidence.toFixed(2)}`,
    `importance: ${memory.importance}`,
    `inferred: ${memory.isInferred ? "yes" : "no"}`,
    `status: ${memory.status}`,
    `updated: ${memory.updatedAt}`,
  ];

  if (memory.category) {
    parts.splice(3, 0, `category: ${memory.category}`);
  }

  return parts.join("\n");
}

export function formatMemoryList(label: string, memories: MemoryRecord[]): string {
  if (memories.length === 0) {
    return `${label}\n\n(no matching memories)`;
  }

  return [
    label,
    "",
    ...memories.flatMap((memory, index) => [
      `${index + 1}. ${memory.memoryText}`,
      `   id: ${memory.id}`,
      `   scope: ${memory.scope}${memory.workspace ? ` (${memory.workspace})` : ""}`,
      `   confidence: ${memory.confidence.toFixed(2)} · inferred: ${memory.isInferred ? "yes" : "no"} · updated: ${memory.updatedAt}`,
    ]),
  ].join("\n");
}

export function memoryError(message: string): string {
  return `memory error: ${message}`;
}

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import memoryTool from "./memory.ts";

const tempDir = mkdtempSync(join(tmpdir(), "opencode-memory-"));
process.env.OPENCODE_MEMORY_DB_PATH = join(tempDir, "memory.db");

const ctx = { directory: "/tmp/opencode-memory-workspace" };

function uniqueMemory(text: string): string {
  return `${text} ${crypto.randomUUID()}`;
}

function getId(text: string): string {
  const match = text.match(/id: ([^\n]+)/);
  if (!match?.[1]) {
    throw new Error(`Unable to parse memory id from:\n${text}`);
  }
  return match[1];
}

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("memory tool", () => {
  test("adds and searches durable memories", async () => {
    const memory = uniqueMemory("Jamie's dog is named Lalia");

    const addResult = String(
      await memoryTool.execute(
        { action: "add", memory, scope: "global", inferred: false },
        ctx as never,
      ),
    );

    const searchResult = String(
      await memoryTool.execute(
        { action: "search", query: "dog name" },
        ctx as never,
      ),
    );

    expect(addResult).toContain("Added memory");
    expect(searchResult).toContain(memory);
  });

  test("upserts duplicates and supports update/delete", async () => {
    const original = uniqueMemory("Jamie prefers dark mode");

    const first = String(
      await memoryTool.execute(
        { action: "add", memory: original, scope: "global", confidence: 0.8 },
        ctx as never,
      ),
    );

    const id = getId(first);

    const second = String(
      await memoryTool.execute(
        { action: "add", memory: original, scope: "global", confidence: 0.95, inferred: true },
        ctx as never,
      ),
    );

    const updatedText = uniqueMemory("Jamie prefers solarized dark");
    const updated = String(
      await memoryTool.execute(
        { action: "update", id, memory: updatedText, importance: 4 },
        ctx as never,
      ),
    );

    const deleted = String(
      await memoryTool.execute(
        { action: "delete", id },
        ctx as never,
      ),
    );

    const listed = String(
      await memoryTool.execute(
        { action: "list", scope: "global" },
        ctx as never,
      ),
    );

    expect(second).toContain("Updated existing memory");
    expect(updated).toContain(updatedText);
    expect(updated).toContain("importance: 4");
    expect(deleted).toContain("status: deleted");
    expect(listed).not.toContain(updatedText);
  });

  test("rejects updates that would duplicate another active memory", async () => {
    const firstText = uniqueMemory("alpha one");
    const secondText = uniqueMemory("beta two");

    const first = String(
      await memoryTool.execute(
        { action: "add", memory: firstText, scope: "global" },
        ctx as never,
      ),
    );

    const second = String(
      await memoryTool.execute(
        { action: "add", memory: secondText, scope: "global" },
        ctx as never,
      ),
    );

    const collision = String(
      await memoryTool.execute(
        { action: "update", id: getId(second), memory: firstText },
        ctx as never,
      ),
    );

    const listed = String(
      await memoryTool.execute(
        { action: "list", scope: "global", limit: 50 },
        ctx as never,
      ),
    );

    expect(first).toContain("Added memory");
    expect(second).toContain("Added memory");
    expect(collision).toContain("memory error: update would duplicate active memory");
    expect(listed).toContain(firstText);
    expect(listed).toContain(secondText);
  });

  test("allows clearing a category via update", async () => {
    const memory = uniqueMemory("Jamie likes pour-over coffee");

    const added = String(
      await memoryTool.execute(
        { action: "add", memory, scope: "global", category: "preferences" },
        ctx as never,
      ),
    );

    const id = getId(added);
    const updated = String(
      await memoryTool.execute(
        { action: "update", id, category: "" },
        ctx as never,
      ),
    );

    const fetched = String(
      await memoryTool.execute(
        { action: "get", id },
        ctx as never,
      ),
    );

    expect(added).toContain("category: preferences");
    expect(updated).not.toContain("category:");
    expect(fetched).not.toContain("category:");
  });
});

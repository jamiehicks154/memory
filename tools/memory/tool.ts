import { tool } from "@opencode-ai/plugin";
import { getDefaultMemoryDb } from "./db.ts";
import { formatMemory, formatMemoryList, memoryError } from "./format.ts";
import { addMemory, deleteMemory, getMemory, listMemories, searchMemories, updateMemory } from "./repository.ts";
import { ACTIONS, type ToolContext } from "./types.ts";
import { resolveScope, resolveScopeFilter, resolveWorkspaceForTool } from "./utils.ts";

export default tool({
  description:
    "Persist and retrieve durable user memory across sessions using a local SQLite database. " +
    "Use this for long-lived facts, preferences, relationships, and workspace conventions. " +
    "Actions: add, search, get, list, update, delete. " +
    "Do not store secrets, credentials, one-off task instructions, or speculative guesses.",
  args: {
    action: tool.schema
      .string()
      .describe("Memory action: add, search, get, list, update, or delete."),
    id: tool.schema
      .string()
      .optional()
      .describe("Memory record id. Required for get, update, and delete."),
    query: tool.schema
      .string()
      .optional()
      .describe("Search query for search action."),
    memory: tool.schema
      .string()
      .optional()
      .describe("Canonical memory text to store or update."),
    source_text: tool.schema
      .string()
      .optional()
      .describe("Optional source text from which the memory was derived."),
    scope: tool.schema
      .string()
      .optional()
      .describe("Use global or workspace for add/update, and all/global/workspace for search/list."),
    workspace: tool.schema
      .string()
      .optional()
      .describe("Workspace path for workspace-scoped memories. Defaults to the current directory."),
    category: tool.schema
      .string()
      .optional()
      .describe("Optional category like preference, relationship, identity, or convention."),
    confidence: tool.schema
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Confidence score from 0 to 1."),
    importance: tool.schema
      .number()
      .min(0)
      .max(10)
      .optional()
      .describe("Importance score from 0 to 10."),
    inferred: tool.schema
      .boolean()
      .optional()
      .describe("Whether the memory was inferred rather than explicitly stated."),
    limit: tool.schema
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("Maximum number of records to return."),
  },
  async execute(args, context) {
    if (!ACTIONS.has(args.action)) {
      return memoryError(`unsupported memory action: ${args.action}`);
    }

    const db = getDefaultMemoryDb();
    const toolContext = context as ToolContext;

    try {
      switch (args.action) {
        case "add": {
          if (!args.memory) {
            return memoryError("action 'add' requires the 'memory' field");
          }

          const scope = resolveScope(args.scope, "global");
          const workspace = resolveWorkspaceForTool(scope, args.workspace, toolContext);
          const result = addMemory(db, {
            memoryText: args.memory,
            sourceText: args.source_text,
            scope,
            workspace,
            category: args.category,
            confidence: args.confidence,
            importance: args.importance,
            isInferred: args.inferred,
          });

          return `${result.created ? "Added" : "Updated existing"} memory\n\n${formatMemory(result.memory)}`;
        }

        case "search": {
          if (!args.query) {
            return memoryError("action 'search' requires the 'query' field");
          }

          const scope = resolveScopeFilter(args.scope);
          const workspace = resolveWorkspaceForTool(scope, args.workspace, toolContext);
          const matches = searchMemories(db, {
            query: args.query,
            scope,
            workspace,
            limit: args.limit,
          });

          return formatMemoryList(`Search results for: ${args.query}`, matches);
        }

        case "get": {
          if (!args.id) {
            return memoryError("action 'get' requires the 'id' field");
          }

          const memory = getMemory(db, args.id);
          if (!memory) {
            return memoryError(`memory not found: ${args.id}`);
          }

          return formatMemory(memory);
        }

        case "list": {
          const scope = resolveScopeFilter(args.scope);
          const workspace = resolveWorkspaceForTool(scope, args.workspace, toolContext);
          const memories = listMemories(db, {
            scope,
            workspace,
            limit: args.limit,
          });

          return formatMemoryList("Active memories", memories);
        }

        case "update": {
          if (!args.id) {
            return memoryError("action 'update' requires the 'id' field");
          }

          if (
            args.memory === undefined &&
            args.source_text === undefined &&
            args.scope === undefined &&
            args.workspace === undefined &&
            args.category === undefined &&
            args.confidence === undefined &&
            args.importance === undefined &&
            args.inferred === undefined
          ) {
            return memoryError("action 'update' requires at least one field to change");
          }

          const scope = args.scope ? resolveScope(args.scope, "global") : undefined;
          const workspace = scope
            ? resolveWorkspaceForTool(scope, args.workspace, toolContext)
            : args.workspace;

          const updated = updateMemory(db, {
            id: args.id,
            memoryText: args.memory,
            sourceText: args.source_text,
            scope,
            workspace,
            category: args.category,
            confidence: args.confidence,
            importance: args.importance,
            isInferred: args.inferred,
          });

          return `Updated memory\n\n${formatMemory(updated)}`;
        }

        case "delete": {
          if (!args.id) {
            return memoryError("action 'delete' requires the 'id' field");
          }

          const deleted = deleteMemory(db, args.id);
          return `Deleted memory\n\n${formatMemory(deleted)}`;
        }
      }
    } catch (error) {
      return memoryError(error instanceof Error ? error.message : String(error));
    }

    return memoryError("unreachable action");
  },
});

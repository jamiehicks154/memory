# opencode-memory

`opencode-memory` is a Bun-native SQLite-backed memory tool for [OpenCode](https://opencode.ai/).

It ports the durable memory behavior from a Pi memory package into OpenCode's custom tool model, so the agent can store and retrieve long-lived user facts, preferences, relationships, and workspace conventions across sessions.

## Features

- local SQLite storage with WAL enabled,
- full-text search with FTS5 plus a substring fallback,
- `global` and `workspace` memory scopes,
- duplicate-aware upserts instead of noisy duplicates,
- update/delete support for corrected or stale facts,
- event logging for memory mutations,
- Bun-first implementation using `bun:sqlite`.

## What this is

This project is an **OpenCode custom tool**. It is not using the OpenCode plugin hook system.

That distinction matters because installation is done by placing the memory tool files in an OpenCode tools directory:

- project-local: `.opencode/tools/`
- global: `~/.config/opencode/tools/`

## Included tool

This package provides one tool:

- `memory`

Supported actions:

- `add`
- `search`
- `get`
- `list`
- `update`
- `delete`

## Storage

By default the SQLite database lives at:

```bash
~/.config/opencode/memory/memory.db
```

To override that location:

```bash
export OPENCODE_MEMORY_DB_PATH=/absolute/path/to/memory.db
```

## Install for local OpenCode use

### Option A: copy the tool directly

Copy the `tools/` contents into your global or project OpenCode tools directory so `memory.ts` and its sibling modules keep the same relative paths:

```bash
mkdir -p ~/.config/opencode/tools
cp -R tools/. ~/.config/opencode/tools/
```

Or for a single project:

```bash
mkdir -p .opencode/tools
cp -R tools/. .opencode/tools/
```

### Option B: symlink during development

```bash
mkdir -p ~/.config/opencode/tools
ln -sfn /absolute/path/to/opencode-memory/tools/memory ~/.config/opencode/tools/memory
ln -sf /absolute/path/to/opencode-memory/tools/memory.ts ~/.config/opencode/tools/memory.ts
```

## Project layout

- `tools/memory.ts` is the OpenCode entrypoint.
- `tools/memory/` contains the implementation split into database, repository, formatting, type, and utility modules.
- For future changes, edit the files in `tools/memory/` rather than growing the entrypoint again.

### Dependencies

OpenCode local tools can import npm packages from the OpenCode config directory. Ensure your config dir has a `package.json` containing:

```json
{
  "dependencies": {
    "@opencode-ai/plugin": "1.2.27"
  }
}
```

OpenCode installs those dependencies with Bun at startup.

## Usage examples

Add a memory:

```text
memory(action="add", memory="Jamie's dog is named Lalia", scope="global")
```

Search memory:

```text
memory(action="search", query="dog name")
```

List active memories:

```text
memory(action="list", scope="all")
```

Update memory:

```text
memory(action="update", id="<memory-id>", memory="Jamie's dog is named Laila")
```

Delete memory:

```text
memory(action="delete", id="<memory-id>")
```

## Development

Install dependencies:

```bash
bun install
```

Run checks:

```bash
bun run check
```

## Open source checklist

Before publishing, you may also want to:

- create a GitHub repository,
- add screenshots or a demo GIF,
- add a release workflow,
- publish versioned tags,
- document any future prompt/plugin integration you add on top of the tool.

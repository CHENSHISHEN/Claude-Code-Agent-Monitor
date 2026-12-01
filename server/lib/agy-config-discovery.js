/**
 * @file Read-only discovery of the local Antigravity (agy) CLI configuration:
 * the data home (DASHBOARD_AGY_HOME override), the parsed settings.json
 * summary, the MCP server folders under `mcp/`, and the built-in skills under
 * `builtin/skills`. Mirrors the shape of the Codex config discovery so the
 * Agent Config explorers stay symmetric.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { getAgyHome } = require("./agy-ingest");

/** Cap on any single file read (settings.json can accumulate long permission lists). */
const MAX_FILE_BYTES = 256 * 1024;

function stat(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

function safeRead(file) {
  const meta = stat(file);
  if (!meta?.isFile()) return null;
  try {
    const text = fs.readFileSync(file, "utf8");
    return {
      path: file,
      text: text.slice(0, MAX_FILE_BYTES),
      size: meta.size,
      mtime: meta.mtimeMs,
      truncated: meta.size > MAX_FILE_BYTES,
    };
  } catch {
    return null;
  }
}

/** True when the entry is a directory or a symlink resolving to one. */
function isDirEntry(base, entry) {
  if (entry.isDirectory()) return true;
  if (!entry.isSymbolicLink()) return false;
  return Boolean(stat(path.join(base, entry.name))?.isDirectory());
}

function list(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Parsed settings.json plus a small friendly summary of its notable keys. */
function readSettings(home) {
  const file = path.join(home, "settings.json");
  const read = safeRead(file);
  if (!read) return { file, exists: false, text: "", size: 0, mtime: null, summary: null };
  let parsed = null;
  try {
    parsed = JSON.parse(read.text);
  } catch {
    parsed = null;
  }
  const permissions = parsed?.permissions;
  const summary = parsed
    ? {
        model: typeof parsed.model === "string" ? parsed.model : null,
        agentMode: typeof parsed.agentMode === "string" ? parsed.agentMode : null,
        verbosity: typeof parsed.verbosity === "string" ? parsed.verbosity : null,
        allowNonWorkspaceAccess:
          typeof parsed.allowNonWorkspaceAccess === "boolean"
            ? parsed.allowNonWorkspaceAccess
            : null,
        allowedCommands: Array.isArray(permissions?.allow) ? permissions.allow.length : 0,
        trustedWorkspaces: Array.isArray(parsed?.trustedWorkspaces)
          ? parsed.trustedWorkspaces.length
          : 0,
      }
    : null;
  return { file, exists: true, ...read, summary };
}

/** MCP server folders: one entry per `mcp/<name>` directory with its tool count. */
function readMcpServers(home) {
  const base = path.join(home, "mcp");
  return list(base)
    .filter((entry) => isDirEntry(base, entry) && !entry.name.startsWith("."))
    .map((entry) => {
      const dir = path.join(base, entry.name);
      const tools = list(dir).filter((e) => e.isFile() && e.name.endsWith(".json")).length;
      return { name: entry.name, dir, tools };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Built-in skills shipped with the CLI: `builtin/skills/<name>/SKILL.md`. */
function readBuiltinSkills(home) {
  const base = path.join(home, "builtin", "skills");
  return list(base)
    .filter((entry) => isDirEntry(base, entry) && !entry.name.startsWith("."))
    .map((entry) => {
      const file = path.join(base, entry.name, "SKILL.md");
      const read = safeRead(file);
      if (!read) return null;
      return {
        name: entry.name,
        file,
        preview: read.text.replace(/^---[\s\S]*?---\s*/, "").slice(0, 260),
        mtime: read.mtime,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The native custom definitions live beside antigravity-cli under config/agents. */
function readAgentDefinitions(home) {
  const result = new Map();
  for (const base of [
    path.join(home, "agents"),
    path.join(home, "config", "agents"),
    ...(path.basename(home) === "antigravity-cli"
      ? [path.join(path.dirname(home), "config", "agents")]
      : []),
    path.join(home, "builtin", "agents"),
  ]) {
    for (const entry of list(base)) {
      if (entry.name.startsWith(".") || !entry.name.endsWith(".md")) continue;
      const file = path.join(base, entry.name);
      const preview = safeRead(file);
      if (!preview) continue;
      const frontmatter = /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s|$)/.exec(preview.text)?.[1] || "";
      const value = (key) =>
        frontmatter
          .match(new RegExp(`^${key}:[ \t]*(.+)$`, "m"))?.[1]
          ?.trim()
          .replace(/^["']|["']$/g, "") || null;
      const name = value("name") || entry.name.slice(0, -3);
      if (!result.has(name))
        result.set(name, { name, file, description: value("description"), model: value("model") });
    }
  }
  return [...result.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Full overview payload for GET /api/agy-config/overview. */
function readOverview() {
  const home = getAgyHome();
  const exists = stat(home)?.isDirectory() ?? false;
  const settings = readSettings(home);
  const mcp = exists ? readMcpServers(home) : [];
  const builtinSkills = exists ? readBuiltinSkills(home) : [];
  const agents = readAgentDefinitions(home);
  return {
    home,
    exists,
    settings,
    mcp,
    builtinSkills,
    agents,
    counts: { mcp: mcp.length, builtinSkills: builtinSkills.length, agents: agents.length },
  };
}

module.exports = { readOverview, MAX_FILE_BYTES };

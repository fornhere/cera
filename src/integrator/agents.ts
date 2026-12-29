import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import os from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { writeFileAtomic } from "../core/lock.js";

export type AgentId =
  | "claude-code"
  | "claude-desktop"
  | "codex"
  | "cursor"
  | "antigravity"
  | "gemini-cli"
  | "windsurf";

export interface AgentTarget {
  id: AgentId;
  label: string;
  detectPaths: string[];
  configPath: string;
  legacyConfigPaths?: string[];
  configKind: "json-mcpServers" | "toml-codex";
  rulePath?: string;
  ruleKind?: "markdown-block" | "cursor-mdc";
}

export interface AgentStatus {
  id: AgentId;
  label: string;
  detected: boolean;
  linked: boolean;
  configKind: "json-mcpServers" | "toml-codex";
  configPath: string;
  rulePath?: string;
  backupExists?: boolean;
}

export interface McpVerificationResult {
  ok: boolean;
  agentId?: AgentId;
  source: "linked-config" | "runtime";
  configLinked: boolean;
  command: string;
  args: string[];
  latencyMs: number;
  tools: string[];
  schemaTokens: number;
  error?: string;
}

const RULE_START = "<!-- cera:start -->";
const RULE_END = "<!-- cera:end -->";

const RULE_BODY = `${RULE_START}
## cera shared memory
- Resume with \`cera_map(agent,tablet)\` or omit tablet to discover projects. Use since with the last brief rev only if its context is still available. Add q for focused search. Follow MORE using page.
- For full tools in lite mode call \`cera_map(full:true)\` and refresh tools. Open only for detail (unseals). Keep preferences in \`profile\`. Claim tasks via \`cera_handoff(tablet,id,stage:"working",from)\`.
- After key decisions, milestones, or before stopping, call \`cera_save(tablet, text, kind, agent)\` (1 concise line; pass \`resolveId\` to archive completed \`next\` notes and \`summary\` when status shifts). Use \`cera_handoff\` to pass tasks to another agent.
${RULE_END}`;

const CURSOR_MDC_BODY = `---
description: cera shared wax-tablet memory across AI agents
alwaysApply: true
---
${RULE_BODY}
`;

export function getAgentTargets(home = os.homedir(), env = process.env): AgentTarget[] {
  const appData =
    env.APPDATA ||
    (process.platform === "darwin"
      ? path.join(home, "Library", "Application Support")
      : path.join(home, ".config"));

  const agyConfigDir = path.join(home, ".gemini", "config");
  const agyLegacyDir = path.join(home, ".gemini", "antigravity");
  const agyModernConfig = path.join(agyConfigDir, "mcp_config.json");
  const agyLegacyConfig = path.join(agyLegacyDir, "mcp_config.json");
  const useModernAgy = fsSync.existsSync(agyConfigDir) || !fsSync.existsSync(agyLegacyDir);

  return [
    {
      id: "claude-code",
      label: "Claude Code",
      detectPaths: [path.join(home, ".claude"), path.join(home, ".claude.json")],
      configPath: path.join(home, ".claude.json"),
      configKind: "json-mcpServers",
      rulePath: path.join(home, ".claude", "CLAUDE.md"),
      ruleKind: "markdown-block",
    },
    {
      id: "claude-desktop",
      label: "Claude Desktop",
      detectPaths: [path.join(appData, "Claude")],
      configPath: path.join(appData, "Claude", "claude_desktop_config.json"),
      configKind: "json-mcpServers",
    },
    {
      id: "codex",
      label: "Codex",
      detectPaths: [path.join(home, ".codex")],
      configPath: path.join(home, ".codex", "config.toml"),
      configKind: "toml-codex",
      rulePath: path.join(home, ".codex", "AGENTS.md"),
      ruleKind: "markdown-block",
    },
    {
      id: "cursor",
      label: "Cursor",
      detectPaths: [path.join(home, ".cursor")],
      configPath: path.join(home, ".cursor", "mcp.json"),
      configKind: "json-mcpServers",
      rulePath: path.join(home, ".cursor", "rules", "cera.mdc"),
      ruleKind: "cursor-mdc",
    },
    {
      id: "antigravity",
      label: "Antigravity",
      detectPaths: [agyLegacyDir, agyModernConfig],
      configPath: useModernAgy ? agyModernConfig : agyLegacyConfig,
      legacyConfigPaths: useModernAgy ? [agyLegacyConfig] : undefined,
      configKind: "json-mcpServers",
      rulePath: path.join(home, ".gemini", "GEMINI.md"),
      ruleKind: "markdown-block",
    },
    {
      id: "gemini-cli",
      label: "Gemini CLI",
      detectPaths: [path.join(home, ".gemini", "settings.json")],
      configPath: path.join(home, ".gemini", "settings.json"),
      configKind: "json-mcpServers",
      rulePath: path.join(home, ".gemini", "GEMINI.md"),
      ruleKind: "markdown-block",
    },
    {
      id: "windsurf",
      label: "Windsurf",
      detectPaths: [path.join(home, ".codeium", "windsurf")],
      configPath: path.join(home, ".codeium", "windsurf", "mcp_config.json"),
      configKind: "json-mcpServers",
    },
  ];
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export function resolveCeraMcpCommand(cliEntryAbsPath: string, lite = false): {
  command: string;
  args: string[];
} {
  return {
    command: process.execPath,
    args: [cliEntryAbsPath, "mcp", ...(lite ? ["--lite"] : [])],
  };
}

async function isConfigLinked(target: AgentTarget): Promise<boolean> {
  if (!(await exists(target.configPath))) return false;
  try {
    const raw = await fs.readFile(target.configPath, "utf8");
    if (target.configKind === "toml-codex") {
      return /^\[mcp_servers\.cera\]/m.test(raw);
    }
    const parsed = JSON.parse(raw) as { mcpServers?: Record<string, unknown> };
    return Boolean(parsed.mcpServers && parsed.mcpServers.cera);
  } catch {
    return false;
  }
}

export async function inspectAgents(
  home = os.homedir(),
  env = process.env
): Promise<AgentStatus[]> {
  const targets = getAgentTargets(home, env);
  const statuses: AgentStatus[] = [];
  for (const t of targets) {
    let detected = false;
    for (const dp of t.detectPaths) {
      if (await exists(dp)) {
        detected = true;
        break;
      }
    }
    const linked = await isConfigLinked(t);
    const backupExists = await exists(`${t.configPath}.cera.bak`);
    statuses.push({
      id: t.id,
      label: t.label,
      detected,
      linked,
      configKind: t.configKind,
      configPath: t.configPath,
      rulePath: t.rulePath,
      backupExists,
    });
  }
  return statuses;
}

function escapeTomlString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

const TOML_BLOCK_RE = /\r?\n?# cera:start[\s\S]*?# cera:end\r?\n?/g;

function upsertTomlMcp(raw: string, cmd: { command: string; args: string[] }): string {
  const cleaned = raw.replace(TOML_BLOCK_RE, "\n").trimEnd();
  // Also strip any manual [mcp_servers.cera] block if present without markers.
  const withoutManual = cleaned.replace(
    /\r?\n?\[mcp_servers\.cera\][\s\S]*?(?=\r?\n\[|$)/,
    ""
  ).trimEnd();
  const argsList = cmd.args.map((a) => `"${escapeTomlString(a)}"`).join(", ");
  const block = [
    "# cera:start",
    "[mcp_servers.cera]",
    `command = "${escapeTomlString(cmd.command)}"`,
    `args = [${argsList}]`,
    "# cera:end",
    "",
  ].join("\n");
  return withoutManual ? `${withoutManual}\n\n${block}` : block;
}

function removeTomlMcp(raw: string): string {
  return raw
    .replace(TOML_BLOCK_RE, "\n")
    .replace(/\r?\n?\[mcp_servers\.cera\][\s\S]*?(?=\r?\n\[|$)/, "")
    .trimEnd() + "\n";
}

function upsertMarkdownRule(raw: string): string {
  const re = new RegExp(`${RULE_START}[\\s\\S]*?${RULE_END}`, "m");
  if (re.test(raw)) {
    return raw.replace(re, RULE_BODY);
  }
  const trimmed = raw.trimEnd();
  return trimmed ? `${trimmed}\n\n${RULE_BODY}\n` : `${RULE_BODY}\n`;
}

function removeMarkdownRule(raw: string): string {
  const re = new RegExp(`\\r?\\n?${RULE_START}[\\s\\S]*?${RULE_END}\\r?\\n?`, "m");
  return raw.replace(re, "\n").trimEnd() + "\n";
}

async function backupOnce(filePath: string): Promise<void> {
  if (!(await exists(filePath))) return;
  const bak = `${filePath}.cera.bak`;
  if (!(await exists(bak))) {
    await fs.copyFile(filePath, bak);
  }
}

async function readOptional(file: string): Promise<string | undefined> {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function linkAgent(
  target: AgentTarget,
  cliEntryAbsPath: string,
  opts: { dryRun?: boolean; skipRules?: boolean; lite?: boolean } = {}
): Promise<{ changed: boolean; configPath: string; rulePath?: string }> {
  const cmd = resolveCeraMcpCommand(cliEntryAbsPath, opts.lite);
  if (opts.dryRun) {
    return { changed: true, configPath: target.configPath, rulePath: target.rulePath };
  }

  const raw = await readOptional(target.configPath);
  let config: string;
  if (target.configKind === "toml-codex") {
    config = upsertTomlMcp(raw ?? "", cmd);
  } else {
    let obj: unknown;
    try {
      obj = raw === undefined || raw.trim() === "" ? {} : JSON.parse(raw);
    } catch {
      throw new Error(`Invalid JSON in ${target.label} config. File left unchanged.`);
    }
    if (!isObject(obj) || (obj.mcpServers !== undefined && !isObject(obj.mcpServers))) {
      throw new Error(`Unexpected ${target.label} config. File left unchanged.`);
    }
    obj.mcpServers = { ...(obj.mcpServers ?? {}), cera: cmd };
    config = JSON.stringify(obj, null, 2) + "\n";
  }

  const rulePath = opts.skipRules ? undefined : target.rulePath;
  const rule = rulePath ? await readOptional(rulePath) : undefined;
  await backupOnce(target.configPath);
  if (rulePath) await backupOnce(rulePath);
  await writeFileAtomic(target.configPath, config);
  if (rulePath) {
    const next = target.ruleKind === "cursor-mdc" && rule === undefined
      ? CURSOR_MDC_BODY : upsertMarkdownRule(rule ?? "");
    await writeFileAtomic(rulePath, next);
  }

  return { changed: true, configPath: target.configPath, rulePath: target.rulePath };
}

export async function unlinkAgent(
  target: AgentTarget,
  opts: { sharedTargets?: AgentTarget[] } = {}
): Promise<{ removed: boolean; configPath: string }> {
  let removed = false;
  const configPaths = [target.configPath, ...(target.legacyConfigPaths ?? [])];
  for (const cfgPath of configPaths) {
    if (!(await exists(cfgPath))) continue;
    try {
      const raw = await fs.readFile(cfgPath, "utf8");
      if (target.configKind === "toml-codex") {
        if (/\[mcp_servers\.cera\]/.test(raw)) {
          await writeFileAtomic(cfgPath, removeTomlMcp(raw));
          removed = true;
        }
      } else if (raw.trim() !== "") {
        const obj = JSON.parse(raw) as { mcpServers?: Record<string, unknown> };
        if (obj.mcpServers && obj.mcpServers.cera) {
          delete obj.mcpServers.cera;
          await writeFileAtomic(cfgPath, JSON.stringify(obj, null, 2) + "\n");
          removed = true;
        }
      }
    } catch {
      // Skip malformed config safely.
    }
  }

  let ruleStillNeeded = false;
  if (target.rulePath && opts.sharedTargets) {
    for (const other of opts.sharedTargets) {
      if (other.id !== target.id && other.rulePath === target.rulePath) {
        if (await isConfigLinked(other)) {
          ruleStillNeeded = true;
          break;
        }
      }
    }
  }

  if (target.rulePath && !ruleStillNeeded && (await exists(target.rulePath))) {
    const raw = await fs.readFile(target.rulePath, "utf8");
    if (target.ruleKind === "cursor-mdc" && raw === CURSOR_MDC_BODY) {
      await fs.unlink(target.rulePath);
    } else if (raw.includes(RULE_START)) {
      await writeFileAtomic(target.rulePath, removeMarkdownRule(raw));
    }
  }

  return { removed, configPath: target.configPath };
}

function unescapeTomlString(s: string): string {
  return s.replace(/\\(["\\])/g, "$1");
}

async function extractConfiguredMcpCommand(
  target: AgentTarget
): Promise<{ command: string; args: string[] } | null> {
  if (!(await exists(target.configPath))) return null;
  try {
    const raw = await fs.readFile(target.configPath, "utf8");
    if (target.configKind === "toml-codex") {
      const sectionMatch = raw.match(
        /(?:^|\r?\n)\[mcp_servers\.cera\][ \t]*(?:\r?\n|$)([\s\S]*?)(?=\r?\n\[|$)/
      );
      if (!sectionMatch) return null;
      const body = sectionMatch[1];
      const cmdMatch = body.match(/^\s*command\s*=\s*"((?:\\.|[^"\\])*)"/m);
      if (!cmdMatch) return null;
      const argsMatch = body.match(/^\s*args\s*=\s*\[([\s\S]*?)\]/m);
      const args: string[] = [];
      if (argsMatch) {
        const strRe = /"((?:\\.|[^"\\])*)"/g;
        let m: RegExpExecArray | null;
        while ((m = strRe.exec(argsMatch[1])) !== null) {
          args.push(unescapeTomlString(m[1]));
        }
      }
      return { command: unescapeTomlString(cmdMatch[1]), args };
    }

    const parsed = JSON.parse(raw) as {
      mcpServers?: Record<string, { command?: unknown; args?: unknown }>;
    };
    const entry = parsed?.mcpServers?.cera;
    if (!entry || typeof entry.command !== "string" || !entry.command.trim()) return null;
    const args = Array.isArray(entry.args) ? entry.args.map(String) : [];
    return { command: entry.command, args };
  } catch {
    return null;
  }
}

/**
 * Spawns a real stdio MCP handshake (`initialize` + `tools/list`) against either
 * a linked agent's on-disk MCP configuration or the local Cera CLI entrypoint.
 */
export async function verifyMcpConnection(opts: {
  agentId?: AgentId;
  cliEntryAbsPath: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<McpVerificationResult> {
  const targets = getAgentTargets(opts.home, opts.env);
  const target = opts.agentId ? targets.find((t) => t.id === opts.agentId) : undefined;
  if (opts.agentId && !target) {
    return {
      ok: false,
      agentId: opts.agentId,
      source: "runtime",
      configLinked: false,
      command: "",
      args: [],
      latencyMs: 0,
      tools: [],
      schemaTokens: 0,
      error: `Unknown agent: ${opts.agentId}`,
    };
  }

  const linkedOnDisk = target ? await isConfigLinked(target) : false;
  const configured = target ? await extractConfiguredMcpCommand(target) : null;
  if (target && linkedOnDisk && !configured) {
    return {
      ok: false,
      agentId: opts.agentId,
      source: "linked-config",
      configLinked: true,
      command: "",
      args: [],
      latencyMs: 0,
      tools: [],
      schemaTokens: 0,
      error: `${target.label} config contains a cera entry with an invalid or missing command`,
    };
  }

  const fallback = resolveCeraMcpCommand(opts.cliEntryAbsPath);
  const resolved = configured || fallback;
  const source: "linked-config" | "runtime" = configured ? "linked-config" : "runtime";
  const timeoutMs = opts.timeoutMs ?? 5000;

  const tempHome = await fs.mkdtemp(path.join(os.tmpdir(), "cera-probe-"));
  const started = Date.now();
  const transport = new StdioClientTransport({
    command: resolved.command,
    args: resolved.args,
    stderr: "pipe",
    env: { ...(opts.env || process.env), CERA_HOME: tempHome } as Record<string, string>,
  });
  const client = new Client({ name: "cera-console-verifier", version: "0.1.0" });
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const result = await Promise.race([
      (async () => {
        await client.connect(transport);
        const initial = await client.listTools();
        if (resolved.args.includes("--lite") && initial.tools.length === 1 && initial.tools[0].name === "cera_map") {
          await client.callTool({ name: "cera_map", arguments: { full: true } });
          return client.listTools();
        }
        return initial;
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`MCP stdio handshake timed out after ${Math.round(timeoutMs / 1000)}s`)),
          timeoutMs
        );
      }),
    ]);

    const latencyMs = Math.max(1, Date.now() - started);
    const toolNames = result.tools.map((t) => t.name);
    const { countTokens } = await import("../core/tokens.js");
    const schemaTokens = countTokens(JSON.stringify(result.tools));
    const required = ["cera_map", "cera_open", "cera_save", "cera_handoff"];
    const missing = required.filter((r) => !toolNames.includes(r));

    return {
      ok: missing.length === 0,
      agentId: opts.agentId,
      source,
      configLinked: Boolean(configured),
      command: resolved.command,
      args: resolved.args,
      latencyMs,
      tools: toolNames,
      schemaTokens,
      ...(missing.length > 0 ? { error: `Missing tools: ${missing.join(", ")}` } : {}),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      agentId: opts.agentId,
      source,
      configLinked: Boolean(configured),
      command: resolved.command,
      args: resolved.args,
      latencyMs: Math.max(1, Date.now() - started),
      tools: [],
      schemaTokens: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
    await client.close().catch(() => {});
    await fs.rm(tempHome, { recursive: true, force: true }).catch(() => {});
  }
}

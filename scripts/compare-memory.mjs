import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { countTokens as tokens } from "../dist/core/tokens.js";

if (!process.argv[2]) throw Error("Pass the directory of the isolated peer installations.");
const lab = path.resolve(process.argv[2]);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const base = await fs.mkdtemp(path.join(os.tmpdir(), "mc-"));
console.log("Sandbox", base);

async function connect(name, root) {
  const vault = path.join(root, "vault");
  await fs.mkdir(vault, { recursive: true });
  const env = {
    USERPROFILE: root, HOME: root, APPDATA: root, LOCALAPPDATA: root, TEMP: root, TMP: root,
    CERA_HOME: root, MEMORY_FILE_PATH: path.join(root, "graph.jsonl"),
    BASIC_MEMORY_HOME: vault, BASIC_MEMORY_CONFIG_DIR: path.join(root, "config"),
    BASIC_MEMORY_DEFAULT_SEARCH_TYPE: "text", BASIC_MEMORY_FORCE_LOCAL: "true",
    BASIC_MEMORY_CLOUD_MODE: "false", BASIC_MEMORY_INDEX_CHANGES: "false",
    BASIC_MEMORY_LOG_LEVEL: "WARNING", FASTEMBED_CACHE_PATH: path.join(root, "cache"),
    HF_HOME: path.join(root, "hf"), HF_HUB_OFFLINE: "1", HF_HUB_DISABLE_TELEMETRY: "1",
    DO_NOT_TRACK: "1", PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", NO_COLOR: "1"
  };
  const args = {
    cera: [cli, "mcp"],
    vault: [path.join(lab, "node_modules/@bitbonsai/mcpvault/dist/server.js"), vault],
    graph: [path.join(lab, "node_modules/@modelcontextprotocol/server-memory/dist/index.js")],
    basic: ["mcp"]
  }[name];
  const transport = new StdioClientTransport({
    command: name === "basic" ? path.join(lab, "bm/Scripts/basic-memory.exe") : process.execPath,
    args, cwd: root, env, stderr: "pipe"
  });
  let errors = "";
  transport.stderr.on("data", s => errors = (errors + s).slice(-1200));
  const client = new Client({ name: "memory-eval", version: "1.0" });
  try {
    await client.connect(transport, { timeout: 90000 });
    const { tools } = await client.listTools();
    async function call([tool, input]) {
      const result = await client.callTool({ name: tool, arguments: input }, undefined, { timeout: 90000 });
      const text = result.content.map(c => c.text ?? "").join("\n");
      if (result.isError) throw Error(tool + " " + text.slice(0, 500));
      return { text, cost: tokens(tool) + tokens(JSON.stringify(input)) + tokens(text) };
    }
    return { call, schema: tokens(JSON.stringify(tools)), stop: () => client.close() };
  } catch (e) {
    await client.close();
    console.error(name, errors);
    throw e;
  }
}

function write(name, id, text, append) {
  const file = id + ".md";
  switch (name) {
    case "cera": return ["cera_save", { tablet: id, text }];
    case "vault": return ["write_note", { path: file, content: append ? "\n" + text : text,
      ...(append && { mode: "append" }) }];
    case "graph": return append
      ? ["add_observations", { observations: [{ entityName: id, contents: [text] }] }]
      : ["create_entities", { entities: [{ name: id, entityType: "note", observations: [text] }] }];
    case "basic": return [append ? "bm_edit" : "bm_write", { project: "main", identifier: file,
      ...(append && { command: "append" }), content: append ? "\n" + text : text }];
  }
}

function lookup(name, query) {
  switch (name) {
    case "cera": return ["cera_map", { q: query }];
    case "vault": return ["search_notes", { query, limit: 2 }];
    case "graph": return ["search_nodes", { query, limit: 2 }];
    case "basic": return ["bm_search", { project: "main", query, mode: "text", lines: 0, page_size: 2 }];
  }
}

function read(name, id, ref) {
  switch (name) {
    case "cera": return ["cera_map", { q: ref }];
    case "vault": return ["read_note", { path: id + ".md" }];
    case "graph": return ["open_nodes", { names: [id] }];
    case "basic": return ["bm_read", { project: "main", identifier: id + ".md", include_frontmatter: false }];
  }
}

const words = [
  ["ödeme", "odeme", "tahsilat"], ["güvenlik", "guvenlik", "emniyet"],
  ["dönüş", "donus", "iade"], ["başvuru", "basvuru", "müracaat"],
  ["görev", "gorev", "vazife"], ["iletişim", "iletisim", "haberleşme"]
];
const sizes = [220, 221, 480, 900];
function fixture(layout) {
  const rows = Array.from({ length: 48 }, (_, i) => {
    const id = "p" + (100 + (layout === "group" ? Math.floor(i / 16) : i));
    const key = "K" + (1000 + i);
    const answer = "V" + (1000 + (i * 713 + 17) % 9000);
    const topic = i % 8 === 0 ? words[i / 8] : null;
    const text = key + " " + answer + " " + (topic?.[0] ?? "kontrol") +
      " için seçilen sürümdür. Gece denemesi tamamlandı. Ekip sonuçları onayladı. Önceki sürüm yedekte kalacak.";
    return { id, key, answer, text, topic };
  });
  const limits = sizes.map(n => {
    const head = "Belge " + n + ". ";
    const tail = " Son karar Z" + n + ".";
    const text = head + "Yedek veri denetimi tamamlandı. ".repeat(40).slice(0, n - head.length - tail.length) + tail;
    return { id: "belge" + n, text };
  });
  return { rows, limits };
}

async function run(name, layout) {
  const root = path.join(base, name, layout);
  const { rows, limits } = fixture(layout);
  const seen = new Set();
  const writer = await connect(name, root);
  const stats = { schema: writer.schema, write: 0, exact: 0, hits: 0, intact: 0,
    archived: 0, terms: [0, 0, 0], lengths: [], split: [] };
  const log = [];
  // Separate boundary controls. Only the 48 short records count towards costs.
  const parts = name === "cera" ? limits.map(({ id, text }) =>
    text.match(/.{1,195}(?: |$)/g).map(s => ({ id: "part" + id, text: s.trim() }))) : [];
  try {
    for (const row of [...rows, ...limits, ...parts.flat()]) {
      const { text, cost } = await writer.call(write(name, row.id, row.text, seen.has(row.id)));
      seen.add(row.id);
      if (row.key) stats.write += cost;
      if (name === "cera") {
        row.ref = text.match(/\b[\w-]+#[a-f0-9]+\b/)?.[0];
        if (!row.ref) throw Error(text);
        stats.archived += Number(text.match(/cooled (\d+)/)?.[1] ?? 0);
      }
    }
  } finally {
    await writer.stop();
  }

  const reader = await connect(name, root);
  try {
    for (const row of rows) {
      const { text, cost } = await reader.call(lookup(name, row.key));
      stats.exact += cost;
      const found = text.includes(row.answer);
      stats.hits += Number(found);
      log.push({ key: row.key, found, cost, text });
      if (row.topic) {
        for (const [i, term] of row.topic.entries()) {
          const result = await reader.call(lookup(name, term));
          stats.terms[i] += Number(result.text.includes(row.answer));
          log.push({ term, ...result });
        }
      }
    }

    // Direct reads are integrity checks, never part of the search budget.
    const direct = async row => (await reader.call(read(name, row.id, row.ref))).text;
    for (const row of rows) {
      if ((await direct(row)).includes(row.text)) stats.intact++;
      else log.push({ missing: row.key });
    }
    for (const row of limits) {
      const result = await direct(row);
      stats.lengths.push(result.includes(row.text));
      log.push({ length: row.text.length, result });
    }
    for (const group of parts) {
      const recovered = [];
      for (const part of group) {
        const result = await direct(part);
        recovered.push(result.slice(result.indexOf("] ") + 2).trim());
      }
      stats.split.push(recovered.join(" ") === limits[stats.split.length].text);
    }
  } finally {
    await reader.stop();
  }
  await fs.writeFile(path.join(root, "calls.json"), JSON.stringify(log, null, 2));
  console.log(name, layout, JSON.stringify(stats));
  return { name, layout, ...stats };
}

const results = [];
for (const name of ["basic", "cera", "vault", "graph"]) {
  for (const layout of ["group", "single"]) results.push(await run(name, layout));
}
// Reuse recorded searches. If a vault excerpt is incomplete, fetch just its matched line.
async function measureFullNotes(result) {
  const { name, layout } = result;
  const root = path.join(base, name, layout);
  const log = JSON.parse(await fs.readFile(path.join(root, "calls.json"), "utf8"));
  const searches = log.filter(item => item.key);
  const vault = name === "vault" ? await connect(name, root) : null;
  result.fullCost = result.exact;
  result.withoutNotice = result.exact;
  result.fullHits = 0;
  result.followUps = 0;
  result.ceraTwoHits = 0;
  try {
    for (const row of fixture(layout).rows) {
      const { text } = searches.find(item => item.key === row.key);
      if (name === "basic") {
        const clean = text.split("\n\nSemantic results current as of")[0];
        result.withoutNotice += tokens(clean) - tokens(text);
      }
      if (name === "cera" && text.includes("(2 hits)")) result.ceraTwoHits++;
      if (text.includes(row.text)) {
        result.fullHits++;
      } else if (vault) {
        const hit = JSON.parse(text)[0];
        if (!hit?.ln) continue;
        const line = await vault.call(["read_note_lines", { path: hit.p, startLine: hit.ln, endLine: hit.ln }]);
        result.followUps++;
        result.fullCost += line.cost;
        if (line.text.includes(row.text)) result.fullHits++;
        log.push({ lineOf: row.key, ...line });
      }
    }
  } finally {
    if (vault) await vault.stop();
  }
  if (vault) await fs.writeFile(path.join(root, "calls.json"), JSON.stringify(log, null, 2));
  console.log(name, layout, "full notes", result.fullHits, result.fullCost);
}

for (const result of results) await measureFullNotes(result);

await fs.writeFile(path.join(base, "results.json"), JSON.stringify(results, null, 2));

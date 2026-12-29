// Run after npm run build. Each size gets a new home shared by seven independent MCP servers.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CeraStore } from "../dist/core/store.js";
import { countTokens } from "../dist/core/tokens.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const tablet = "scale";
const clients = Array.from({ length: 7 }, (_, i) => "writer" + i);
const base = await fs.mkdtemp(path.join(os.tmpdir(), "cera-scale-"));
console.log(base);

async function run(count) {
  const root = path.join(base, String(count));
  await fs.mkdir(root);
  const sessions = clients.map(name => new Client({ name, version: "1" }));
  const expected = new Map();
  let writes = 0, writeTokens = 0, full = 0, delta = 0;
  try {
    await Promise.all(sessions.map(client => client.connect(new StdioClientTransport({
      command: process.execPath, args: [cli, "mcp"], cwd: root, stderr: "ignore",
      env: { CERA_HOME: root, HOME: root, USERPROFILE: root, APPDATA: root, LOCALAPPDATA: root }
    }))));
    async function call(i, name, args) {
      const result = await sessions[i].callTool({ name, arguments: args }, undefined, { timeout: 90000 });
      const text = result.content[0].text;
      assert.ok(!result.isError, text);
      return { text, cost: countTokens(name) + countTokens(JSON.stringify(args)) + countTokens(text) };
    }
    const groups = await Promise.all(clients.map(async (agent, i) => {
      const notes = [];
      for (let n = i; n < count; n += clients.length) {
        notes.push("Kayıt " + n + " — Güncelleme sonrası ekip onayı geldi. " +
          (n % 50 === 0 ? "Ölçüm 🧭 ve kararlar. ".repeat(20) : "") + "Sonuç Z" + (n * 29 + 17));
      }
      const ids = [];
      for (let j = 0; j < notes.length; j += 128) {
        const text = notes.slice(j, j + 128);
        const res = await call(i, "cera_save", { tablet, agent, text });
        writes++;
        writeTokens += res.cost;
        const refs = res.text.match(/\b[a-f0-9]{12}\b/g) ?? [];
        assert.equal(refs.length, text.length);
        refs.forEach((id, k) => expected.set(id, text[k]));
        ids.push(...refs);
      }
      return ids;
    }));
    assert.equal(expected.size, count);
    const snap = await new CeraStore(root).getTabletWithArchive(tablet, Infinity);
    const rows = [...snap.archive, ...snap.tablet.entries];
    assert.equal(rows.length, count);
    assert.equal(snap.tablet.rev, count);
    assert.equal(new Set(rows.map(r => r.rev)).size, count);
    assert.deepEqual(new Map(rows.map(r => [r.id, r.text])), expected);

    // Same 10 source checks per agent with and without the caller's prior revision.
    for (const [i, ids] of groups.entries()) {
      const q = ids.slice(0, 12);
      const args = { tablet, agent: clients[i], q };
      const items = q.map(id => expected.get(id));
      const first = await call(i, "cera_map", args);
      const data = JSON.parse(first.text);
      assert.deepEqual(data.items, items);
      delta += first.cost;
      full += first.cost;
      const watched = { agent: args.agent, q: data.watch };
      const replay = await call(i, "cera_map", watched);
      assert.deepEqual(JSON.parse(replay.text).items, items);
      for (let k = 1; k < 10; k++) {
        const next = await call(i, "cera_map", { ...watched, since: data.rev });
        assert.equal(next.text, "=");
        delta += next.cost;
        // Identical deterministic full read, counted without a revision.
        full += replay.cost;
      }
    }
    console.log(JSON.stringify({ count, archived: snap.archive.length, verified: rows.length,
      writes, writeTokens, full, delta, repeatedSaving: (100 - 100 * delta / full).toFixed(1) }));
  } finally {
    await Promise.allSettled(sessions.map(client => client.close()));
  }
}

for (const count of [100, 1000, 10000]) await run(count);

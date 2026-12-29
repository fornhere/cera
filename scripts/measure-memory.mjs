// Run after npm run build. Optional first argument is a previous local build's dist/cli.js.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CeraStore } from "../dist/core/store.js";
import { countTokens } from "../dist/core/tokens.js";

const current = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const baseline = process.argv[2] ? path.resolve(process.argv[2]) : current;
const root = await fs.mkdtemp(path.join(os.tmpdir(), "cera-measure-"));
const store = new CeraStore(root);
const agent = "codex", tablet = "urun-1";

async function measure(mode) {
  const lite = mode === "lite";
  const old = mode === "pair" || mode === "check-rev";
  const client = new Client({ name: agent, version: "1" });
  const env = { CERA_HOME: root, HOME: root, USERPROFILE: root, APPDATA: root };
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [old ? baseline : current, "mcp", ...(lite ? ["--lite"] : [])], env,
    }));
    const definitions = async () => countTokens(JSON.stringify((await client.listTools()).tools));
    const schema = await definitions();
    let total = schema;
    const call = async (name, args) => {
      const response = await client.callTool({ name, arguments: args });
      assert.ok(!response.isError);
      const text = response.content[0].text;
      total += countTokens(name) + countTokens(JSON.stringify(args)) + countTokens(text);
      return text;
    };
    let since;
    return {
      client, mode, schema,
      async read(i, rev) {
        let text;
        if (old) {
          text = await call("cera_map", { agent });
          const mapped = text.match(/urun-1 \[.*? r(\d+)\]/);
          if (mode === "pair" || Number(mapped?.[1]) !== since) {
            text += "\n" + await call("cera_open", { tablet, agent });
          }
        } else {
          text = await call("cera_map", { agent, tablet, ...(since !== undefined && { since }) });
        }
        if (i === 0) {
          for (const term of ["Türkçe", "Adım 39", "Görev 1 —", "Bildirim ekranını"]) assert.ok(text.includes(term));
        } else if (since !== rev) {
          assert.ok(text.includes("Güncelleme " + i));
        } else if (!old) {
          assert.equal(text, `${tablet} r${rev} unchanged`);
        } else assert.ok(text.includes("r" + rev + "]"));
        since = rev;
        return total;
      },
      async write() {
        const before = total;
        if (lite) {
          await call("cera_map", { full: true });
          total += await definitions();
        }
        // Use a separate tablet to keep the shared read fixture unchanged.
        const saved = await call("cera_save", { tablet: "report", agent, text: "Sandbox kontrolü tamamlandı.", kind: "fact" });
        assert.match(saved, /^SAVED/);
        await store.deleteTablet("report");
        return total - before;
      },
    };
  } catch (err) {
    await client.close();
    throw err;
  }
}

const runs = [];
try {
  await store.saveEntry({ tablet: "profile", text: "Yanıtlar Türkçe ve kısa olsun. Kararları proje bazında takip et.", agent: "cursor" });
  for (let i = 1; i <= 30; i++) await store.saveEntry({ tablet: "urun-" + i, agent,
    text: "Ödeme ve sipariş akışı kontrol edildi. Yayın öncesi müşteri geri bildirimlerine göre bildirim ekranı güncellenecek." });
  for (let i = 0; i < 40; i++) await store.saveEntry({ tablet, kind: i % 2 ? "decision" : "fact", agent: "antigravity",
    text: `Adım ${i} — Ödeme ekranında onay kodu denemeleri sınırlandı. Mobil kullanıcılar için açıklama ve hata bildirimi yenilendi.` });
  for (let i = 1; i <= 12; i++) await store.addHandoff({ tablet, from: "claude-code", to: agent,
    task: `Görev ${i} — Bildirim ekranını incele. Eksikleri listele, düzelt ve mobil görünümü doğrula.` });

  for (const mode of ["pair", "check-rev", "standard", "lite"]) runs.push(await measure(mode));
  for (let i = 0; i < 10; i++) {
    if (i === 3 || i === 7) await store.saveEntry({ tablet, agent: "cursor", kind: "decision",
      text: `Güncelleme ${i} — Ödeme ekranındaki uyarı düzeltildi.` });
    const { rev } = await store.getTablet(tablet);
    for (const run of runs) {
      run.ten = await run.read(i, rev);
      if (!i) run.first = run.ten;
    }
  }
  for (const run of runs) run.withSave = run.ten + await run.write();
  console.table(runs.map(({ mode, schema, first, ten, withSave }) => ({ mode, schema, first, ten, withSave })));
} finally {
  await Promise.allSettled(runs.map(run => run.client.close()));
  await fs.rm(root, { recursive: true, force: true });
}

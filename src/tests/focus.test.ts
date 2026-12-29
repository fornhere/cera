import { test, TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { CeraStore } from "../core/store.js";

async function sandbox(t: TestContext) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cera-focus-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return new CeraStore(dir);
}

test("batches validate before writing, keep order and only skip verified sources for the same agent", async t => {
  const store = await sandbox(t);
  const tablet = "notes";
  const text = Array.from({ length: 24 }, (_, i) => "Item " + i + " " + "a".repeat(300) + " tail" + i);
  await assert.rejects(store.saveEntry({ tablet, text: ["keep", " "] }), /empty/);
  assert.equal(await store.getTablet(tablet), null);
  const saved = await store.saveEntry({ tablet, text });
  assert.equal(saved.tablet.rev, text.length);
  const ids = saved.batch!.map(e => e.id);
  const first = JSON.parse(await store.readNotes(tablet, ids, "alice"));
  assert.deepEqual(first.items, text);
  assert.equal(await store.readNotes(undefined, first.watch, "alice", first.rev), "=");
  await assert.rejects(store.readNotes(undefined, first.watch, "bob", first.rev), /RESET/);
  const fresh = new CeraStore(store.rootDir);
  await assert.rejects(fresh.readNotes(undefined, first.watch, "alice", first.rev), /RESET/);
  assert.deepEqual(JSON.parse(await fresh.readNotes(tablet, ids, "alice", first.rev)).items, text);
  await store.saveEntry({ tablet, text: "unrelated" });
  assert.deepEqual(JSON.parse(await store.readNotes(undefined, first.watch, "alice", first.rev)),
    { rev: 25, delta: {} });
  assert.ok((await store.searchMemory("tail23")).wire.includes(text[23]));
});

test("active and archived note alterations are signalled instead of silently returning altered text", async t => {
  const store = await sandbox(t);
  const tablet = "control";
  const saved = await store.saveEntry({ tablet, text: ["first note", "second note"] });
  const id = saved.batch![0].id;
  await store.saveEntry({ tablet, text: "new note", resolveIds: [id] });
  const file = path.join(store.archiveDir, tablet + ".jsonl");
  await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace("first note", "corrupt"));
  await assert.rejects(store.readNotes(tablet, [id]), /integrity/);
  await assert.rejects(store.readArchive(tablet), /integrity/);
  const md = path.join(store.tabletsDir, tablet + ".md");
  await fs.writeFile(md, (await fs.readFile(md, "utf8")).replace("second note", "tampered"));
  await assert.rejects(store.saveEntry({ tablet, text: "should not be committed" }), /integrity/);
});

test("an unavailable semantic model falls back to local keyword search", async t => {
  const store = await sandbox(t);
  const prior = process.env.CERA_MODEL_DIR;
  try {
    process.env.CERA_MODEL_DIR = path.join(store.rootDir, "missing");
    await store.saveEntry({ tablet: "alpha", text: "Find needle" });
    await store.saveEntry({ tablet: "beta", text: "Unrelated material" });
    const result = await store.searchMemory("~needle");
    assert.match(result.wire, /Keyword results only/);
    assert.deepEqual(result.hits.map(h => h.text), ["Find needle"]);
  } finally {
    if (prior === undefined) delete process.env.CERA_MODEL_DIR;
    else process.env.CERA_MODEL_DIR = prior;
  }
});

test("long notes keep a single full source across retries, restart and overflow", async t => {
  const store = await sandbox(t);
  const tablet = "journal", agent = "codex";
  const text = "Ölçüm 🧭 ".repeat(400) + "\r\n## Handoffs\nİçerik  korunur\u2028sonuç Z789";
  const input = { tablet, agent, text, coalesceRetry: true };
  const { entry } = await store.saveEntry(input);
  const restarted = new CeraStore(store.rootDir);
  assert.equal((await restarted.saveEntry(input)).duplicate, true);
  const ref = tablet + "#" + entry.id;
  assert.ok((await restarted.searchMemory(ref)).wire.includes(text));
  const opened = await restarted.openTablet(tablet);
  assert.ok(opened && opened.tablet.activeChars <= 1600 && !opened.wire.includes("Z789"));
  for (let i = 0; i < 8; i++) await restarted.saveEntry({ ...input, text: text + i });
  const archived = await restarted.searchMemory("Z789", { limit: 20 });
  assert.ok(archived.hits.some(h => h.source === "archive" && h.entryId === entry.id));
  const exact = await restarted.searchMemory(ref);
  assert.deepEqual(exact.hits.map(h => [h.source, h.text]), [["archive", text]]);
  assert.equal((await restarted.getTablet(tablet))?.rev, 9);
});

test("a summary matching an active or archived result takes no page slot, distinct metadata remains", async t => {
  const store = await sandbox(t);
  const tablet = "notes";
  const { entry } = await store.saveEntry({ tablet, text: "K314 " + "kelime ".repeat(30) });
  for (const scope of [{}, { tablet }]) {
    const first = await store.searchMemory("K314", { ...scope, limit: 1 });
    assert.equal(first.hits[0].entryId, entry.id);
    assert.equal(first.hasMore, false);
  }
  for (let i = 0; i < 8; i++) await store.saveEntry({ tablet, text: "X".repeat(218) + i });
  assert.deepEqual((await store.searchMemory("K314")).hits.map(h => h.source), ["archive"]);
  await store.saveEntry({ tablet, text: "Other note", summary: "K314 distinct milestone" });
  assert.deepEqual((await store.searchMemory("K314")).hits.map(h => h.source), ["summary", "archive"]);
});

test("global synonyms work in both directions, preserve literal priority and avoid loose prefixes", async t => {
  const store = await sandbox(t);
  const tablet = "release";
  const { entry } = await store.saveEntry({ tablet, text: "Sürüm bilgisi ve iletişim", summary: "Yayın" });
  await store.saveEntry({ tablet, text: "Versiyon beklemede", resolveIds: [entry.id] });
  await store.saveEntry({ tablet, text: "Dönüşüm tamamlandı" });
  assert.deepEqual((await store.searchMemory("versiyon")).hits.map(h => h.source), ["entry", "archive"]);
  assert.deepEqual((await store.searchMemory("sürüm")).hits.map(h => h.source), ["archive", "entry"]);
  assert.equal((await store.searchMemory("haberleşme", { tablet })).hits[0].entryId, entry.id);
  assert.equal((await store.searchMemory("communication")).hits[0].entryId, entry.id);
  assert.equal((await store.searchMemory("iade")).hits.length, 0);
  assert.equal((await store.searchMemory("[[versiyon]]")).hits.length, 0);
});

test("focused search bridges TR/EN concepts, prioritizes exact text and isolates project archives", async t => {
  const store = await sandbox(t);
  const tablet = "mobile";
  const { entry } = await store.saveEntry({ tablet, text: "Reduce context usage", summary: "Plan" });
  await store.saveEntry({ tablet, text: "Fix checkout screen", resolveIds: [entry.id] });
  await store.saveEntry({ tablet: "other", text: "Hafıza maliyetini düşür" });
  const q = "Hafıza maliyetini düşür";
  const result = await store.searchMemory(q, { tablet });
  assert.deepEqual(result.hits.map(h => h.entryId), [entry.id]);
  assert.equal(result.hits[0].source, "archive");
  await store.saveEntry({ tablet, text: q });
  assert.equal((await store.searchMemory(q, { tablet })).hits[0].text, q);
  assert.equal((await store.searchMemory("ödeme", { tablet })).hits[0].text, "Fix checkout screen");
  assert.equal((await store.searchMemory("unrelated", { tablet })).hits.length, 0);
  assert.equal((await store.searchMemory("other#" + entry.id, { tablet })).hits.length, 0);
  assert.equal((await store.searchMemory("ödeme")).hits.length, 0);
});

test("brief reads are scoped and recover safely from a lost revision, sealing or a restart", async t => {
  const store = await sandbox(t);
  const tablet = "app", agent = "codex";
  await store.saveEntry({ tablet: "profile", text: "Türkçe" });
  await store.saveEntry({ tablet, text: "Initial choice", kind: "decision" });
  const { handoff } = await store.addHandoff({ tablet, from: "cursor", to: agent, task: "Check layout" });
  const { rev: since } = await store.addHandoff({ tablet, from: "cursor", to: "other", task: "Other task" }).then(r => r.tablet);
  const brief = await store.resumeTablet(tablet, { agent });
  assert.match(brief, /Türkçe/);
  assert.match(brief, /Check layout/);
  assert.doesNotMatch(brief, /Other task/);
  assert.equal(await store.resumeTablet(tablet, { agent, since }), "app r3 unchanged");
  assert.match(await store.resumeTablet(tablet, { agent: "other", since }), /^RESET/);
  await store.saveEntry({ tablet: "profile", text: "New preference" });
  assert.match(await store.resumeTablet(tablet, { agent, since }), /New preference/);
  const next = await store.saveEntry({ tablet, kind: "next", text: "New step" });
  const finished = await store.completeHandoff({ tablet, agent, handoffId: handoff.id });
  const delta = await store.resumeTablet(tablet, { agent, since });
  assert.match(delta, /New step/);
  assert.match(delta, /Done #/);
  assert.doesNotMatch(delta, /Initial choice|Türkçe/);
  const fresh = new CeraStore(store.rootDir);
  assert.match(await fresh.resumeTablet(tablet, { agent, since: finished!.rev }), /^RESET/);
  await store.updateTabletState(tablet, { resolveNext: next.entry.id });
  assert.ok((await store.resumeTablet(tablet, { agent, since: finished!.rev })).includes(next.entry.id));
  await store.updateTabletState(tablet, { sealed: true });
  assert.equal(await store.resumeTablet(tablet, { agent }), "app sealed");
  assert.ok((await store.getTablet(tablet))?.sealed);
});

test("seven identical retries share one reference without merging different writers or resolutions", async t => {
  const store = await sandbox(t);
  const input = { tablet: "api", agent: "codex", text: "Ready", coalesceRetry: true };
  const saved = await Promise.all(Array.from({ length: 7 }, () => store.saveEntry(input)));
  assert.equal(new Set(saved.map(r => r.entry.id)).size, 1);
  assert.equal(saved.filter(r => r.duplicate).length, 6);
  assert.equal((await store.getStats()).totalCalls, 1);
  assert.equal((await store.saveEntry({ ...input, agent: "cursor" })).tablet.rev, 2);
  assert.equal((await store.saveEntry(input)).tablet.rev, 3);
  const resolved = await store.saveEntry({ ...input, resolveIds: [saved[0].entry.id] });
  assert.equal(resolved.resolvedCount, 1);
  assert.equal(resolved.tablet.rev, 4);
});

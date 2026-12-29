import test from "node:test";
import assert from "node:assert/strict";
import { computeHeat } from "../core/heat.js";
import { MAX_MAP_CHARS, parseTabletMarkdown, renderMapWire, renderTabletWire } from "../core/format.js";

test("mounted tablets stay hot and sealing hides even addressed tasks on the default map", () => {
  const tablet = parseTabletMarkdown("", "release");
  tablet.slot = 1;
  tablet.lastTouchedAt = "2020-01-01";
  assert.equal(computeHeat(tablet, Date.parse("2021-01-01")).band, "hot");
  tablet.handoffs.push({ id: "1", from: "cursor", to: "codex", createdAt: tablet.updatedAt,
    task: "Review launch", status: "open" });
  tablet.sealed = true;
  const view = { ...tablet, ...computeHeat(tablet), activeChars: 0, activeTokens: 0, archivedCount: 0 };
  assert.doesNotMatch(renderMapWire([view], { forAgent: "codex" }), /Review launch|release/);
  assert.match(renderMapWire([view], { includeCold: true }), /Review launch/);
});

test("bounded pages keep latest preferences and expose every project and addressed task once", () => {
  const tablets = Array.from({ length: 31 }, (_, i) => {
    const t = parseTabletMarkdown("", i ? `project-${i}` : "profile");
    t.summary = "s".repeat(120);
    if (!i) {
      for (const id of ["old", "one", "two", "latest"]) {
        t.entries.push({ id, text: id.padEnd(120, "."), agent: "user", kind: "fact", at: t.updatedAt });
      }
    } else {
      t.handoffs.push({ id: `id${i}`, status: "open", createdAt: t.updatedAt, from: "claude-code",
        to: i === 30 ? "cursor" : i === 1 ? "any" : "codex", task: "t".repeat(220) });
    }
    return { ...t, ...computeHeat(t), activeChars: 0, activeTokens: 0, archivedCount: 0 };
  });
  let output = "";
  for (let page = 1; page <= 61; page++) {
    const wire = renderMapWire(tablets, { forAgent: "codex", page });
    assert.ok(wire.length <= MAX_MAP_CHARS);
    if (page === 1) assert.match(wire, /^PROFILE:\n- latest/);
    output += wire + "\n";
    if (!wire.includes("MORE:")) break;
    assert.ok(wire.endsWith(`page=${page + 1}`));
  }
  assert.equal(new Set(output.match(/project-\d+ \[/g)).size, 30);
  assert.equal(output.match(/#id\d+\]/g)?.length, 29);
  assert.equal(new Set(output.match(/#id\d+\]/g)).size, 29);
  assert.doesNotMatch(output, /#id30\]/);
  const combined = { ...tablets[1], handoffs: tablets.flatMap(t => t.handoffs) };
  assert.match(renderTabletWire(combined), /29 more/);
  assert.match(renderTabletWire({ ...combined, handoffs: combined.handoffs.slice(1) }, { forAgent: "cursor" }), /\[id30\]/);
  assert.match(renderTabletWire(combined, { allTasks: true }), /\[id30\]/);
  assert.throws(() => renderMapWire(tablets, { page: 0 }), /positive/);
});

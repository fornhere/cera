import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { withFileLock } from "../core/lock.js";

test("age alone cannot evict a live lock and a replaced lock belongs to its new owner", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cera-lock-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const lock = path.join(dir, "tablet.lock");
  const old = new Date(0);
  await fs.writeFile(lock, "");
  await fs.utimes(lock, old, old);
  const order: string[] = [];
  let waiter: Promise<void> | undefined;
  await withFileLock(lock, async () => {
    await fs.utimes(lock, old, old);
    waiter = withFileLock(lock, async () => { order.push("second"); });
    await delay(125);
    order.push("first");
  });
  await waiter;
  assert.deepEqual(order, ["first", "second"]);
  await withFileLock(lock, () => fs.writeFile(lock, "replacement"));
  assert.equal(await fs.readFile(lock, "utf8"), "replacement");
});

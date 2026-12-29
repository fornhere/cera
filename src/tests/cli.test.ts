import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

test("a missing or mistyped agent filter cannot broaden init or unlink", async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "cera-cli-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: home, CERA_HOME: home };
  const cli = fileURLToPath(new URL("../cli.js", import.meta.url));
  const run = (...args: string[]) => promisify(execFile)(process.execPath, [cli, ...args], { env });
  const config = path.join(home, ".cursor", "mcp.json");
  await fs.mkdir(path.dirname(config));
  await fs.writeFile(config, "{}");
  await assert.rejects(run("init", "--agents"), /Expected --agents/);
  assert.equal(await fs.readFile(config, "utf8"), "{}");
  await run("init", "--agents=cursor", "--no-rules");
  const linked = await fs.readFile(config, "utf8");
  assert.match(linked, /"cera"/);
  for (const arg of ["--agents", "--agent=cursor", "--agents=cursor,missing"]) {
    await assert.rejects(run("unlink", arg));
  }
  await run("unlink", "--help");
  assert.equal(await fs.readFile(config, "utf8"), linked);
  await run("unlink", "--agents", "cursor");
  assert.doesNotMatch(await fs.readFile(config, "utf8"), /"cera"/);
});

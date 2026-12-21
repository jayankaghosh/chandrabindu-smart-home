import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const shareDir = path.join(root, "app/api/share");

test("every share route is home only", () => {
  const routes = fs.readdirSync(shareDir).map((d) => path.join(shareDir, d, "route.ts")).filter((f) => fs.existsSync(f));
  assert.ok(routes.length >= 5);
  for (const f of routes) {
    const src = fs.readFileSync(f, "utf8");
    const exported = src.match(/export (async )?function \w+/g) ?? [];
    const guarded = src.match(/export async function (GET|POST|PUT|DELETE)\(req: Request\) \{\n\s*const denied = homeOnly\(req\);\n\s*if \(denied\) return denied;/g) ?? [];
    assert.ok(exported.length > 0, f);
    assert.equal(guarded.length, exported.length, f);
  }
  const libs = fs.readdirSync(path.join(root, "lib")).filter((n) => /^share.*\.ts$/.test(n)).map((n) => path.join(root, "lib", n));
  for (const f of [...routes, ...libs]) assert.ok(!/drive/i.test(fs.readFileSync(f, "utf8")), f);
});

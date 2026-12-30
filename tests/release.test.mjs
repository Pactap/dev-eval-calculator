import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { APP_VERSION, CHANGELOG } from "../src/version.js";

test("current release agrees across the app, package, lockfile and release notes", () => {
  const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const lock = JSON.parse(read("package-lock.json"));
  const [current, prior] = CHANGELOG;
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
  assert.ok(APP_VERSION.localeCompare(prior.version, "en", { numeric: true }) > 0);
  for (const version of [current.version, JSON.parse(read("package.json")).version,
    lock.version, lock.packages[""].version, read("README.md").match(/^Version (\S+)/m)?.[1]]) {
    assert.equal(version, APP_VERSION);
  }
  assert.equal(read("CHANGELOG.md").match(/^## .+$/m)?.[0], `## ${APP_VERSION} - ${current.date}`);
});

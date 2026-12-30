import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { APP_VERSION, CHANGELOG } from "../src/version.js";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const repository = "origin";
const deployed = git("ls-remote", "--exit-code", repository, "refs/heads/gh-pages").split(/\s/)[0];
assert.match(deployed, /^[a-f0-9]{40}$/);
// The last release before version.json was added is the only permitted fallback.
let previous = "4.10.0";
if (deployed !== "e9d773fa54c9aa55985ed9f60940a9468fc0f9a4") {
  git("fetch", "--no-tags", "--no-write-fetch-head", repository, deployed);
  previous = JSON.parse(git("show", deployed + ":version.json")).version;
}
assert.equal(JSON.parse(readFileSync("dist/version.json")).version, APP_VERSION);
assert.match(previous, /^\d+\.\d+\.\d+$/);
assert.ok(APP_VERSION.localeCompare(previous, "en", { numeric: true }) > 0,
  `Version ${APP_VERSION} must be newer than the published ${previous}`);
assert.ok(CHANGELOG.slice(1).some(entry => entry.version === previous), "Preserve the previous release notes");
console.log(`Release version checked against Pages: ${previous} -> ${APP_VERSION}`);

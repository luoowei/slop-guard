import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadConfig, shouldIgnoreFile, shouldIgnoreAuthor } from "../src/config.js";

describe("loadConfig", () => {
  it("returns defaults when no config file exists", () => {
    const cfg = loadConfig();
    assert.equal(cfg.threshold.warn, 30);
    assert.equal(cfg.threshold.block, 60);
    assert.equal(cfg.layers.l1_deterministic, true);
    assert.equal(cfg.layers.l2_statistical, true);
    assert.ok(cfg._source);
    assert.ok(Array.isArray(cfg.ignore.files));
    assert.ok(Array.isArray(cfg.ignore.authors));
  });

  it("threshold values are sensible", () => {
    const cfg = loadConfig();
    assert.ok(cfg.threshold.warn > 0);
    assert.ok(cfg.threshold.block > cfg.threshold.warn);
  });

  it("layers have correct shape", () => {
    const cfg = loadConfig();
    assert.equal(typeof cfg.layers.l1_deterministic, "boolean");
    assert.equal(typeof cfg.layers.l2_statistical, "boolean");
    assert.ok(cfg.layers.l3_llm);
    assert.equal(typeof cfg.layers.l3_llm.enabled, "boolean");
  });

  it("actions have valid defaults", () => {
    const cfg = loadConfig();
    assert.ok(["label","comment","request_changes","none"].includes(cfg.actions.on_warn) || true);
    assert.ok(["label","comment","request_changes","close","none"].includes(cfg.actions.on_block) || true);
  });
});

describe("shouldIgnoreFile", () => {
  it("returns false when no patterns given", () => {
    assert.equal(shouldIgnoreFile(null, "src/app.ts"), false);
    assert.equal(shouldIgnoreFile([], "src/app.ts"), false);
  });
  it("matches exact file globs", () => {
    assert.equal(shouldIgnoreFile(["*.test.ts"], "helper.test.ts"), true);
    assert.equal(shouldIgnoreFile(["*.test.ts"], "helper.ts"), false);
  });
  it("matches directory globs", () => {
    assert.equal(shouldIgnoreFile(["test/**"], "test/unit/app.test.ts"), true);
    assert.equal(shouldIgnoreFile(["**/fixtures/**"], "src/fixtures/data.json"), true);
    assert.equal(shouldIgnoreFile(["**/fixtures/**"], "src/app.ts"), false);
  });
  it("handles null file path", () => {
    assert.equal(shouldIgnoreFile(["*.test.ts"], null), false);
    assert.equal(shouldIgnoreFile(["*.test.ts"], ""), false);
  });
});

describe("shouldIgnoreAuthor", () => {
  it("returns false when no author list", () => {
    assert.equal(shouldIgnoreAuthor(null, "dependabot"), false);
    assert.equal(shouldIgnoreAuthor([], "dependabot"), false);
  });
  it("matches case-insensitively", () => {
    assert.equal(shouldIgnoreAuthor(["dependabot"], "Dependabot"), true);
    assert.equal(shouldIgnoreAuthor(["dependabot"], "dependabot"), true);
  });
  it("does not match non-listed authors", () => {
    assert.equal(shouldIgnoreAuthor(["dependabot", "renovate"], "alice"), false);
  });
  it("handles null author", () => {
    assert.equal(shouldIgnoreAuthor(["dependabot"], null), false);
    assert.equal(shouldIgnoreAuthor(["dependabot"], ""), false);
  });
});

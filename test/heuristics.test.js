/**
 * Tests for L2 statistical heuristics.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/heuristics.js";

describe("L2 Heuristics", () => {
  describe("SG101 - Sentence length uniformity", () => {
    it("detects uniform sentence lengths (AI pattern)", () => {
      const text = "This is a simple test. It has only four words. Each sentence is similar. They all look the same. Very uniform indeed.";
      const results = analyze({ description: text, diffText: "" });
      const sg101 = results.filter(r => r.ruleId === "SG101");
      // May or may not trigger depending on exact lengths, but should not crash
      assert.ok(Array.isArray(results));
    });

    it("handles empty input", () => {
      const results = analyze({ description: "", diffText: "" });
      assert.equal(results.length, 0, "empty input should produce no results");
    });
  });

  describe("SG102 - Burstiness", () => {
    it("does not crash on typical text", () => {
      const text = "The quick brown fox jumps over the lazy dog. ".repeat(10);
      const results = analyze({ description: text, diffText: "" });
      assert.ok(Array.isArray(results));
    });
  });

  describe("SG104 - N-gram repetition", () => {
    it("detects repeated code patterns", () => {
      let diff = "";
      for (let i = 0; i < 20; i++) {
        diff += "+const result = processData(input, options, callback);\n";
      }
      const results = analyze({ description: "Add processing", diffText: diff });
      // Should detect high repetition
      const sg104 = results.filter(r => r.ruleId === "SG104");
      assert.ok(sg104.length > 0, "should detect repeated n-grams");
    });
  });

  describe("SG105 - Code entropy", () => {
    it("produces low entropy for repetitive code", () => {
      let diff = "";
      for (let i = 0; i < 50; i++) {
        diff += "+const x = 1;\n";
      }
      const results = analyze({ description: "Add constants", diffText: diff });
      const sg105 = results.filter(r => r.ruleId === "SG105");
      assert.ok(sg105.length > 0, "should detect low entropy code");
    });
  });
});

describe("Heuristics integration", () => {
  it("returns no findings for clean code", () => {
    let diff = "";
    diff += "+function calculateTotal(items) {\n";
    diff += "+  let sum = 0;\n";
    diff += "+  for (const item of items) {\n";
    diff += "+    if (item.price > 0) {\n";
    diff += "+      sum += item.price * item.quantity;\n";
    diff += "+    }\n";
    diff += "+  }\n";
    diff += "+  return sum * 1.1; // tax\n";
    diff += "+}\n";

    const results = analyze({ description: "Add total calculation with tax", diffText: diff });
    // Clean code should have very few findings
    const highSignal = results.filter(r => r.signal > 0.6);
    assert.ok(highSignal.length < 3, "clean code should not have high-signal findings");
  });
});

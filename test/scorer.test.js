/**
 * Tests for scorer module.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeScore, THRESHOLDS } from "../src/scorer.js";

describe("Scorer", () => {
  it("returns score 0 for no findings", () => {
    const result = computeScore({ l1Findings: [], l2Findings: [] });
    assert.equal(result.score, 0);
    assert.equal(result.label, "human-likely");
  });

  it("classifies high-scoring PR as slop", () => {
    const l1Findings = [
      { ruleId: "SG001", weight: 25, severity: "high", file: "test", evidence: "test" },
      { ruleId: "SG007", weight: 25, severity: "high", file: "test", evidence: "test" },
      { ruleId: "SG010", weight: 25, severity: "high", file: "test", evidence: "test" },
    ];
    const result = computeScore({ l1Findings, l2Findings: [] });
    assert.equal(result.label, "slop");
    assert.ok(result.score >= 61, "should be in slop range");
  });

  it("classifies borderline PR as suspicious", () => {
    const l1Findings = [
      { ruleId: "SG002", weight: 15, severity: "medium", file: "test", evidence: "test" },
      { ruleId: "SG003", weight: 10, severity: "high", file: "test", evidence: "test" },
      { ruleId: "SG005", weight: 10, severity: "low", file: "test", evidence: "test" },
    ];
    const result = computeScore({ l1Findings, l2Findings: [] });
    assert.equal(result.label, "suspicious");
    assert.ok(result.score >= 31 && result.score <= 60);
  });

  it("caps total score at 100", () => {
    const l1Findings = [];
    for (let i = 0; i < 10; i++) {
      l1Findings.push({ ruleId: "SG001", weight: 25, severity: "high", file: "f" + i, evidence: "test" });
    }
    const result = computeScore({ l1Findings, l2Findings: [] });
    assert.ok(result.score <= 100, "score should not exceed 100");
  });

  it("handles L2 findings with signal", () => {
    const l2Findings = [
      { ruleId: "SG101", signal: 0.8, weight: 15, severity: "medium", file: "global", evidence: "test", message: "test" },
      { ruleId: "SG104", signal: 0.6, weight: 15, severity: "medium", file: "global", evidence: "test", message: "test" },
    ];
    const result = computeScore({ l1Findings: [], l2Findings });
    assert.ok(result.breakdown.l2.score > 0, "L2 should contribute to score");
  });

  it("provides breakdown with both layers", () => {
    const l1Findings = [
      { ruleId: "SG001", weight: 25, severity: "high", file: "test", evidence: "test" },
    ];
    const l2Findings = [
      { ruleId: "SG101", signal: 0.5, weight: 15, severity: "medium", file: "global", evidence: "test", message: "test" },
    ];
    const result = computeScore({ l1Findings, l2Findings });
    assert.equal(result.breakdown.l1.findings, 1);
    assert.ok(result.breakdown.l2.score >= 0);
  });
});

describe("THRESHOLDS", () => {
  it("has warn at 30 and block at 60", () => {
    assert.equal(THRESHOLDS.warn, 30);
    assert.equal(THRESHOLDS.block, 60);
  });
});

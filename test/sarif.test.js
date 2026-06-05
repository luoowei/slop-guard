import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { toSarif } from "../src/sarif.js";

describe("toSarif", () => {
  it("produces valid SARIF structure with findings", () => {
    const findings = [
      { ruleId: "SG001", severity: "high", file: "src/handler.ts", line: 42, evidence: "robust, seamless, scalable", message: "Buzzword cluster", weight: 25 },
      { ruleId: "SG003", severity: "medium", file: "src/utils.ts", line: 8, evidence: "pass", message: "Placeholder pass", weight: 10 },
    ];
    const result = toSarif({ findings, score: 78, label: "slop", title: "Add robust error handling" });

    assert.equal(result.version, "2.1.0");
    assert.ok(result.$schema);
    assert.equal(result.runs.length, 1);
    assert.equal(result.runs[0].results.length, 2);
    assert.equal(result.runs[0].results[0].ruleId, "SG001");
    assert.equal(result.runs[0].results[0].level, "error");
    assert.equal(result.runs[0].results[1].level, "warning");
  });

  it("maps all severity levels correctly", () => {
    const findings = [
      { ruleId: "SG001", severity: "critical", file: "x", line: 1, evidence: "", message: "", weight: 0 },
      { ruleId: "SG002", severity: "high", file: "x", line: 1, evidence: "", message: "", weight: 0 },
      { ruleId: "SG003", severity: "medium", file: "x", line: 1, evidence: "", message: "", weight: 0 },
      { ruleId: "SG004", severity: "low", file: "x", line: 1, evidence: "", message: "", weight: 0 },
    ];
    const result = toSarif({ findings, score: 50, label: "suspicious" });
    assert.equal(result.runs[0].results[0].level, "error"); // critical -> error
    assert.equal(result.runs[0].results[1].level, "error"); // high -> error
    assert.equal(result.runs[0].results[2].level, "warning"); // medium -> warning
    assert.equal(result.runs[0].results[3].level, "note"); // low -> note
  });

  it("includes tool properties with score and label", () => {
    const result = toSarif({ findings: [], score: 25, label: "human-likely" });
    const driver = result.runs[0].tool.driver;
    assert.equal(driver.properties["slop-guard/score"], 25);
    assert.equal(driver.properties["slop-guard/label"], "human-likely");
  });

  it("includes run-level properties", () => {
    const result = toSarif({ findings: [], score: 60, label: "suspicious", title: "Test PR" });
    const props = result.runs[0].properties;
    assert.equal(props["slop-guard/title"], "Test PR");
    assert.equal(props["slop-guard/score"], 60);
    assert.equal(props["slop-guard/label"], "suspicious");
  });

  it("includes versionControlProvenance when prUrl is provided", () => {
    const result = toSarif({ findings: [], score: 0, label: "human-likely", prUrl: "https://github.com/o/r/pull/1" });
    assert.ok(result.runs[0].versionControlProvenance);
  });

  it("omits versionControlProvenance when prUrl is null", () => {
    const result = toSarif({ findings: [], score: 0, label: "human-likely", prUrl: null });
    assert.equal(result.runs[0].versionControlProvenance, undefined);
  });

  it("deduplicates rules from findings", () => {
    const findings = [
      { ruleId: "SG001", severity: "high", file: "a", line: 1, evidence: "", message: "", weight: 25 },
      { ruleId: "SG001", severity: "high", file: "b", line: 2, evidence: "", message: "", weight: 25 },
      { ruleId: "SG001", severity: "high", file: "c", line: 3, evidence: "", message: "", weight: 25 },
    ];
    const result = toSarif({ findings, score: 75, label: "slop" });
    assert.equal(result.runs[0].tool.driver.rules.length, 1);
  });

  it("includes rule metadata for all known rules", () => {
    const allRules = ["SG001","SG002","SG003","SG004","SG005","SG006","SG007","SG008","SG009","SG010","SG101","SG102","SG103","SG104","SG105"];
    const findings = allRules.map(r => ({ ruleId: r, severity: "low", file: "x", line: 0, evidence: "", message: r, weight: 0 }));
    const result = toSarif({ findings, score: 0, label: "human-likely" });
    assert.equal(result.runs[0].tool.driver.rules.length, allRules.length);
    for (const rule of result.runs[0].tool.driver.rules) {
      assert.ok(rule.shortDescription.text.length > 0, `Rule ${rule.id} should have short description`);
      assert.ok(rule.helpUri.includes(rule.id.toLowerCase()), `Rule ${rule.id} should have help URI`);
    }
  });
});

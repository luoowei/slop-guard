/**
 * Tests for L1 deterministic detection engine.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detect } from "../src/detector.js";

// ---------------------------------------------------------------------------
// SG001: Buzzword clusters
// ---------------------------------------------------------------------------

describe("SG001 - Buzzword clusters", () => {
  it("flags PRs with 5+ buzzwords", () => {
    const findings = detect({
      description: "This PR implements a robust, seamless, scalable, and cutting-edge solution for our best-in-class platform.",
      diffText: ""
    });
    const sg001 = findings.filter(f => f.ruleId === "SG001");
    assert.ok(sg001.length > 0, "should flag 5+ buzzwords");
    assert.equal(sg001[0].severity, "high");
  });

  it("does not flag PRs with fewer than 5 buzzwords", () => {
    const findings = detect({
      description: "This PR fixes a bug in the login form.",
      diffText: "function login() { return true; }"
    });
    const sg001 = findings.filter(f => f.ruleId === "SG001");
    assert.equal(sg001.length, 0, "should not flag normal PRs");
  });

  it("detects buzzwords across description AND diff", () => {
    const findings = detect({
      description: "A robust, seamless update.",
      diffText: "+ // scalable, cutting-edge, best-in-class implementation"
    });
    const sg001 = findings.filter(f => f.ruleId === "SG001");
    assert.ok(sg001.length > 0, "should combine description and diff");
  });
});

// ---------------------------------------------------------------------------
// SG002: Passive voice ratio
// ---------------------------------------------------------------------------

describe("SG002 - Passive voice ratio", () => {
  it("flags high passive voice in description", () => {
    const findings = detect({
      description: "This PR was created to fix a bug. The error was found in production. It has been resolved. The fix will be deployed soon.",
      diffText: ""
    });
    const sg002 = findings.filter(f => f.ruleId === "SG002");
    assert.ok(sg002.length > 0, "should flag high passive voice");
    assert.equal(sg002[0].severity, "medium");
  });

  it("does not flag active voice descriptions", () => {
    const findings = detect({
      description: "I fixed the bug by adding a null check. The function now returns early.",
      diffText: ""
    });
    const sg002 = findings.filter(f => f.ruleId === "SG002");
    assert.equal(sg002.length, 0, "should not flag active voice");
  });

  it("handles empty description", () => {
    const findings = detect({ description: "", diffText: "" });
    const sg002 = findings.filter(f => f.ruleId === "SG002");
    assert.equal(sg002.length, 0, "empty description should not crash");
  });
});

// ---------------------------------------------------------------------------
// SG003: Placeholder implementations
// ---------------------------------------------------------------------------

describe("SG003 - Placeholder implementations", () => {
  it("detects pass statement in added code", () => {
    const findings = detect({
      description: "Add error handler",
      diffText: `+def handle_error(e):
+    pass`
    });
    const sg003 = findings.filter(f => f.ruleId === "SG003");
    assert.ok(sg003.length > 0, "should flag pass as placeholder");
    assert.ok(sg003[0].evidence.includes("pass"));
  });

  it("detects raise NotImplementedError", () => {
    const findings = detect({
      description: "Add skeleton",
      diffText: `+def process_data(input):
+    raise NotImplementedError`
    });
    const sg003 = findings.filter(f => f.ruleId === "SG003");
    assert.ok(sg003.length > 0, "should flag NotImplementedError");
  });

  it("detects TODO comments as function body", () => {
    const findings = detect({
      description: "WIP",
      diffText: `+def fetch_user(id):
+    // TODO: implement this`
    });
    const sg003 = findings.filter(f => f.ruleId === "SG003");
    assert.ok(sg003.length > 0, "should flag TODO");
  });

  it("does not flag actual implementation code", () => {
    const findings = detect({
      description: "Add user fetch",
      diffText: `+function fetchUser(id) {
+  return db.users.findById(id);
+}`
    });
    const sg003 = findings.filter(f => f.ruleId === "SG003");
    assert.equal(sg003.length, 0, "should not flag real code");
  });
});

// ---------------------------------------------------------------------------
// SG004: Empty function/class bodies
// ---------------------------------------------------------------------------

describe("SG004 - Empty function/class bodies", () => {
  it("detects empty arrow functions", () => {
    const findings = detect({
      description: "Add callback",
      diffText: "+const handleClick = () => {};"
    });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.ok(sg004.length > 0, "should flag empty arrow function");
  });

  it("detects empty function with multi-line body", () => {
    const findings = detect({
      description: "Add handler",
      diffText: "+function handler() {\n+}\n"
    });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.ok(sg004.length > 0, "should flag empty multi-line function body");
    assert.ok(sg004[0].message.includes("Empty"), "message should indicate empty body");
  });

  it("detects function with only pass/placeholder body", () => {
    const findings = detect({
      description: "Add stub",
      diffText: "+function stub() {\n+  pass\n+}\n"
    });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.ok(sg004.length > 0, "should flag stub function with only pass");
  });

  it("does NOT flag function with meaningful body", () => {
    const findings = detect({
      description: "Add real function",
      diffText: "+function real() {\n+  const x = 1;\n+  return x + 2;\n+}\n"
    });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.equal(sg004.length, 0, "should not flag functions with real logic");
  });

  it("correctly tracks brace depth across diff hunks", () => {
    // Simulate a function body split across two diff hunks (separated by @@ marker)
    const diff = [
      "+function crossHunk() {",
      "+  const a = 1;",
      "@@ -50,6 +60,8 @@ other context",
      "+  return a + 2;",
      "+}",
    ].join("\n");
    const findings = detect({ description: "Cross-hunk function", diffText: diff });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.equal(sg004.length, 0,
      "cross-hunk function with real body should NOT be flagged as empty");
  });

  it("flags empty function even when split across diff hunks", () => {
    const diff = [
      "+function emptyCrossHunk() {",
      "@@ -50,3 +60,3 @@ other context",
      "+}",
    ].join("\n");
    const findings = detect({ description: "Empty cross-hunk function", diffText: diff });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.ok(sg004.length > 0,
      "empty function split across hunks should still be flagged");
  });

  it("does not flag filled arrow functions", () => {
    const findings = detect({
      description: "Add callback",
      diffText: "+const handleClick = () => { doSomething(); };"
    });
    const sg004 = findings.filter(f => f.ruleId === "SG004");
    assert.equal(sg004.length, 0, "should not flag filled functions");
  });
});

// ---------------------------------------------------------------------------
// SG005: Comment-to-code ratio
// ---------------------------------------------------------------------------

describe("SG005 - Comment-to-code ratio", () => {
  it("flags over-commented trivial code", () => {
    let diff = "";
    // 10 comment lines
    for (let i = 0; i < 10; i++) diff += "+// This is a comment explaining the next line\n";
    // 3 code lines
    diff += "+const x = 1;\n+const y = 2;\n+return x + y;\n";

    const findings = detect({ description: "Add utility", diffText: diff });
    const sg005 = findings.filter(f => f.ruleId === "SG005");
    assert.ok(sg005.length > 0, "should flag high comment-to-code ratio");
  });

  it("does not flag normal code", () => {
    let diff = "";
    diff += "+// One comment\n";
    for (let i = 0; i < 20; i++) diff += `+const v${i} = ${i};\n`;

    const findings = detect({ description: "Add values", diffText: diff });
    const sg005 = findings.filter(f => f.ruleId === "SG005");
    assert.equal(sg005.length, 0, "should not flag normal ratio");
  });
});

// ---------------------------------------------------------------------------
// SG006: AI hallucination markers
// ---------------------------------------------------------------------------

describe("SG006 - AI hallucination markers", () => {
  const aiPhrases = [
    "As an AI, I suggest this implementation.",
    "I don't have access to your codebase, but here is an example.",
    "Based on my training data, this pattern is common.",
    "Here is an example implementation of the requested feature.",
    "Certainly! Here is the code you requested.",
  ];

  for (const phrase of aiPhrases) {
    it(`flags "${phrase.substring(0, 40)}..."`, () => {
      const findings = detect({
        description: phrase,
        diffText: ""
      });
      const sg006 = findings.filter(f => f.ruleId === "SG006");
      assert.ok(sg006.length > 0, `should flag AI marker: ${phrase.substring(0, 30)}`);
    });
  }

  it("does not flag normal descriptions", () => {
    const findings = detect({
      description: "Fix null pointer in user service when email is missing.",
      diffText: ""
    });
    const sg006 = findings.filter(f => f.ruleId === "SG006");
    assert.equal(sg006.length, 0, "should not flag normal text");
  });

  it("flags AI markers in diff comments too", () => {
    const findings = detect({
      description: "Normal PR description",
      diffText: "+// As an AI, I don't have access to your database"
    });
    const sg006 = findings.filter(f => f.ruleId === "SG006");
    assert.ok(sg006.length > 0, "should flag in diff");
  });
});

// ---------------------------------------------------------------------------
// SG007: Zero logical churn
// ---------------------------------------------------------------------------

describe("SG007 - Zero logical churn", () => {
  it("flags comment-only changes", () => {
    let diff = "";
    for (let i = 0; i < 10; i++) diff += `+// Updated comment ${i}\n`;
    for (let i = 0; i < 2; i++) diff += `-// Old comment ${i}\n`;

    const findings = detect({ description: "Update comments", diffText: diff });
    const sg007 = findings.filter(f => f.ruleId === "SG007");
    assert.ok(sg007.length > 0, "should flag zero logical churn");
  });

  it("does not flag real code changes", () => {
    let diff = "";
    diff += "+function newFeature() {\n";
    diff += "+  return processData(validate(input));\n";
    diff += "+}\n";
    diff += "-function oldCode() { return null; }\n";

    const findings = detect({ description: "Add new feature", diffText: diff });
    const sg007 = findings.filter(f => f.ruleId === "SG007");
    assert.equal(sg007.length, 0, "should not flag real changes");
  });
});

// ---------------------------------------------------------------------------
// SG008: Single-word commit messages
// ---------------------------------------------------------------------------

describe("SG008 - Single-word commit messages", () => {
  it("flags single-word message for multi-file PR", () => {
    const findings = detect({
      description: "fix",
      diffText: "+line1\n+line2\n",
      changedFiles: 5
    });
    const sg008 = findings.filter(f => f.ruleId === "SG008");
    assert.ok(sg008.length > 0, "should flag single-word with many files");
  });

  it("does not flag normal messages", () => {
    const findings = detect({
      description: "Fix null pointer exception in UserService.login()",
      diffText: "+line1\n",
      changedFiles: 1
    });
    const sg008 = findings.filter(f => f.ruleId === "SG008");
    assert.equal(sg008.length, 0, "should not flag normal messages");
  });
});

// ---------------------------------------------------------------------------
// SG009: Cross-file copy-pasta
// ---------------------------------------------------------------------------

describe("SG009 - Cross-file copy-pasta", () => {
  it("detects repeated comment blocks", () => {
    const repeatedComment = "+// This function handles the validation of user input data";
    let diff = "";
    // Same comment in 4 different file contexts
    for (let i = 0; i < 4; i++) {
      diff += `diff --git a/file${i}.ts b/file${i}.ts\n`;
      diff += `${repeatedComment}\n`;
      diff += `+function handler${i}() {}\n`;
    }

    const findings = detect({ description: "Add handlers", diffText: diff });
    const sg009 = findings.filter(f => f.ruleId === "SG009");
    assert.ok(sg009.length > 0, "should flag repeated comments");
  });
});

// ---------------------------------------------------------------------------
// SG010: Validation function without validation logic
// ---------------------------------------------------------------------------

describe("SG010 - Validation function without logic", () => {
  it("flags validate function with no conditionals", () => {
    const findings = detect({
      description: "Add validator",
      diffText: `+function validateInput(data) {
+  console.log("validating...");
+  return true;
+}`
    });
    const sg010 = findings.filter(f => f.ruleId === "SG010");
    assert.ok(sg010.length > 0, "should flag validate function with no logic");
  });

  it("does not flag validate function with conditionals", () => {
    const findings = detect({
      description: "Add validator",
      diffText: `+function validateInput(data) {
+  if (!data) throw new Error("missing");
+  if (data.length > 100) return false;
+  return true;
+}`
    });
    const sg010 = findings.filter(f => f.ruleId === "SG010");
    assert.equal(sg010.length, 0, "should pass real validators");
  });

  it("flags verify function with no checks", () => {
    const findings = detect({
      description: "Add verification",
      diffText: `+fn verify_state(state: &State) -> bool {
+    true
+}`
    });
    const sg010 = findings.filter(f => f.ruleId === "SG010");
    assert.ok(sg010.length > 0, "should flag verify too");
  });
});

// ---------------------------------------------------------------------------
// Integration: clean PR produces no findings
// ---------------------------------------------------------------------------

describe("Clean PR - no findings", () => {
  it("returns empty array for a well-written human PR", () => {
    const findings = detect({
      description: "Fix race condition in ConnectionPool.acquire() when maxConnections is reached",
      diffText: `+function acquire(timeout) {
+  if (this.active >= this.max) {
+    return this.waitForRelease(timeout);
+  }
+  const conn = this.createConnection();
+  conn.on('error', () => this.active--);
+  this.active++;
+  return conn;
+}`,
      changedFiles: 1
    });
    // This should produce very few findings; definitely not high/critical
    const highOrCritical = findings.filter(f => f.severity === "high" || f.severity === "critical");
    assert.equal(highOrCritical.length, 0, "clean PR should have no high/critical findings");
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { prepareLLMPrompt, parseLLMResponse, shouldTriggerLLM, LLM_PROVIDERS, ZERO_NITPICK_PROMPT } from "../src/llm-reviewer.js";

describe("prepareLLMPrompt", () => {
  it("produces zero-nitpick prompt", () => {
    const prompt = prepareLLMPrompt({ diffText: "function foo() {}", description: "Add foo" });
    assert.ok(prompt.includes("runtime crashes") || prompt.includes("zero-nitpick"));
    assert.ok(prompt.includes("function foo()"));
  });
  it("includes diff content in prompt", () => {
    const prompt = prepareLLMPrompt({ diffText: "+const x = 1;", description: "Add constant" });
    assert.ok(prompt.includes("const x = 1"));
  });
  it("includes description in prompt", () => {
    const prompt = prepareLLMPrompt({ diffText: "x", description: "Fix null pointer" });
    assert.ok(prompt.includes("Fix null pointer") || prompt.includes("null pointer"));
  });
});

describe("parseLLMResponse", () => {
  it("returns empty array for PASS response", () => {
    assert.deepEqual(parseLLMResponse("PASS"), []);
    assert.deepEqual(parseLLMResponse("pass"), []);
    assert.deepEqual(parseLLMResponse("Pass - code looks fine"), []);
    assert.deepEqual(parseLLMResponse(null), []);
    assert.deepEqual(parseLLMResponse(""), []);
  });
  it("returns empty for PASS lines", () => {
    const findings = parseLLMResponse("HIGH: src/a.ts:1: Bug here");
    assert.equal(findings.length, 1);
  });
  it("parses severity, file, line, description fields", () => {
    const findings = parseLLMResponse("HIGH: src/app.ts:42: Null pointer dereference");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].severity, "HIGH");
    assert.equal(findings[0].file, "src/app.ts");
    assert.equal(findings[0].line, "42");
    assert.ok(findings[0].description.includes("Null pointer"));
  });
  it("parses multiple findings", () => {
    const findings = parseLLMResponse("HIGH: src/app.ts:42: Null pointer\nMEDIUM: src/util.ts:8: Missing error handling\nCRITICAL: src/auth.ts:3: Token leak");
    assert.equal(findings.length, 3);
    assert.equal(findings[0].severity, "HIGH");
    assert.equal(findings[2].severity, "CRITICAL");
  });
  it("skips non-matching lines", () => {
    const findings = parseLLMResponse("Some commentary text\nHIGH: src/x.ts:1: Bug here\nMore commentary");
    assert.equal(findings.length, 1);
  });
});

describe("shouldTriggerLLM", () => {
  it("returns false when l3_llm is not enabled", () => {
    assert.equal(shouldTriggerLLM(30, 15, { l3_llm: { enabled: false } }), false);
    assert.equal(shouldTriggerLLM(30, 15, {}), false);
  });
  it("returns false when total score is below trigger threshold", () => {
    assert.equal(shouldTriggerLLM(5, 5, { l3_llm: { enabled: true, triggerThreshold: 20 } }), false);
  });
  it("returns false when total score is above 60 (clearly slop)", () => {
    assert.equal(shouldTriggerLLM(50, 20, { l3_llm: { enabled: true } }), false);
  });
  it("returns true when total score is in 20-60 ambiguous range", () => {
    assert.equal(shouldTriggerLLM(15, 10, { l3_llm: { enabled: true } }), true);
    assert.equal(shouldTriggerLLM(25, 20, { l3_llm: { enabled: true } }), true);
  });
});

describe("LLM_PROVIDERS", () => {
  it("includes anthropic and openai", () => {
    assert.ok(LLM_PROVIDERS.anthropic);
    assert.ok(LLM_PROVIDERS.openai);
  });
  it("has endpoint and model for each provider", () => {
    assert.ok(LLM_PROVIDERS.anthropic.endpoint.includes("anthropic"));
    assert.ok(LLM_PROVIDERS.anthropic.defaultModel);
    assert.ok(LLM_PROVIDERS.openai.endpoint.includes("openai"));
    assert.ok(LLM_PROVIDERS.openai.defaultModel);
  });
});

describe("ZERO_NITPICK_PROMPT", () => {
  it("includes key constraint phrases", () => {
    assert.ok(ZERO_NITPICK_PROMPT.includes("Runtime crashes"), "should mention Runtime crashes");
    assert.ok(ZERO_NITPICK_PROMPT.includes("Security vulnerabilities"), "should mention Security vulnerabilities");
  });
  it("mentions injection and auth bypass", () => {
    assert.ok(ZERO_NITPICK_PROMPT.includes("injection") || ZERO_NITPICK_PROMPT.includes("XSS"), "should mention injection or XSS");
  });
});

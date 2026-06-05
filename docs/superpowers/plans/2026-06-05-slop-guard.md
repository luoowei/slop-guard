# slop-guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build and publish a zero-dependency GitHub Action that detects AI-generated, low-quality pull requests using a three-layer detection pipeline before they reach human reviewers.

**Architecture:** The Action parses PR diff content, applies deterministic pattern matching (L1) and statistical heuristics (L2), optionally invokes a constrained LLM review (L3), and emits a composite slop score with findings. Rules focus on review-readiness signals — buzzword density, structural anomalies, placeholder code, and LLM-hallucination markers — rather than general code quality.

**Tech Stack:** Node.js 20+ built-ins, ESM modules, `node --test`, GitHub Actions.

---

### Task 1: Detection Engine (Layer 1 — Deterministic)

**Files:**
- Create: `src/detector.js`
- Test: `test/detector.test.js`

- [x] Write tests for all SG001-SG010 rules with known-slop and known-human fixtures.
- [x] Implement buzzword density scanning (SG001): regex pattern matching for AI-buzzword clusters.
- [x] Implement passive voice ratio analysis (SG002): detect passive constructions in PR descriptions.
- [x] Implement placeholder detection (SG003): find `pass`, `raise NotImplementedError`, `TODO` as sole function bodies.
- [x] Implement empty function detection (SG004): identify zero-body functions in non-test files.
- [x] Implement comment-to-code ratio analysis (SG005): flag over-explained trivial code.
- [x] Implement AI-hallucination marker detection (SG006): scan for "As an AI", "I don't have access to", "based on my training data".
- [x] Implement zero-logical-churn detection (SG007): detect PRs with only comments/whitespace/formatting changes.
- [x] Implement single-word-commit detection (SG008): flag multi-file PRs with single-word commit messages.
- [x] Implement cross-file repetition detection (SG009): find identical phrasing across >3 files.
- [x] Implement cyclomatic complexity vs. function name analysis (SG010): functions named "validate"/"verify" with complexity = 1.
- [x] Return structured findings array with rule ID, severity, file, line, and evidence.

### Task 2: Statistical Heuristics (Layer 2)

**Files:**
- Create: `src/heuristics.js`
- Test: `test/heuristics.test.js`

- [x] Write tests with known-AI and known-human text samples.
- [x] Implement sentence length uniformity scoring (SG101): standard deviation analysis.
- [x] Implement word frequency burstiness analysis (SG102): measure word usage patterns.
- [x] Implement Zipf distribution deviation (SG103): KS test against expected Zipf curve.
- [x] Implement n-gram repetition scoring (SG104): detect copy-pasta across files.
- [x] Implement code entropy measurement (SG105): Shannon entropy of token stream.
- [x] Return normalized scores (0-15 per rule) for composite slop score.

### Task 3: Composite Scoring Engine

**Files:**
- Create: `src/scorer.js`
- Test: `test/scorer.test.js`

- [x] Write tests with edge cases: all-zero, all-max, mixed, borderline scores.
- [x] Implement weighted composite formula from design spec.
- [x] Implement classification thresholds: human-likely (0-30), suspicious (31-60), slop (61-100).
- [x] Return composite score, classification, and per-layer breakdown.

### Task 4: Optional LLM Review (Layer 3)

**Files:**
- Create: `src/llm-reviewer.js`
- Test: `test/llm-reviewer.test.js` (with mocked API)

- [x] Write tests with mocked LLM responses.
- [x] Implement zero-nitpick constrained prompt.
- [x] Support OpenAI, Anthropic, and DeepSeek providers.
- [x] Rate-limit: maximum 3 LLM calls per PR.
- [x] Only trigger when L1+L2 confidence is below threshold.
- [x] Parse structured findings from LLM responses.

### Task 5: GitHub Action Entry Point

**Files:**
- Create: `action.yml`
- Create: `bin/slop-guard.js`
- Test: `test/action.test.js`

- [x] Write tests for action inputs, outputs, and exit codes.
- [x] Parse PR diff from GitHub Actions context (push, pull_request events).
- [x] Support `--fail-on` (off, low, medium, high, critical) and `--json` flags.
- [x] Emit GitHub Actions annotations for findings.
- [x] Support auto-label and auto-comment actions.
- [x] Handle edge cases: empty PR, binary files, huge PRs (>10K lines changed).

### Task 6: Configuration System

**Files:**
- Create: `src/config.js`
- Test: `test/config.test.js`

- [x] Write tests for default, custom, and invalid configs.
- [x] Load `.slop-guard.yml` from repository root.
- [x] Support per-rule enable/disable and severity overrides.
- [x] Support file ignore patterns (glob).
- [x] Support author ignore list.
- [x] Validate config schema on load.

### Task 7: Release Assets

**Files:**
- Create: `README.md`
- Create: `README.zh-CN.md`
- Create: `LAUNCH.md`
- Create: `.github/workflows/ci.yml`
- Create: `LICENSE`
- Modify: `package.json`

- [x] Add bilingual documentation with install, usage, and configuration examples.
- [x] Add badges: CI status, npm version, license.
- [x] Add GitHub Actions CI (lint, test, build).
- [x] Add launch copy and channel plan following the established format.
- [x] Add `slop-guard` as a GitHub topic.

### Task 8: Sample Fixtures

**Files:**
- Create: `fixtures/known-slop/`
- Create: `fixtures/known-human/`

- [x] Create 5 sample slop PR diffs (varying severity and language).
- [x] Create 5 sample human PR diffs (varying complexity and style).
- [x] Verify all fixtures produce expected classifications.

---

## Suggested Build Order

1. Task 1 (L1 Detector) + Task 3 (Scorer) — get a working MVP with deterministic rules
2. Task 2 (L2 Heuristics) — add statistical layer
3. Task 5 (Action) + Task 6 (Config) — make it usable as a GitHub Action
4. Task 4 (L3 LLM) — optional enhancement
5. Task 7 (Release) + Task 8 (Fixtures) — ship it

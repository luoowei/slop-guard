# slop-guard Design Specification

## Overview

`slop-guard` is a zero-dependency GitHub Action that detects AI-generated, low-quality pull requests ("slop") before they reach human reviewers. It applies a three-layer detection pipeline — deterministic pattern matching, statistical heuristics, and optional constrained LLM review — to produce a composite slop score and actionable report.

## Motivation

2025-2026 has seen an explosion of AI-generated open-source contributions:
- cURL shut down its 6-year bug bounty program ($86K paid out) after 20 AI-generated bug reports in 21 days — zero valid.
- Ghostty adopted zero-tolerance: submitting AI-generated code gets you permanently banned.
- tldraw auto-closes all external pull requests.
- Blender Foundation reports LLM-assisted contributions "wasted reviewers' time and affected their motivation."
- GitHub reported 36M new developers in 2025 alone; nearly 1B commits (+25% YoY).
- **Review economics asymmetry:** 60 seconds to prompt AI for a PR → 1 hour for a maintainer to review it properly.

There is currently no product in this category targeting the PR review pipeline directly.

## Architecture

### Three-Layer Detection Pipeline

```
PR Diff Content
      │
      ▼
┌─────────────────────────────────────────────┐
│ LAYER 1: Deterministic Pattern Matching      │
│ - Buzzword density (30 patterns)             │
│ - Passive voice ratio                        │
│ - Placeholder/stub detection                 │
│ - Empty function bodies                      │
│ - Comment-to-code ratio anomalies            │
│ - PR description quality signals              │
│ COST: zero, LATENCY: sub-millisecond         │
└──────────────────┬──────────────────────────┘
                   │ Slop Score >= threshold?
                   ▼ YES → flag, skip to report
                   │ NO → continue
┌─────────────────────────────────────────────┐
│ LAYER 2: Statistical Heuristics              │
│ - Sentence length uniformity (entropy)       │
│ - Word frequency burstiness                  │
│ - Zipf distribution deviation                │
│ - Cyclomatic complexity vs. function naming  │
│ - Repetition scoring                         │
│ COST: zero, LATENCY: milliseconds            │
└──────────────────┬──────────────────────────┘
                   │ Still ambiguous?
                   ▼ YES → continue
                   │ NO → report
┌─────────────────────────────────────────────┐
│ LAYER 3: Constrained LLM Review (optional)    │
│ - Only runs when L1+L2 cannot decide         │
│ - Zero-nitpick prompt: report only bugs,     │
│   crashes, leaks, races, security flaws       │
│ - Supports: OpenAI, Anthropic, DeepSeek       │
│ COST: per-API-call, LATENCY: 1-5 seconds     │
└──────────────────┬──────────────────────────┘
                   ▼
┌─────────────────────────────────────────────┐
│ REPORT: Slop Score (0-100) + Findings        │
│ - Label: human-likely / suspicious / slop    │
│ - Per-file breakdown                         │
│ - Action: auto-label / comment / request-changes │
└─────────────────────────────────────────────┘
```

### Slop Score Formula

```
slop_score = min(100,
  buzzword_density * 25 +
  passive_voice_ratio * 15 +
  sentence_uniformity * 15 +
  placeholder_count * 10 +
  comment_code_ratio_anomaly * 10 +
  burstiness_penalty * 10 +
  repetition_score * 15
)

Classification:
  0-30:  human-likely — no action
  31-60: suspicious — add warning label
  61-100: slop — request changes or auto-close
```

### Detection Rules (Layer 1 — Deterministic)

| Rule ID | Severity | What It Detects |
|---------|----------|-----------------|
| SG001 | high | Buzzword cluster: "robust" + "seamless" + "leverage" + "scalable" + "cutting-edge" in same PR |
| SG002 | medium | Passive voice ratio > 40% in PR description |
| SG003 | high | Placeholder implementations: `pass`, `raise NotImplementedError`, `TODO`, `FIXME` as the *only* body |
| SG004 | medium | Empty function/class bodies in production code (not tests) |
| SG005 | low | Comment-to-code ratio > 2:1 (over-explained trivial code) |
| SG006 | medium | PR description contains AI-hallucination markers: "As an AI", "I don't have access to", "based on my training data" |
| SG007 | high | Changed files have zero logical churn — only comments/whitespace/formatting |
| SG008 | low | Single-word commit messages on multi-file PRs |
| SG009 | medium | Identical phrasing patterns repeated across >3 files (copy-pasta detection) |
| SG010 | high | Function named with validation/verification semantics but cyclomatic complexity = 1 |

### Detection Rules (Layer 2 — Statistical)

| Rule ID | What It Measures | Threshold |
|---------|-----------------|-----------|
| SG101 | Sentence length std deviation | < 5 = AI pattern |
| SG102 | Word frequency burstiness | B < 0.3 = AI pattern |
| SG103 | Zipf distribution deviation | KS statistic > 0.4 = AI pattern |
| SG104 | Repetition score (n-gram overlap across files) | > 60% = copy-pasta |
| SG105 | Code entropy (Shannon entropy of token stream) | < 2.5 = suspiciously uniform |

### Layer 3: Constrained LLM Review

When L1+L2 classification confidence is below threshold, an optional LLM review is triggered.

**Constrained prompt:**
```
You are a zero-nitpick code reviewer. Your only job is to identify:
1. Runtime crashes (null dereference, out-of-bounds, type errors that will throw)
2. Memory leaks or resource exhaustion
3. Race conditions or concurrency bugs
4. Security vulnerabilities (injection, XSS, auth bypass)
5. Logic errors where the code demonstrably does not do what it claims

If the code is logically sound with no bugs, respond with ONLY "PASS".
Report each real issue as: SEVERITY: FILE:LINE: DESCRIPTION
```

## Distribution

Primary distribution as a GitHub Action:

```yaml
name: Slop Guard

on:
  pull_request:
    types: [opened, synchronize, reopened]

jobs:
  slop-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npx --yes git+https://github.com/luoowei/slop-guard.git --fail-on high
```

Also available as:
- CLI: `npx slop-guard --pr <url>`
- GitHub App (future): automatic labeling + auto-close
- MCP server (future): `slop-guard` tool for AI coding agents to self-check before submission

## Configuration

Repository-level configuration via `.slop-guard.yml`:

```yaml
threshold:
  warn: 30
  block: 60

layers:
  l1_deterministic: true
  l2_statistical: true
  l3_llm:
    enabled: false
    provider: anthropic  # anthropic | openai | deepseek
    api_key_env: SLOP_GUARD_LLM_KEY

rules:
  SG001: { enabled: true, severity: high }
  SG002: { enabled: true, severity: medium }
  # ... per-rule overrides

ignore:
  files: ["*.test.*", "*.spec.*", "test/**", "tests/**", "fixtures/**"]
  authors: ["dependabot", "renovate"]

actions:
  on_warn: label    # label | comment | none
  on_block: request_changes  # request_changes | comment | close
```

## Performance Targets

| Metric | Target |
|--------|--------|
| Layer 1+2 latency (no LLM) | < 500ms per PR |
| Layer 3 latency (with LLM) | < 5s per call (max 3 calls per PR) |
| False positive rate | < 5% on human-written PRs |
| False negative rate | < 20% on AI-generated slop PRs |
| Memory | < 50MB per run |

## What slop-guard is NOT

- NOT a code quality scanner — does not replace ESLint/SonarQube
- NOT a security vulnerability scanner — does not replace SAST/CodeQL
- NOT an AI-origin detector — classifies *quality and review-readiness*, not authorship
- NOT a replacement for human code review — it is a pre-filter that reduces the review queue

## License

MIT

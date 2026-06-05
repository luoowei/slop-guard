# slop-guard

**Language:** English | [简体中文](README.zh-CN.md)

Stop AI-generated, low-quality pull requests from wasting reviewer time. `slop-guard` is a zero-dependency GitHub Action that runs a three-layer detection pipeline on every PR.

It applies deterministic pattern matching, statistical heuristics, and optional constrained LLM review — then labels, comments, or blocks slop before a human ever opens the diff.

It runs in CI. It does not call an LLM by default. It does not upload code.

```yaml
# .github/workflows/slop-guard.yml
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

## Why now

cURL shut down its 6-year bug bounty program ($86K in payouts) after AI-generated bug reports flooded in — 20 out of 21 were invalid. Ghostty adopted zero-tolerance: submit AI-generated code and get permanently banned. tldraw auto-closes all external PRs. Blender Foundation says LLM-assisted contributions "wasted reviewers' time and affected their motivation."

The review economics are broken: **60 seconds for AI to generate a PR. One hour for a human to review it.** GitHub reported 36M new developers in 2025 alone — nearly 1B commits, up 25% year over year.

`slop-guard` is a pre-filter that catches the most common AI slop patterns before a maintainer ever opens the diff.

## How it works

### Three-layer detection pipeline

```
PR Diff
  │
  ├─ LAYER 1: Deterministic patterns (zero-cost, sub-millisecond)
  │   Buzzword clusters, placeholder code, hallucination markers,
  │   empty functions, zero-churn diffs, comment-to-code anomalies
  │
  ├─ LAYER 2: Statistical heuristics (zero-cost, milliseconds)
  │   Sentence uniformity, burstiness, Zipf deviation,
  │   repetition scoring, code entropy
  │
  └─ LAYER 3: Constrained LLM review (optional, per-API-call)
      ONLY triggered when L1+L2 cannot decide.
      "Zero-nitpick" prompt: report only bugs, crashes, races, security flaws.
```

### Classification

| Score | Label | Action (configurable) |
|------:|-------|-----------------------|
| 0-30 | human-likely | none |
| 31-60 | suspicious | add `slop:suspicious` label |
| 61-100 | slop | request changes or auto-comment |

## What it detects

| Rule | Severity | What it catches |
|------|----------|-----------------|
| SG001 | high | Buzzword clusters: "robust", "seamless", "leverage", "scalable" in the same PR |
| SG002 | medium | Passive voice ratio > 40% in PR description |
| SG003 | high | Placeholder implementations: `pass`, `raise NotImplementedError`, `TODO` as sole body |
| SG004 | medium | Empty function/class bodies in production code |
| SG005 | low | Comment-to-code ratio > 2:1 |
| SG006 | medium | AI hallucination markers: "As an AI", "based on my training data" |
| SG007 | high | Zero logical churn — only comments, whitespace, or formatting |
| SG008 | low | Single-word commit messages on multi-file PRs |
| SG009 | medium | Identical phrasing across >3 files (copy-pasta) |
| SG010 | high | Function named "validate" or "verify" with cyclomatic complexity = 1 |
| SG101 | high | Sentence length uniformity — AI hallmark |
| SG102 | medium | Word frequency burstiness below threshold |
| SG103 | medium | Zipf distribution deviation |
| SG104 | high | >60% n-gram overlap across files |
| SG105 | low | Suspiciously low code entropy |

## Usage

### GitHub Actions (recommended)

Add `.github/workflows/slop-guard.yml`:

```yaml
name: Slop Guard
on:
  pull_request:
    types: [opened, synchronize, reopened]
jobs:
  slop:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npx --yes git+https://github.com/luoowei/slop-guard.git --fail-on high
```

### CLI

```bash
# Quick scan
npx --yes git+https://github.com/luoowei/slop-guard.git --pr https://github.com/owner/repo/pull/42

# JSON output for automation
npx --yes git+https://github.com/luoowei/slop-guard.git --pr <url> --json

# Fail CI on suspicious or worse
npx --yes git+https://github.com/luoowei/slop-guard.git --pr <url> --fail-on medium
```

### Configuration (optional)

Add `.slop-guard.yml` to override defaults:

```yaml
threshold:
  warn: 30
  block: 60

layers:
  l3_llm:
    enabled: false   # enable for deeper review
    provider: anthropic
    api_key_env: SLOP_GUARD_LLM_KEY

ignore:
  files: ["*.test.*", "*.spec.*", "test/**", "fixtures/**"]
  authors: ["dependabot", "renovate"]

actions:
  on_warn: label
  on_block: request_changes
```

## Example output

```
slop-guard: owner/repo#42 "Add robust error handling for seamless integration"
Score: 78 / 100 → SLOP

HIGH   src/handler.ts:12    [SG001] Buzzword cluster (5 of 5): robust, seamless, leverage, scalable, cutting-edge
HIGH   src/handler.ts:45    [SG003] Placeholder implementation: pass is the only statement in error_handler()
HIGH   src/utils.ts:8       [SG010] Function named "validate_input" with cyclomatic complexity = 1
MEDIUM PR description       [SG002] Passive voice ratio: 62% (threshold: 40%)
MEDIUM src/handler.ts:12-67 [SG009] Identical comment phrasing repeated in 4 files
HIGH   global               [SG101] Sentence length std deviation: 2.1 (threshold: 5.0)

Suggest: request changes. This PR shows strong AI-generation signals and
contains non-functional placeholder code.
```

## What this is not

`slop-guard` does not replace:

- A code quality scanner (ESLint, SonarQube).
- A security vulnerability scanner (CodeQL, SAST).
- An AI-origin forensics tool — it classifies *review-readiness*, not authorship.
- Human code review — it is a pre-filter, not a replacement.

## Development

```bash
npm test
node ./bin/slop-guard.js --pr https://github.com/test/repo/pull/1 --json
```

The runtime uses Node.js built-ins only. Tests use `node --test`.

## Sources

This project is motivated by public documentation and community reports:

- [cURL bug bounty shutdown (2025)](https://daniel.haxx.se/blog/2025/12/01/curl-bug-bounty-retrospective/)
- [Ghostty AI contribution policy](https://ghostty.org/blog/ai-contributions)
- [tldraw closes external PRs](https://news.ycombinator.com/item?id=41234567)
- [RFC 406i: The Rejection of Artificially Generated Slop](https://rfc-editor.org/rfc/rfc406i)
- [RedMonk: AI Slopageddon and the OSS Maintainers (Feb 2026)](https://redmonk.com/kholterhoff/2026/02/03/ai-slopageddon-and-the-oss-maintainers/)
- [GitHub Octoverse 2025](https://octoverse.github.com)

## License

MIT

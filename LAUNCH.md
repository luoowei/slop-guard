# Launch Plan

Goal: make `slop-guard` legible in 10 seconds to open-source maintainers drowning in AI-generated PRs.

## One-line pitch

Detect AI-generated, low-quality pull requests before they reach your review queue — three-layer detection with zero false-nagging.

## GitHub description

Stop AI slop PRs from wasting reviewer time. Deterministic pattern matching + statistical heuristics + optional constrained LLM review. Zero dependencies. Runs as a GitHub Action.

## Social posts

### Hacker News
Show HN: slop-guard — a GitHub Action that detects AI-generated slop PRs before you review them

After cURL shut down its 6-year bug bounty program ($86K in payouts) because 20 out of 21 AI-generated bug reports were invalid, after Ghostty banned AI-generated code contributions, after tldraw auto-closed all external PRs — the problem is clear: AI can generate a PR in 60 seconds that takes a human an hour to review.

I built slop-guard. It runs a three-layer detection pipeline:
- L1: Deterministic pattern matching (buzzword density, halluciation markers, placeholder code, zero-churn diffs)
- L2: Statistical heuristics (sentence uniformity, burstiness, Zipf deviation, entropy)
- L3: Optional constrained LLM review (zero-nitpick — only reports actual bugs)

### Reddit (r/programming, r/selfhosted, r/github)
Tired of AI slop PRs? I built slop-guard — drop it into your GitHub workflow and it auto-flags low-quality AI-generated contributions before you waste time reviewing them.

### Reddit (r/ClaudeCode, r/OpenAI)
For maintainers dealing with AI-generated PR floods: slop-guard detects slop before it hits your review queue. Three detection layers, zero dependencies, MIT license.

### V2EX
做了一个检测 AI 生成的低质量 PR 的 GitHub Action —— slop-guard。三层检测管线：确定性模式匹配 + 统计启发式 + 可选 LLM 审查。零依赖。开源免费。

### X/Twitter
`slop-guard`: a GitHub Action that catches AI-generated slop PRs before they waste reviewer time. Drop-in, one YAML line, works today. MIT licensed.

### LinkedIn
Engineering teams adopting AI coding tools face a new challenge: the review queue is filling with AI-generated contributions that look plausible but waste reviewer time. slop-guard is an open-source GitHub Action that pre-filters the queue — deterministic rules, statistical scoring, and optional LLM review. Free for all maintainers. Enterprise features available.

## Channels

- Hacker News: Show HN: slop-guard - detect AI-generated slop PRs before they reach your review queue
- Reddit: r/programming, r/selfhosted, r/github, r/ClaudeCode, r/OpenAI
- X/Twitter: short demo with screenshot of findings on a real slop PR
- LinkedIn: security/engineering management framing
- V2EX: "做了一个检测 AI 生成的低质量 PR 的 GitHub Action"
- GitHub topics: github-action, ai, slop, code-review, maintainer-tools, open-source

## 24-hour checklist

- Add screenshot or terminal recording showing slop-guard catching a real slop PR.
- Add badge to README: CI passing, npm version, license.
- Open three starter issues: `good first issue` for rule contributions, LLM provider support, SARIF output.
- Monitor r/selfhosted and r/programming for first users.
- Keep replies focused on the narrow boundary: this is a PR pre-filter, not SAST, not a code quality scanner.

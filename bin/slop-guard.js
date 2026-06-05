#!/usr/bin/env node
/**
 * slop-guard - AI Slop Detection for Pull Requests
 *
 * Usage:
 *   npx slop-guard --pr <url>        # Analyze a GitHub PR
 *   npx slop-guard --diff <file>     # Analyze a diff file
 *   npx slop-guard --fail-on <level> # Set failure threshold (off/low/medium/high/critical)
 *   npx slop-guard --json            # Output results as JSON
 *   npx slop-guard --config <path>   # Custom config file path
 */

import { detect } from "../src/detector.js";
import { analyze } from "../src/heuristics.js";
import { computeScore } from "../src/scorer.js";
import { loadConfig, shouldIgnoreFile, shouldIgnoreAuthor } from "../src/config.js";

// Parse CLI arguments
function parseArgs(args) {
  const result = {
    diffText: "",
    description: "",
    changedFiles: 1,
    failOn: "high",
    jsonOutput: false,
    configPath: null,
    author: null,
    prUrl: null,
    diffFile: null,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--fail-on":
        result.failOn = args[++i] || "high";
        break;
      case "--json":
        result.jsonOutput = true;
        break;
      case "--config":
        result.configPath = args[++i];
        break;
      case "--author":
        result.author = args[++i];
        break;
      case "--pr":
        result.prUrl = args[++i];
        break;
      case "--sarif":
        result.sarifOutput = true;
        break;
      case "--diff":
        result.diffFile = args[++i];
        break;
      case "--help":
      case "-h":
        printHelp();
        process.exit(0);
      case "--version":
      case "-v":
        console.log("slop-guard v0.1.0");
        process.exit(0);
    }
  }

  return result;
}

function printHelp() {
  console.log(`slop-guard - AI Slop Detection for Pull Requests

USAGE:
  npx slop-guard [options]

OPTIONS:
  --pr <url>        Analyze a GitHub pull request URL
  --diff <file>     Analyze a local unified diff file
  --fail-on <level> Failure threshold: off, low, medium, high, critical (default: high)
  --json            Output results as JSON
  --author <name>   PR author (for ignore list check)
  --config <path>   Custom config file path
  --help, -h        Show this help
  --version, -v     Show version

EXAMPLES:
  npx slop-guard --diff pr.diff --json
  npx slop-guard --pr https://github.com/user/repo/pull/42
  npx slop-guard --fail-on medium --json
`);
}

function emitAnnotation(level, title, file, line, message) {
  // GitHub Actions annotation format: ::{level} file={file},line={line},title={title}::{message}
  const lvl = level === "high" || level === "critical" ? "error" : level === "medium" ? "warning" : "notice";
  const f = file || "global";
  const ln = line || 0;
  console.log(`::${lvl} file=${f},line=${ln},title=${title}::${message}`);
}

function determineExitCode(score, failOn) {
  const thresholds = { off: 101, low: 60, medium: 40, high: 20, critical: 0 };
  const threshold = thresholds[failOn] ?? 20;
  return score > threshold ? 1 : 0;
}

async function main() {
  const args = process.argv.slice(2);
  const opts = parseArgs(args);

  // Load config
  const cfg = loadConfig();
  if (opts.jsonOutput === false) {
    console.error(`slop-guard config: ${cfg._source} (warn=${cfg.threshold.warn}, block=${cfg.threshold.block})`);
  }

  // If no input, read from stdin (for GitHub Actions piped input)
  if (!opts.diffFile && !opts.prUrl) {
    if (process.stdin.isTTY) {
      console.error("No diff input. Pipe a diff or use --diff <file>.");
      process.exit(2);
    }
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(chunk);
    }
    opts.diffText = Buffer.concat(chunks).toString("utf-8");
  } else if (opts.diffFile) {
    const { readFileSync } = await import("node:fs");
    const { resolve, normalize } = await import("node:path");
    const resolved = resolve(normalize(opts.diffFile));
    if (!resolved.startsWith(resolve("."))) {
      console.error("Error: --diff path traversal not allowed: " + opts.diffFile);
      process.exit(2);
    }
    opts.diffText = readFileSync(opts.diffFile, "utf-8");
  } else if (opts.prUrl) {
    console.error("PR URL analysis requires gh CLI. Using offline mode.");
    console.error("Tip: pipe diff with: gh pr view " + opts.prUrl + " --json body,diff | slop-guard");
    opts.diffText = "";
    opts.description = "Online PR analysis not available in offline mode.";
  }

  // Check author ignore list
  if (opts.author && shouldIgnoreAuthor(cfg.ignore?.authors, opts.author)) {
    console.log(`Author "${opts.author}" is in the ignore list. Skipping.`);
    process.exit(0);
  }

  if (!opts.diffText) {
    console.error("No diff text provided. Use --diff, --pr, or pipe diff to stdin.");
    process.exit(2);
  }

  // Run detection pipeline
  const l1Findings = cfg.layers.l1_deterministic !== false
    ? detect({ description: opts.description, diffText: opts.diffText, changedFiles: opts.changedFiles })
    : [];

  const l2Findings = cfg.layers.l2_statistical !== false
    ? analyze({ description: opts.description, diffText: opts.diffText })
    : [];

  // Compute score (heuristics output is already Finding-shaped)
  const { score, label, breakdown } = computeScore({ l1Findings, l2Findings });

  // Build results
  const allFindings = [...l1Findings, ...l2Findings];

  // Filter by configured rules
  const enabledFindings = allFindings.filter(f => {
    const ruleCfg = cfg.rules?.[f.ruleId];
    return !ruleCfg || ruleCfg.enabled !== false;
  });

  // Output
  if (opts.sarifOutput) {
    const { toSarif } = await import("../src/sarif.js");
    const sarif = toSarif({
      findings: enabledFindings,
      score,
      label,
      title: opts.description || "unknown",
      prUrl: opts.prUrl || null,
    });
    console.log(JSON.stringify(sarif, null, 2));
  } else if (opts.jsonOutput) {
    console.log(JSON.stringify({
      score,
      label,
      breakdown,
      findingsCount: enabledFindings.length,
      findings: enabledFindings.map(f => ({
        ruleId: f.ruleId,
        severity: f.severity,
        file: f.file,
        line: f.line,
        evidence: f.evidence,
        message: f.message,
      })),
    }, null, 2));
  } else {
    // Text output
    console.log("");
    console.log("--- SLOP GUARD REPORT ---");
    console.log(`Score: ${score}/100 (${label})`);
    console.log(`L1 score: ${breakdown.l1.score}/${breakdown.l1.max} (${breakdown.l1.findings} findings)`);
    console.log(`L2 score: ${breakdown.l2.score}/${breakdown.l2.max} (${breakdown.l2.signals} signals)`);
    console.log("");

    if (enabledFindings.length === 0) {
      console.log("No slop detected. PR appears human-written.");
    } else {
      console.log(`Findings: ${enabledFindings.length}`);
      console.log("");

      // Group by severity
      for (const sev of ["high", "medium", "low"]) {
        const group = enabledFindings.filter(f => f.severity === sev);
        if (group.length > 0) {
          console.log(`  [${sev.toUpperCase()}] (${group.length})`);
          for (const f of group) {
            console.log("    " + f.ruleId + ": " + f.message);
          }
        }
      }
    }

    // Emit GitHub Actions annotations
    for (const f of enabledFindings) {
      if (f.severity === "high" || f.severity === "medium") {
        emitAnnotation(f.severity, f.ruleId, f.file, f.line || undefined, f.message);
      }
    }

    // Determine action based on score
    const threshold = cfg.threshold || { warn: 30, block: 60 };
    if (score >= threshold.block) {
      console.log("");
      console.log("ACTION: BLOCK — PR score exceeds block threshold (" + threshold.block + ")");
      if (cfg.actions?.on_block === "request_changes") {
        console.log("::error::Slop Guard: PR rejected — score " + score + "/100 exceeds block threshold.");
      }
    } else if (score >= threshold.warn) {
      console.log("");
      console.log("ACTION: WARN — PR score exceeds warning threshold (" + threshold.warn + ")");
      if (cfg.actions?.on_warn === "label") {
        console.log("Suggested label: slop-suspicious");
      }
    }
  }

  // Exit code
  const exitCode = opts.failOn === "off" ? 0 : determineExitCode(score, opts.failOn);
  process.exit(exitCode);
}

main().catch(err => {
  console.error("slop-guard error:", err.message);
  process.exit(2);
});

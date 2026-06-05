/**
 * L1 Deterministic Pattern Matching Engine
 *
 * Applies SG001-SG010 rules to PR diff content.
 * All rules return zero or more Finding objects.
 * Zero LLM calls. Zero API cost. Sub-millisecond latency.
 */

/**
 * @typedef {Object} Finding
 * @property {string} ruleId - e.g. "SG001"
 * @property {string} severity - "low" | "medium" | "high" | "critical"
 * @property {string} file - file path or "PR description" or "global"
 * @property {number} [line] - line number if known
 * @property {string} evidence - quoted text that triggered the rule
 * @property {string} message - human-readable explanation
 * @property {number} weight - contribution to slop score (0-25)
 */

// ---------------------------------------------------------------------------
// Buzzword clusters (SG001)
// ---------------------------------------------------------------------------

const BUZZWORDS = [
  // English AI slop keywords
  "robust", "seamless", "scalable", "cutting-edge", "best-in-class",
  "game-changer", "revolutionary", "innovative", "synergistic", "next-gen",
  "enterprise-grade", "world-class", "state-of-the-art", "mission-critical",
  "best practice", "future-proof", "industry-leading", "leveraging",
  "streamlined", "optimized for", "fully comprehensive",
  // Chinese AI slop keywords (common in AI-generated Chinese technical text)
  "强大的", "无缝的", "高效的", "可扩展的", "优雅的",
  "业界领先", "最佳实践", "完美解决", "全面覆盖", "极致体验",
  "一键部署", "开箱即用", "灵活配置", "智能优化", "高性能",
  "企业级", "生产就绪", "端到端", "全方位", "毫秒级响应",
];

/**
 * Count buzzwords in a text block and return the set found.
 */
function buzzwordHits(text) {
  const lower = text.toLowerCase();
  const found = BUZZWORDS.filter(b => lower.includes(b));
  return { count: found.length, words: found };
}

/**
 * SG001: Buzzword cluster — 5+ buzzwords in the same PR description or diff.
 */
function ruleSG001(description, diffText) {
  const combined = `${description}\n${diffText}`;
  const { count, words } = buzzwordHits(combined);
  if (count >= 5) {
    return [{
      ruleId: "SG001",
      severity: "high",
      file: "PR description",
      line: 0,
      evidence: words.join(", "),
      message: `Buzzword cluster (${count} of ${BUZZWORDS.length}): ${words.slice(0, 5).join(", ")}${words.length > 5 ? ", ..." : ""}`,
      weight: 25
    }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Passive voice detection (SG002)
// ---------------------------------------------------------------------------

const PASSIVE_PATTERNS = [
  /\b(?:is|are|was|were|been|being)\s+(?:\w+ly\s+)?(?:built|made|created|designed|developed|written|implemented|used|given|taken|found|seen|shown|known|thought|considered|expected|required|needed|added|removed|changed|fixed|updated|improved|enhanced|optimized|refactored)/gi,
  /\bcan\s+be\s+\w+ed\b/gi,
  /\bhas\s+been\s+\w+ed\b/gi,
  /\bwill\s+be\s+\w+ed\b/gi
];

function passiveVoiceRatio(text) {
  if (!text || text.length === 0) return 0;
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  if (sentences.length === 0) return 0;
  let passive = 0;
  for (const s of sentences) {
    for (const pattern of PASSIVE_PATTERNS) {
      // Reset lastIndex since global regex .test() is stateful
      pattern.lastIndex = 0;
      if (pattern.test(s)) {
        passive++;
        break;
      }
    }
  }
  return passive / sentences.length;
}

/**
 * SG002: Passive voice ratio > 40% in PR description.
 */
function ruleSG002(description) {
  const ratio = passiveVoiceRatio(description);
  if (ratio > 0.4) {
    return [{
      ruleId: "SG002",
      severity: "medium",
      file: "PR description",
      line: 0,
      evidence: `${Math.round(ratio * 100)}% passive voice`,
      message: `Passive voice ratio: ${Math.round(ratio * 100)}% (threshold: 40%). AI-generated text strongly favors passive constructions.`,
      weight: 15
    }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Placeholder / stub implementations (SG003)
// ---------------------------------------------------------------------------

const PLACEHOLDER_PATTERNS = [
  { pattern: /^\s*pass\s*$/m, label: "pass" },
  { pattern: /^\s*raise\s+NotImplementedError\b/m, label: "raise NotImplementedError" },
  { pattern: /^\s*\/\/\s*TODO[:\s]/m, label: "TODO comment" },
  { pattern: /^\s*\/\/\s*FIXME[:\s]/m, label: "FIXME comment" },
  { pattern: /^\s*\/\/\s*implement\s+later/mi, label: "implement later" },
  { pattern: /^\s*return\s+null\s*;\s*\/\/\s*TODO/m, label: "null return TODO" },
];

/**
 * SG003: Placeholder implementations — function/method bodies that are only a
 * placeholder statement.
 */
function ruleSG003(diffText) {
  const findings = [];
  // Find function bodies in the diff that are single-statement placeholders.
  // Look for lines that add a function with a placeholder body.
  const lines = diffText.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Only examine added lines in unified diff format
    if (!line.startsWith("+") || line.startsWith("+++")) continue;

    const content = line.slice(1).trim();
    for (const { pattern, label } of PLACEHOLDER_PATTERNS) {
      if (pattern.test(content)) {
        findings.push({
          ruleId: "SG003",
          severity: "high",
          file: "diff",
          line: i + 1,
          evidence: content,
          message: `Placeholder implementation: ${label} detected in added code.`,
          weight: 10
        });
        break;
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Empty function / class bodies (SG004)
// ---------------------------------------------------------------------------

/**
 * SG004: Empty function or class bodies in production code (not test files).
 *
 * Uses GLOBAL brace-depth tracking across the entire diff, not a local
 * 4-line window. This correctly handles functions whose bodies span multiple
 * diff hunks separated by @@ markers.
 */
function ruleSG004(diffText) {
  const findings = [];

  // --- Pass 1: collect function headers and their start lines ---
  // Two modes: single-line arrow detection (immediate) and
  // multi-line brace tracking (deferred).
  const lines = diffText.split("\n");

  // Immediate detection: empty arrow functions on a single line
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const content = line.slice(1).trim();
    if (/^(?:const|let|var)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{\s*\}/.test(content)) {
      findings.push({
        ruleId: "SG004",
        severity: "medium",
        file: "diff",
        line: i + 1,
        evidence: content,
        message: "Empty arrow function body in added code.",
        weight: 10
      });
    }
  }

  // --- Pass 2: global brace-depth tracking for multi-line functions ---
  // State: { funcName: "validateInput", headerLine: 42, braceDepth: 0, bodyLines: [], inFunc: false }
  let pending = null; // null or { funcName, isClass, headerLine, braceDepth, meaningfulBody: bool }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip hunk headers and non-added lines
    if (line.startsWith("@@") || line.startsWith("---") || line.startsWith("+++")) continue;
    if (!line.startsWith("+")) continue;

    const content = line.slice(1).trim();

    // If not tracking a function, look for a new function/class header
    if (!pending) {
      const isFuncHeader = /^(?:async\s+)?(?:function\s+\w+|[\w$]+\s*\([^)]*\)\s*\{)/.test(content);
      const isClassHeader = /^class\s+\w+/.test(content);

      if (isFuncHeader || isClassHeader) {
        const funcMatch = content.match(/(?:function\s+(\w+)|(?:const|let|var)\s+(\w+)\s*=|class\s+(\w+))/);
        const name = funcMatch ? (funcMatch[1] || funcMatch[2] || funcMatch[3] || "anonymous") : "anonymous";
        pending = {
          funcName: name,
          isClass: isClassHeader,
          headerLine: i + 1,
          braceDepth: 0,
          meaningfulBody: false,
        };
        // Count opening brace on the header line itself
        pending.braceDepth += (content.match(/\{/g) || []).length;
        pending.braceDepth -= (content.match(/\}/g) || []).length;

        // If the header line already has meaningful code after the brace,
        // or the brace depth already returned to zero, mark as non-empty
        if (pending.braceDepth <= 0) {
          // Single-line body: e.g. "function f() { return 1; }"
          const bodyPart = content.substring(content.lastIndexOf("{") + 1, content.lastIndexOf("}")).trim();
          if (bodyPart.length > 0 && !/^(pass|return\s*null\s*;?\s*)$/i.test(bodyPart)) {
            pending = null; // has real body, no longer pending
          } else {
            // Brace closed on same line with no real body = empty
            if (pending.braceDepth === 0) {
              findings.push({
                ruleId: "SG004",
                severity: "medium",
                file: "diff",
                line: i + 1,
                evidence: content,
                message: `Empty ${pending.isClass ? "class" : "function"} body in added code.`,
                weight: 10
              });
              pending = null;
            }
          }
        }
        continue;
      }
      continue;
    }

    // We ARE tracking a function — update brace depth from added lines
    // Note: we also track non-+ lines for the brace count, but only count
    // body content from + lines
    pending.braceDepth += (content.match(/\{/g) || []).length;
    pending.braceDepth -= (content.match(/\}/g) || []).length;

    // Check if this line contains meaningful code (not just braces, whitespace, comments)
    const strippedContent = content.replace(/^\s*\/\/.*$/, "").replace(/^\s*\/\*.*\*\/\s*$/, "").trim();
    if (strippedContent.length > 0 && !/^[{};]$/.test(strippedContent)) {
      if (!/^\s*(?:pass|return\s+null\s*;?\s*|throw\s+new\s+NotImplementedError)\s*$/i.test(content)) {
        pending.meaningfulBody = true;
      }
    }

    // Brace depth returned to zero = function ended
    if (pending.braceDepth <= 0) {
      if (!pending.meaningfulBody) {
        findings.push({
          ruleId: "SG004",
          severity: "medium",
          file: "diff",
          line: pending.headerLine,
          evidence: `function ${pending.funcName}()` + (i + 1 > pending.headerLine ? ` — body ends at line ${i + 1}` : ""),
          message: `Empty ${pending.isClass ? "class" : "function"} body: "${pending.funcName}" has no meaningful code. Likely a stub.`,
          weight: 10
        });
      }
      pending = null;
    }
  }

  // Edge case: function never closed (malformed diff — flag it)
  if (pending && !pending.meaningfulBody) {
    findings.push({
      ruleId: "SG004",
      severity: "medium",
      file: "diff",
      line: pending.headerLine,
      evidence: `function ${pending.funcName}()` + " -- unclosed",
      message: `Empty ${pending.isClass ? "class" : "function"} body: "${pending.funcName}" appears to have no meaningful code (brace never closed in diff).`,
      weight: 5 // Reduced weight for unclosed — could be a partial diff
    });
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Comment-to-code ratio anomaly (SG005)
// ---------------------------------------------------------------------------

/**
 * SG005: Comment-to-code ratio > 2:1 in added lines.
 * Over-explained trivial code is an AI hallmark.
 */
function ruleSG005(diffText) {
  const lines = diffText.split("\n");
  let commentLines = 0;
  let codeLines = 0;

  for (const line of lines) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const content = line.slice(1).trim();
    if (content === "") continue;

    if (/^\s*\/\//.test(content) || /^\s*\/\*/.test(content) || /^\s*\*/.test(content) || /^\s*#/.test(content)) {
      commentLines++;
    } else {
      codeLines++;
    }
  }

  if (codeLines > 0 && commentLines / codeLines > 2.0) {
    return [{
      ruleId: "SG005",
      severity: "low",
      file: "global",
      line: 0,
      evidence: `${commentLines} comment lines vs ${codeLines} code lines`,
      message: `Comment-to-code ratio: ${commentLines}:${codeLines} (${(commentLines / codeLines).toFixed(1)}:1, threshold: 2:1). Over-explained trivial code.`,
      weight: 10
    }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// AI hallucination markers (SG006)
// ---------------------------------------------------------------------------

const AI_MARKER_PATTERNS = [
  /\bAs an AI\b/i,
  /\bI don['']t have access to\b/i,
  /\bbased on my training data\b/i,
  /\bAs a language model\b/i,
  /\bI cannot (?:browse|access|search)\b/i,
  /\bAccording to my knowledge\b/i,
  /\bup to my knowledge cutoff\b/i,
  /\bI (?:am not able to|cannot|can't) (?:provide|generate|create)\b/i,
  /\bHere is (?:an?|some) (?:example|sample) (?:of|implementation)\b/i,
  /\bCertainly! (?:Here|I['']ll|Let me)\b/i,
];

/**
 * SG006: AI hallucination / disclosure markers in PR description or code comments.
 */
function ruleSG006(description, diffText) {
  const findings = [];
  const checkText = (text, file) => {
    for (const pattern of AI_MARKER_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        findings.push({
          ruleId: "SG006",
          severity: "medium",
          file,
          line: 0,
          evidence: match[0],
          message: `AI disclosure marker detected: "${match[0]}". Suggests the contribution was generated verbatim by an LLM.`,
          weight: 20
        });
        return; // One finding per file
      }
    }
  };

  checkText(description, "PR description");
  checkText(diffText, "diff");
  return findings;
}

// ---------------------------------------------------------------------------
// Zero logical churn (SG007)
// ---------------------------------------------------------------------------

/**
 * SG007: Zero logical churn — PR only changes comments, whitespace, or formatting.
 */
function ruleSG007(diffText) {
  const lines = diffText.split("\n");
  let totalChanges = 0;
  let nonLogicalChanges = 0;

  for (const line of lines) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      totalChanges++;
      const content = line.slice(1).trim();
      if (
        content === "" ||
        /^\s*\/\//.test(content) ||
        /^\s*\/\*/.test(content) ||
        /^\s*\*/.test(content) ||
        /^\s*#/.test(content)
      ) {
        nonLogicalChanges++;
      }
    }
    if (line.startsWith("-") && !line.startsWith("---")) {
      totalChanges++;
    }
  }

  if (totalChanges > 5 && nonLogicalChanges / Math.max(totalChanges, 1) > 0.8) {
    return [{
      ruleId: "SG007",
      severity: "high",
      file: "global",
      line: 0,
      evidence: `${nonLogicalChanges}/${totalChanges} non-logical changes`,
      message: "Zero logical churn: >80% of changes are comments, whitespace, or formatting.",
      weight: 25
    }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Single-word commit messages on multi-file PRs (SG008)
// ---------------------------------------------------------------------------

/**
 * SG008: Single-word commit messages on multi-file PRs.
 */
function ruleSG008(description, changedFiles) {
  if (!description) return [];
  const wordCount = description.split(/\s+/).filter(w => w.length > 0).length;
  if (wordCount <= 2 && changedFiles && changedFiles > 2) {
    return [{
      ruleId: "SG008",
      severity: "low",
      file: "PR description",
      line: 0,
      evidence: `"${description}" (${wordCount} word${wordCount !== 1 ? "s" : ""}) for ${changedFiles} files`,
      message: `Single-word commit message for ${changedFiles}-file PR. AI-generated PRs often have minimal descriptions.`,
      weight: 5
    }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Cross-file copy-pasta detection (SG009)
// ---------------------------------------------------------------------------

/**
 * SG009: Identical phrasing patterns across >3 files.
 * Uses simple n-gram overlap heuristic.
 */
function ruleSG009(diffText) {
  // Extract all comment text from diff
  const commentTexts = [];
  const lines = diffText.split("\n");
  let currentComment = "";

  for (const line of lines) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const content = line.slice(1).trim();

    if (/^\s*\/\//.test(content) || /^\s*\/\*/.test(content) || /^\s*\*/.test(content) || /^\s*#/.test(content)) {
      currentComment += " " + content.replace(/^\s*\/[\/\*]\s*/, "").replace(/^\s*\*\s*/, "").replace(/^\s*#\s*/, "");
    } else if (currentComment) {
      if (currentComment.trim().length > 20) {
        commentTexts.push(currentComment.trim());
      }
      currentComment = "";
    }
  }

  if (commentTexts.length >= 4) {
    // Check for repeated phrases (trigrams) across comments
    const trigrams = new Map();
    for (const text of commentTexts) {
      const words = text.split(/\s+/);
      const seen = new Set();
      for (let i = 0; i < words.length - 2; i++) {
        const trigram = `${words[i]} ${words[i + 1]} ${words[i + 2]}`.toLowerCase();
        if (!seen.has(trigram)) {
          seen.add(trigram);
          trigrams.set(trigram, (trigrams.get(trigram) || 0) + 1);
        }
      }
    }

    const repeated = [...trigrams.entries()].filter(([, count]) => count >= 3);
    if (repeated.length > 0) {
      return [{
        ruleId: "SG009",
        severity: "medium",
        file: "global",
        line: 0,
        evidence: repeated.slice(0, 3).map(([t, c]) => `"${t}" x${c}`).join(", "),
        message: `Copy-pasta detected: ${repeated.length} identical phrases appear in 3+ locations. AI-generated code often repeats the same comment boilerplate.`,
        weight: 15
      }];
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// Cyclomatic complexity vs function naming (SG010)
// ---------------------------------------------------------------------------

const VALIDATE_NAMES = /^(?:validate|verify|check|ensure|assert|confirm)/i;

/**
 * SG010: Function named with validation/verification semantics but with
 * suspiciously low cyclomatic complexity (suggesting it doesn't actually validate).
 *
 * Simplified detection: flag "validate*" / "verify*" functions that contain
 * no conditional logic (if, switch, ternary, try-catch, loops).
 */
function ruleSG010(diffText) {
  const findings = [];
  const lines = diffText.split("\n");

  let inValidateFunc = false;
  let funcStartLine = 0;
  let funcName = "";
  let braceDepth = 0;
  let hasConditional = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const content = line.slice(1).trim();

    if (!inValidateFunc) {
      // Look for function definitions with validation names
      const funcMatch = content.match(/(?:function\s+(\w+)|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(|fn\s+(\w+)\s*\(|def\s+(\w+)\s*\()/);
      if (funcMatch) {
        const name = funcMatch[1] || funcMatch[2] || funcMatch[3] || funcMatch[4];
        if (VALIDATE_NAMES.test(name)) {
          inValidateFunc = true;
          funcStartLine = i + 1;
          funcName = name;
          braceDepth = 0;
          hasConditional = false;
        }
      }
    } else {
      // Track brace depth
      braceDepth += (content.match(/\{/g) || []).length;
      braceDepth -= (content.match(/\}/g) || []).length;

      // Check for conditional logic
      if (/\b(?:if|else|switch|case|try|catch|for|while)\b/.test(content)) {
        hasConditional = true;
      }
      if (/\bthrow\b/.test(content)) {
        hasConditional = true;
      }
      if (/\?\s*.*\s*:/.test(content)) {
        hasConditional = true;
      }

      if (braceDepth <= 0) {
        // Function ended without any conditional logic
        if (!hasConditional && funcName) {
          findings.push({
            ruleId: "SG010",
            severity: "high",
            file: "diff",
            line: funcStartLine,
            evidence: `function ${funcName}()`,
            message: `Function named "${funcName}" has no conditional logic, error throwing, or input checking. Likely a stub that does not actually validate.`,
            weight: 25
          });
        }
        inValidateFunc = false;
        funcName = "";
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// One-shot claim detection (SG011)
// ---------------------------------------------------------------------------

const ONE_SHOT_PATTERNS = [
  /This PR (?:implements|adds|fixes|introduces|provides)\b/i,
  /This pull request (?:implements|adds|fixes|introduces|provides)\b/i,
  /I (?:have\s+)?(?:implemented|added|created|built|developed)\b/i,
];

/**
 * SG011: One-shot claim detection. AI-generated PRs often start with formulaic
 * "This PR implements..." language that real PR descriptions rarely use verbatim.
 */
function ruleSG011(description) {
  if (!description) return [];
  for (const pattern of ONE_SHOT_PATTERNS) {
    const match = description.match(pattern);
    if (match) {
      return [{
        ruleId: "SG011",
        severity: "low",
        file: "PR description",
        line: 0,
        evidence: match[0],
        message: `Formulaic PR opening detected: "${match[0]}". AI-generated PRs often use this exact phrasing.`,
        weight: 5,
      }];
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// Main detector
// ---------------------------------------------------------------------------

// Guard against enormous inputs (max ~10MB of diff text)
const MAX_INPUT_LENGTH = 10_000_000;

/**
 * Run all L1 deterministic rules against PR content.
 *
 * @param {Object} pr
 * @param {string} pr.description - PR description text
 * @param {string} pr.diffText - unified diff text of all changed files
 * @param {number} [pr.changedFiles] - count of changed files
 * @returns {Finding[]}
 */
export function detect(pr) {
  const { description = "", diffText = "" } = pr;
  const changedFiles = pr.changedFiles ?? 1;

  // Safety: reject extremely large inputs to prevent OOM/ReDoS
  if (diffText.length > MAX_INPUT_LENGTH || description.length > MAX_INPUT_LENGTH) {
    return [{
      ruleId: "SG000",
      severity: "low",
      file: "global",
      line: 0,
      evidence: `Input too large (${diffText.length} chars, max ${MAX_INPUT_LENGTH})`,
      message: "Input exceeds maximum size limit. Scan skipped to avoid resource exhaustion.",
      weight: 0,
    }];
  }

  const allFindings = [];

  allFindings.push(...ruleSG001(description, diffText));
  allFindings.push(...ruleSG002(description));
  allFindings.push(...ruleSG003(diffText));
  allFindings.push(...ruleSG004(diffText));
  allFindings.push(...ruleSG005(diffText));
  allFindings.push(...ruleSG006(description, diffText));
  allFindings.push(...ruleSG007(diffText));
  allFindings.push(...ruleSG008(description, changedFiles));
  allFindings.push(...ruleSG009(diffText));
  allFindings.push(...ruleSG010(diffText));
  allFindings.push(...ruleSG011(description));

  return allFindings;
}

export const RULES = [
  "SG001", "SG002", "SG003", "SG004", "SG005",
  "SG006", "SG007", "SG008", "SG009", "SG010", "SG011"
];

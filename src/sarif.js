/**
 * SARIF v2.1.0 output formatter.
 *
 * Converts slop-guard findings to the Static Analysis Results Interchange Format.
 * Compatible with GitHub Code Scanning, VS Code, and other SARIF consumers.
 *
 * Reference: https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning
 */

const SARIF_SCHEMA = "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json";
const TOOL_NAME = "slop-guard";
const TOOL_INFO_URI = "https://github.com/luoowei/slop-guard";

const SEVERITY_MAP = {
  critical: "error",
  high: "error",
  medium: "warning",
  low: "note",
};

const RULE_HELP = {
  SG001: { short: "Buzzword cluster detected", text: "5+ AI-slop buzzwords found in the PR description or diff. Examples: {0}" },
  SG002: { short: "High passive voice ratio", text: "Passive voice ratio exceeds 40% in the PR description. AI-generated text strongly favors passive constructions." },
  SG003: { short: "Placeholder implementation", text: "A placeholder statement (pass, raise NotImplementedError, TODO) was found as the sole function body. These are stubs, not implementations." },
  SG004: { short: "Empty function or class body", text: "A function or class body contains no meaningful code. Likely a stub." },
  SG005: { short: "Over-explained trivial code", text: "Comment-to-code ratio exceeds 2:1. Over-explained trivial code is an AI hallmark." },
  SG006: { short: "AI hallucination marker detected", text: 'Text containing phrases like "As an AI" or "based on my training data" was found. Suggests verbatim LLM output.' },
  SG007: { short: "Zero logical churn", text: "More than 80% of changes are comments, whitespace, or formatting only. No logical code was changed." },
  SG008: { short: "Minimal PR description", text: "A single-word commit message for a multi-file PR. AI-generated PRs often have minimal descriptions." },
  SG009: { short: "Copy-pasta detected", text: "Identical phrasing patterns were found across 3+ locations. AI-generated code often repeats the same comment boilerplate." },
  SG010: { short: "Validation function without logic", text: "A function named with validation/verification semantics contains no conditional logic. Likely a stub." },
  SG101: { short: "Uniform sentence lengths", text: "Sentence lengths are suspiciously uniform. AI-generated text has less variance than human writing." },
  SG102: { short: "Low burstiness", text: "Word frequency burstiness is below the human threshold. AI text distributes vocabulary uniformly." },
  SG103: { short: "Zipf distribution deviation", text: "Word frequency deviates from Zipf's law more than expected for human-written text." },
  SG104: { short: "n-gram repetition", text: "Repeating 5-gram patterns detected across the diff. AI-generated code often has less lexical diversity." },
  SG105: { short: "Low code entropy", text: "Shannon entropy of the token stream is below the human code threshold. AI code has less lexical diversity." },
  SG000: { short: "Input too large", text: "The PR diff exceeds the maximum size limit and was not scanned." },
};

/**
 * Convert slop-guard findings to a SARIF v2.1.0 log object.
 *
 * @param {Object} options
 * @param {Object[]} options.findings - array of Finding objects
 * @param {number} options.score - slop score 0-100
 * @param {string} options.label - "human-likely" | "suspicious" | "slop"
 * @param {string} [options.title] - PR title
 * @param {string} [options.prUrl] - PR URL for version control provenance
 * @returns {Object} SARIF log
 */
export function toSarif({ findings, score, label, title = "unknown", prUrl = null }) {
  const results = findings.map(f => ({
    ruleId: f.ruleId,
    level: SEVERITY_MAP[f.severity] || "warning",
    message: { text: f.message },
    locations: [{
      physicalLocation: {
        artifactLocation: { uri: f.file !== "global" ? f.file : "PR description" },
        region: f.line > 0 ? { startLine: f.line } : undefined,
      }
    }],
    properties: {
      evidence: f.evidence,
      weight: f.weight,
    },
  }));

  const rules = [...new Set(findings.map(f => f.ruleId))].map(ruleId => {
    const help = RULE_HELP[ruleId] || { short: ruleId, text: "" };
    return {
      id: ruleId,
      shortDescription: { text: help.short },
      fullDescription: { text: help.text },
      helpUri: `${TOOL_INFO_URI}#${ruleId.toLowerCase()}`,
      properties: {
        tags: ["ai-slop", "code-review", "maintainability"],
      },
    };
  });

  // Build driver-level properties for the tool component
  const toolProperties = {};
  if (score !== undefined) toolProperties["slop-guard/score"] = score;
  if (label) toolProperties["slop-guard/label"] = label;

  const sarif = {
    $schema: SARIF_SCHEMA,
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: TOOL_NAME,
          informationUri: TOOL_INFO_URI,
          rules,
          properties: Object.keys(toolProperties).length > 0 ? toolProperties : undefined,
        },
      },
      results,
      properties: {
        "slop-guard/title": title || "unknown",
        "slop-guard/score": score,
        "slop-guard/label": label,
      },
      ...(prUrl ? { versionControlProvenance: [{ repositoryUri: prUrl }] } : {}),
    }],
  };

  return sarif;
}

/**
 * Composite Slop Score Engine
 *
 * Computes a weighted score from L1 (deterministic) and L2 (statistical) findings.
 * Both L1 and L2 now return Finding objects with ruleId/severity/weight.
 * Score range: 0-100.
 * Classification: human-likely (0-30), suspicious (31-60), slop (61-100).
 */

const DEFAULT_WEIGHTS = {
  // L1: Deterministic pattern matching weights (from detector)
  SG001: 25, SG002: 15, SG003: 10, SG004: 10, SG005: 10,
  SG006: 20, SG007: 25, SG008: 5,  SG009: 5,  SG010: 25, SG011: 5,
  // L2: Statistical heuristics
  SG101: 15, SG102: 10, SG103: 10, SG104: 15, SG105: 10,
};

/**
 * Sum weighted findings, capped at maxScore.
 * @param {import("./detector.js").Finding[]} findings
 * @param {number} maxScore
 * @returns {number}
 */
function sumWeighted(findings, maxScore) {
  let score = 0;
  for (const f of findings) {
    score += f.weight || (DEFAULT_WEIGHTS[f.ruleId] || 10);
  }
  return Math.min(score, maxScore);
}

/**
 * Compute composite slop score from L1 and L2 findings.
 *
 * @param {Object} options
 * @param {import("./detector.js").Finding[]} options.l1Findings
 * @param {import("./detector.js").Finding[]} options.l2Findings
 * @returns {{ score: number, label: string, l1Score: number, l2Score: number, breakdown: Object }}
 */
export function computeScore({ l1Findings = [], l2Findings = [] }) {
  const l1Score = sumWeighted(l1Findings, 70);
  const l2Score = sumWeighted(l2Findings, 30);
  const total = Math.min(Math.round(l1Score + l2Score), 100);

  let label;
  if (total <= 30) {
    label = "human-likely";
  } else if (total <= 60) {
    label = "suspicious";
  } else {
    label = "slop";
  }

  const breakdown = {
    l1: { score: Math.round(l1Score), max: 70, findings: l1Findings.length },
    l2: { score: Math.round(l2Score), max: 30, findings: l2Findings.length },
  };

  return { score: total, label, l1Score: Math.round(l1Score), l2Score: Math.round(l2Score), breakdown };
}

export const THRESHOLDS = { warn: 30, block: 60 };
export { DEFAULT_WEIGHTS };

/**
 * Layer 2: Statistical Heuristics
 *
 * Applies SG101-SG105 statistical analysis to PR text.
 * All computations are deterministic, zero-cost, millisecond latency.
 */

/**
 * @typedef {Object} StatResult
 * @property {string} ruleId - e.g., "SG101"
 * @property {string} severity - "medium" | "low"
 * @property {string} file - file path
 * @property {number} signal - normalized signal strength [0, 1]
 * @property {string} evidence - human-readable evidence
 * @property {string} message - human-readable explanation
 */

// SG101: Sentence length uniformity
function sentenceLengthUniformity(text) {
  if (!text || text.length < 50) return { signal: 0, evidence: "insufficient text" };

  const sentences = text.split(/[.!?\n]+/).filter(s => {
    const trimmed = s.trim();
    return trimmed.length > 0;
  });

  if (sentences.length < 5) return { signal: 0, evidence: "insufficient sentences" };

  const lengths = sentences.map(s => s.split(/\s+/).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance = lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length;
  const stddev = Math.sqrt(variance);

  const signal = Math.max(0, 1 - stddev / 5);
  return {
    signal,
    evidence: `stddev=${stddev.toFixed(2)}, mean=${mean.toFixed(1)} words/sentence, n=${sentences.length}`,
  };
}

// SG102: Word frequency burstiness
function wordFrequencyBurstiness(text) {
  if (!text || text.length < 100) return { signal: 0, evidence: "insufficient text" };

  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  if (words.length < 20) return { signal: 0, evidence: "insufficient words" };

  const freq = new Map();
  for (const w of words) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }

  const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1]);
  const topN = Math.ceil(words.length * 0.1);
  const topSum = sorted.slice(0, topN).reduce((s, [, c]) => s + c, 0);
  const ratio = topSum / words.length;

  const signal = Math.min(1, Math.max(0, (ratio - 0.3) / 0.4));
  return {
    signal,
    evidence: `top-10%-words ratio=${(ratio * 100).toFixed(1)}% (threshold: 50%)`,
  };
}

// SG103: Zipf distribution deviation (KS-like statistic)
function zipfDeviation(text) {
  if (!text || text.length < 100) return { signal: 0, evidence: "insufficient text" };

  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  if (words.length < 30) return { signal: 0, evidence: "insufficient unique words" };

  const freq = new Map();
  for (const w of words) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }

  const sorted = [...freq.values()].sort((a, b) => b - a);
  const total = words.length;

  let maxDev = 0;
  let obsCum = 0;

  for (let i = 0; i < sorted.length; i++) {
    obsCum += sorted[i] / total;
    const expCum = (i + 1) / sorted.length;
    const dev = Math.abs(obsCum - expCum);
    if (dev > maxDev) maxDev = dev;
  }

  const signal = Math.min(1, Math.max(0, (maxDev - 0.2) / 0.3));
  return {
    signal,
    evidence: `KS deviation=${maxDev.toFixed(3)} (threshold: 0.4)`,
  };
}

// SG104: n-gram repetition scoring (copy-pasta detection)
function ngramRepetition(text) {
  if (!text || text.length < 200) return { signal: 0, evidence: "insufficient text" };

  const lines = text.split('\n')
    .filter(l => l.startsWith('+'))
    .map(l => l.substring(1).trim())
    .filter(l => l.length > 10 && !l.startsWith('//') && !l.startsWith('#'));

  if (lines.length < 10) return { signal: 0, evidence: "insufficient meaningful lines" };

  const seen = new Set();
  let dupCount = 0;
  const n = 5;

  for (const line of lines) {
    const tokens = line.split(/\s+/);
    for (let i = 0; i < tokens.length - n + 1; i++) {
      const gram = tokens.slice(i, i + n).join(' ').toLowerCase();
      if (seen.has(gram)) {
        dupCount++;
      } else {
        seen.add(gram);
      }
    }
  }

  const totalGrams = seen.size + dupCount;
  if (totalGrams === 0) return { signal: 0, evidence: "no n-grams" };

  const ratio = dupCount / totalGrams;
  const signal = Math.min(1, Math.max(0, (ratio - 0.3) / 0.4));

  return {
    signal,
    evidence: `${dupCount}/${totalGrams} n-grams duplicated (${(ratio * 100).toFixed(1)}%)`,
  };
}

// SG105: Code entropy (Shannon entropy of token stream)
function codeEntropy(text) {
  if (!text || text.length < 100) return { signal: 0, evidence: "insufficient text" };

  const tokens = [];
  const lines = text.split('\n')
    .filter(l => l.startsWith('+'))
    .map(l => l.substring(1).trim())
    .filter(l => l.length > 0);

  for (const line of lines) {
    const matches = line.match(/[a-zA-Z_]\w+|[0-9]+|[{}()[\];,.<>+\-*/=!&|^~?:@#'"]+|".*?"|'.*?'|`.*?`/g);
    if (matches) tokens.push(...matches);
  }

  if (tokens.length < 20) return { signal: 0, evidence: "insufficient tokens" };

  const freq = new Map();
  for (const t of tokens) {
    freq.set(t, (freq.get(t) || 0) + 1);
  }

  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / tokens.length;
    entropy -= p * Math.log2(p);
  }

  const signal = Math.min(1, Math.max(0, (3.5 - entropy) / 2));

  return {
    signal,
    evidence: `Shannon entropy=${entropy.toFixed(2)} (threshold: 2.5)`,
  };
}

/**
 * Run all L2 statistical heuristics.
 * @param {Object} pr
 * @param {string} pr.description - PR description text
 * @param {string} pr.diffText - unified diff text
 * @returns {import("./detector.js").Finding[]}
 */
const MAX_INPUT = 5_000_000; // 5MB safety limit

export function analyze({ description = "", diffText = "" }) {
  if (diffText.length > MAX_INPUT || description.length > MAX_INPUT) return [];
  const combined = `${description}\n${diffText}`;
  const results = [];

  const sg101 = sentenceLengthUniformity(combined);
  if (sg101.signal > 0.2) {
    results.push({
      ruleId: "SG101",
      severity: "medium",
      file: "global",
      signal: sg101.signal,
      weight: 15,
      evidence: sg101.evidence,
      message: `Sentence length uniformity detected (stddev < 5 words). AI-generated text tends toward uniform sentence structures.`,
    });
  }

  const sg102 = wordFrequencyBurstiness(combined);
  if (sg102.signal > 0.2) {
    results.push({
      ruleId: "SG102",
      severity: "low",
      file: "global",
      signal: sg102.signal,
      weight: 10,
      evidence: sg102.evidence,
      message: `Word frequency burstiness detected. AI text often repeats a small vocabulary set.`,
    });
  }

  const sg103 = zipfDeviation(combined);
  if (sg103.signal > 0.2) {
    results.push({
      ruleId: "SG103",
      severity: "low",
      file: "global",
      signal: sg103.signal,
      weight: 10,
      evidence: sg103.evidence,
      message: `Zipf distribution deviation detected. Natural human text follows Zipf's law; AI text deviates.`,
    });
  }

  const sg104 = ngramRepetition(diffText);
  if (sg104.signal > 0.2) {
    results.push({
      ruleId: "SG104",
      severity: "medium",
      file: "global",
      signal: sg104.signal,
      weight: 15,
      evidence: sg104.evidence,
      message: `Cross-file n-gram repetition detected. AI-generated code often copies identical phrases across files.`,
    });
  }

  const sg105 = codeEntropy(diffText);
  if (sg105.signal > 0.2) {
    results.push({
      ruleId: "SG105",
      severity: "medium",
      file: "global",
      signal: sg105.signal,
      weight: 10,
      evidence: sg105.evidence,
      message: `Low code token entropy detected. AI-generated code has less lexical diversity than human code.`,
    });
  }

  return results;
}

export const RULES = ["SG101", "SG102", "SG103", "SG104", "SG105"];

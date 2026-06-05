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

// SG102: Word frequency burstiness (TRUE burstiness)
// Burstiness = max local density / average density for each word.
// Human text: words appear in "bursts" (B > 2). AI text: uniform (B ~ 1).
function wordFrequencyBurstiness(text) {
  if (!text || text.length < 100) return { signal: 0, evidence: "insufficient text" };

  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  if (words.length < 50) return { signal: 0, evidence: "insufficient words" };

  // Find words that appear at least 6 times (need enough occurrences for statistical significance)
  const freq = new Map();
  const positions = new Map(); // word -> [pos1, pos2, ...]
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    freq.set(w, (freq.get(w) || 0) + 1);
    if (!positions.has(w)) positions.set(w, []);
    positions.get(w).push(i);
  }

  const candidates = [...freq.entries()].filter(([, c]) => c >= 6).map(([w]) => w);
  if (candidates.length < 3) return { signal: 0, evidence: "too few repeated words for burstiness" };

  // Compute burstiness: B = max_local_density / avg_density
  // Where local density is measured in a sliding window of 10% of text length
  const windowSize = Math.max(30, Math.floor(words.length * 0.1));
  let totalBurstiness = 0;

  for (const word of candidates) {
    const pos = positions.get(word);
    const avgDensity = pos.length / words.length;

    // Max local density in any window
    let maxLocal = 0;
    for (let start = 0; start <= words.length - windowSize; start += Math.floor(windowSize / 2)) {
      let count = 0;
      for (const p of pos) {
        if (p >= start && p < start + windowSize) count++;
      }
      const localDensity = count / windowSize;
      if (localDensity > maxLocal) maxLocal = localDensity;
    }

    if (avgDensity > 0 && maxLocal > 0) {
      totalBurstiness += maxLocal / avgDensity;
    }
  }

  const avgBurstiness = totalBurstiness / candidates.length;

  // B < 1.5 is AI-like (uniform). B > 3 is human-like (bursty).
  // Map B in [1.0, 3.0] to signal in [1.0, 0.0]
  const signal = avgBurstiness <= 1.2 ? 1.0 : avgBurstiness >= 3.0 ? 0.0 : Math.max(0, (3.0 - avgBurstiness) / 1.8);

  return {
    signal: Math.round(signal * 100) / 100,
    evidence: `Burstiness=${avgBurstiness.toFixed(2)} (${candidates.length} words analyzed, window=${windowSize})`,
  };
}

// SG103: TRUE Zipf distribution deviation (KS-like statistic)
// Zipf's law: word frequency ∝ 1/rank. Expected CDF at rank k = H_k / H_N
// where H_k is the k-th harmonic number and N = unique word count.
// AI-generated text tends to deviate from this more than human text.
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
  const N = sorted.length;

  // Precompute harmonic numbers: H_k = sum_{i=1..k} 1/i
  const harmonic = [0];
  for (let i = 1; i <= N; i++) {
    harmonic[i] = harmonic[i - 1] + 1 / i;
  }
  const HN = harmonic[N];

  let maxDev = 0;
  let obsCum = 0;

  for (let i = 0; i < N; i++) {
    obsCum += sorted[i] / total;
    // Expected cumulative for Zipf: H_{i+1} / H_N
    const expCum = harmonic[i + 1] / HN;
    const dev = Math.abs(obsCum - expCum);
    if (dev > maxDev) maxDev = dev;
  }

  // KS > 0.25 suggests significant deviation from Zipf
  const signal = Math.min(1, Math.max(0, (maxDev - 0.15) / 0.25));
  return {
    signal: Math.round(signal * 100) / 100,
    evidence: `Zipf KS deviation=${maxDev.toFixed(3)} (N=${N} unique words)`,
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

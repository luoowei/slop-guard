/**
 * Layer 3: Optional Constrained LLM Review
 *
 * Only triggered when L1+L2 classification confidence is below threshold.
 * Supports OpenAI, Anthropic, and DeepSeek providers.
 * Maximum 3 LLM calls per PR.
 */

const LLM_PROVIDERS = {
  openai: {
    endpoint: "https://api.openai.com/v1/chat/completions",
    defaultModel: "gpt-4o-mini",
  },
  anthropic: {
    endpoint: "https://api.anthropic.com/v1/messages",
    defaultModel: "claude-3-5-haiku-latest",
  },
  deepseek: {
    endpoint: "https://api.deepseek.com/v1/chat/completions",
    defaultModel: "deepseek-chat",
  },
};

const ZERO_NITPICK_PROMPT = `You are a zero-nitpick code reviewer. Your ONLY job is to identify:
1. Runtime crashes (null dereference, out-of-bounds, type errors that will throw)
2. Memory leaks or resource exhaustion
3. Race conditions or concurrency bugs
4. Security vulnerabilities (injection, XSS, auth bypass)
5. Logic errors where the code demonstrably does not do what it claims

Do NOT comment on:
- Code style, naming conventions, or formatting
- Performance optimizations (unless it causes crashes)
- Missing tests, documentation, or error messages
- Whether the code "could be better"

If the code is logically sound with no bugs, respond with ONLY the single word "PASS".

For each real issue found, respond EXACTLY:
SEVERITY: FILE:LINE: DESCRIPTION

Where SEVERITY is one of: CRITICAL, HIGH, MEDIUM

Review this code:`;

/**
 * Prepare a PR diff for LLM review.
 * Truncates to stay within model context limits.
 * @param {string} diffText
 * @param {string} description
 * @returns {string}
 */
export function prepareLLMPrompt({ diffText = "", description = "" }) {
  const MAX_CHARS = 8000;
  const fullText = `${ZERO_NITPICK_PROMPT}\n\nPR Description: ${description}\n\nDiff:\n${diffText}`;

  if (fullText.length <= MAX_CHARS) return fullText;

  // Truncate diff to fit, prioritizing the beginning
  const header = `${ZERO_NITPICK_PROMPT}\n\nPR Description: ${description}\n\nDiff:\n`;
  const remaining = MAX_CHARS - header.length - 100;
  return header + diffText.substring(0, remaining) + "\n\n[... diff truncated ...]";
}

/**
 * Parse LLM review response into structured findings.
 * @param {string} response - raw LLM response
 * @returns {Array<{severity: string, file: string, line: string, description: string}>}
 */
export function parseLLMResponse(response) {
  if (!response || response.trim() === "PASS") return [];

  const findings = [];
  const lines = response.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === "PASS") continue;

    // Match: SEVERITY: FILE:LINE: DESCRIPTION
    const match = trimmed.match(/^(CRITICAL|HIGH|MEDIUM):\s*([^:]+):\s*([^:]+):\s*(.+)/i);
    if (match) {
      findings.push({
        severity: match[1].toUpperCase(),
        file: match[2].trim(),
        line: match[3].trim(),
        description: match[4].trim(),
      });
    }
  }

  return findings;
}

/**
 * Call an LLM provider for code review.
 * @param {Object} options
 * @param {string} options.provider - "openai" | "anthropic" | "deepseek"
 * @param {string} options.apiKey - API key
 * @param {string} options.prompt - prepared prompt text
 * @param {number} [options.timeoutMs=15000] - timeout in ms
 * @returns {Promise<{findings: Array, rawResponse: string}>}
 */
export async function callLLM({ provider, apiKey, prompt, timeoutMs = 15000 }) {
  const config = LLM_PROVIDERS[provider];
  if (!config) {
    throw new Error(`Unknown LLM provider: ${provider}. Supported: ${Object.keys(LLM_PROVIDERS).join(", ")}`);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let body, headers;

    if (provider === "anthropic") {
      body = JSON.stringify({
        model: config.defaultModel,
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      });
      headers = {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      };
    } else {
      // OpenAI-compatible (OpenAI, DeepSeek)
      body = JSON.stringify({
        model: config.defaultModel,
        max_tokens: 1024,
        temperature: 0,
        messages: [{ role: "user", content: prompt }],
      });
      headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      };
    }

    const response = await fetch(config.endpoint, {
      method: "POST",
      headers,
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`LLM API error (${response.status}): ${errText.substring(0, 200)}`);
    }

    const data = await response.json();

    // Extract text based on provider format
    let rawResponse;
    if (provider === "anthropic") {
      rawResponse = data.content?.[0]?.text || "";
    } else {
      rawResponse = data.choices?.[0]?.message?.content || "";
    }

    const findings = parseLLMResponse(rawResponse);

    return {
      findings: findings.map(f => ({
        ruleId: "SG300",
        severity: f.severity.toLowerCase(),
        file: f.file,
        line: parseInt(f.line) || 0,
        evidence: f.description,
        message: `[LLM ${provider}] ${f.severity}: ${f.description}`,
        weight: f.severity === "CRITICAL" ? 25 : f.severity === "HIGH" ? 15 : 10,
      })),
      rawResponse,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Determine if LLM review should be triggered.
 * Triggers when L1+L2 confidence is BELOW threshold (ambiguous cases).
 * @param {number} l1Score - L1 score (0-70)
 * @param {number} l2Score - L2 score (0-30)
 * @param {Object} config - layer 3 configuration
 * @returns {boolean}
 */
export function shouldTriggerLLM(l1Score, l2Score, config) {
  if (!config?.l3_llm?.enabled) return false;
  const threshold = config.l3_llm?.triggerThreshold ?? 20;
  // Trigger when L1+L2 signal is strong but not conclusive (= "close call" zone)
  // Or when L1 score is borderline
  const total = l1Score + l2Score;
  return total > threshold && total < 60; // Between 20-60 = ambiguous
}

export { LLM_PROVIDERS, ZERO_NITPICK_PROMPT };

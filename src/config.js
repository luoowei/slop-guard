/**
 * Configuration loader for slop-guard.
 *
 * Reads .slop-guard.yml from the repo root, merges with defaults.
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_CONFIG = {
  threshold: { warn: 30, block: 60 },
  layers: {
    l1_deterministic: true,
    l2_statistical: true,
    l3_llm: { enabled: false, provider: "anthropic", api_key_env: "SLOP_GUARD_LLM_KEY" }
  },
  ignore: { files: [], authors: [] },
  rules: {},
  actions: { on_warn: "label", on_block: "request_changes" },
};

let _configCache = null;

/**
 * Load merged config from .slop-guard.yml.
 * @returns {Object}
 */
export function loadConfig() {
  if (_configCache) return _configCache;
  const configPath = resolve(process.cwd(), ".slop-guard.yml");
  let userConfig = {};
  if (existsSync(configPath)) {
    try {
      userConfig = parseSimpleYaml(readFileSync(configPath, "utf-8"));
    } catch { /* use defaults */ }
  }
  _configCache = deepMerge(DEFAULT_CONFIG, userConfig);
  _configCache._source = existsSync(configPath) ? ".slop-guard.yml" : "defaults";
  return _configCache;
}

/**
 * Check if a file path should be ignored.
 */
export function shouldIgnoreFile(patterns, filePath) {
  if (!patterns || !filePath) return false;
  return patterns.some(p => {
    const regex = new RegExp("^" + p.replace(/\*\*/g, "___STARSTAR___").replace(/\*/g, "[^/]*").replace(/___STARSTAR___/g, ".*") + "$");
    return regex.test(filePath);
  });
}

/**
 * Check if an author should be ignored.
 */
export function shouldIgnoreAuthor(authors, author) {
  if (!authors || !author) return false;
  return authors.some(a => a.toLowerCase() === author.toLowerCase());
}

function parseSimpleYaml(text) {
  const result = {};
  const lines = text.split("\n");
  const stack = [{ obj: result, indent: -1 }];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const indent = line.search(/\S/);
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const key = trimmed.substring(0, colonIdx).trim();
    const rawValue = trimmed.substring(colonIdx + 1).trim();
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    if (rawValue === "" || rawValue === "{}") {
      parent[key] = rawValue === "{}" ? {} : {};
      stack.push({ obj: parent[key], indent });
    } else if (rawValue.startsWith("[")) {
      parent[key] = parseSimpleList(rawValue);
    } else {
      parent[key] = parseSimpleValue(rawValue);
    }
  }
  return result;
}

function parseSimpleList(str) { return str.replace(/^\[|\]$/g, "").split(",").map(s => s.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1")); }
function parseSimpleValue(str) {
  if (str === "true") return true;
  if (str === "false") return false;
  if (str === "null" || str === "~") return null;
  if (/^-?\d+(\.\d+)?$/.test(str)) return parseFloat(str);
  return str.replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
}
function deepMerge(base, override) {
  const result = Object.assign({}, base);
  for (const key of Object.keys(override)) {
    if (override[key] && typeof override[key] === "object" && !Array.isArray(override[key]) && base[key] && typeof base[key] === "object") {
      result[key] = deepMerge(base[key], override[key]);
    } else {
      result[key] = override[key];
    }
  }
  return result;
}

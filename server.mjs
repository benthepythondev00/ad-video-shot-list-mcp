#!/usr/bin/env node
// Ad Video Shot List MCP server: stdio JSON-RPC wrapper over the Meta Ad Video Shot-List Scraper Apify Actor
// and its RapidAPI listing. No dependencies; Node 18+ (uses built-in fetch).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "1.0.1";
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const NAME = "ad-video-shot-list-mcp";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(HERE, "tools.json"), "utf8"));
const SAMPLE = JSON.parse(fs.readFileSync(path.join(HERE, "examples", "sample-output.json"), "utf8"));
const TOOLS = CATALOGUE.tools;
const BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));
const PUBLIC_TOOLS = TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));

const APIFY_RUN_URL = "https://api.apify.com/v2/acts/benthepythondev~ad-video-shot-list-api/run-sync-get-dataset-items";
const RAPIDAPI_HOST = CATALOGUE.actor.rapidapi_host;
const RAPIDAPI_URL = `https://${RAPIDAPI_HOST}/`;
const USER_AGENT = `${NAME}/${VERSION}`;
const PAID_TOOLS = new Set(["generate_shot_list", "generate_script_skeleton"]);
const LINK_KEYS = ["apify_url", "rapidapi_url", "owned_page", "repo_url"];

const rateWindow = [];
let testNow = () => Date.now();
let testFetch = (...args) => fetch(...args);

export class ValidationError extends Error {}

export function setFetchForTests(fn) {
  testFetch = fn || ((...args) => fetch(...args));
}

export function setNowForTests(fn) {
  testNow = fn || (() => Date.now());
}

export function resetRateLimitForTests() {
  rateWindow.length = 0;
}

function envNumber(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function limits() {
  return {
    max_videos_per_call: CATALOGUE.limits.max_videos_per_call,
    wrapper_calls_per_minute: envNumber("SHOT_LIST_MCP_RATE_LIMIT", CATALOGUE.limits.wrapper_calls_per_minute, 1, 600),
    max_estimated_cost_usd: envNumber("SHOT_LIST_MCP_MAX_COST_USD", CATALOGUE.limits.max_estimated_cost_usd, 0, 100),
    upstream_timeout_seconds: envNumber("SHOT_LIST_MCP_TIMEOUT", CATALOGUE.limits.upstream_timeout_seconds, 30, 240),
    note: CATALOGUE.limits.note,
  };
}

export function logPath() {
  return process.env.SHOT_LIST_MCP_LOG || path.join(os.homedir(), ".ad-video-shot-list-mcp", "calls.jsonl");
}

function logCall(entry) {
  const target = logPath();
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.appendFileSync(target, `${JSON.stringify(entry)}\n`, "utf8");
  } catch {
    // Call logging is best effort and never fails a tool call.
  }
}

function links() {
  return Object.fromEntries(LINK_KEYS.map((key) => [key, CATALOGUE.actor[key]]));
}

function toolResult(data, isError = false) {
  const result = { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], isError };
  if (!isError && data && typeof data === "object") result.structuredContent = data;
  return result;
}

function provider() {
  if ((process.env.APIFY_TOKEN || "").trim()) return "apify";
  if ((process.env.RAPIDAPI_KEY || "").trim()) return "rapidapi";
  return "";
}

function providerToken(name) {
  return (process.env[name] || "").trim();
}

export function validateArguments(tool, args) {
  if (args === undefined || args === null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) throw new ValidationError("arguments must be a JSON object.");
  const schema = tool.inputSchema;
  const props = schema.properties || {};
  if (schema.additionalProperties === false) {
    const unknown = Object.keys(args).filter((key) => !Object.hasOwn(props, key)).sort();
    if (unknown.length) throw new ValidationError(`Unknown argument(s) for ${tool.name}: ${unknown.join(", ")}. Allowed: ${Object.keys(props).join(", ")}.`);
  }
  for (const name of schema.required || []) {
    if (args[name] === undefined || args[name] === null || args[name] === "") throw new ValidationError(`Missing required argument(s) for ${tool.name}: ${name}.`);
  }
  const clean = {};
  for (const [name, value] of Object.entries(args)) {
    const field = props[name];
    if (!field) continue;
    if (value === undefined) continue;
    const type = field.type;
    if (type === "string") {
      if (typeof value !== "string") throw new ValidationError(`${name} must be a string.`);
      if (field.minLength !== undefined && value.length < field.minLength) throw new ValidationError(`${name} must be at least ${field.minLength} characters.`);
      if (field.maxLength !== undefined && value.length > field.maxLength) throw new ValidationError(`${name} must be at most ${field.maxLength} characters.`);
      if (field.enum && !field.enum.includes(value)) throw new ValidationError(`${name} must be one of: ${field.enum.join(", ")}.`);
      if (field.pattern && !new RegExp(field.pattern).test(value)) throw new ValidationError(`${name} must match ${field.pattern}.`);
      clean[name] = value;
    } else if (type === "integer") {
      if (!Number.isInteger(value)) throw new ValidationError(`${name} must be an integer.`);
      if (field.minimum !== undefined && value < field.minimum) throw new ValidationError(`${name} must be >= ${field.minimum}.`);
      if (field.maximum !== undefined && value > field.maximum) throw new ValidationError(`${name} must be <= ${field.maximum}.`);
      clean[name] = value;
    } else if (type === "boolean") {
      if (typeof value !== "boolean") throw new ValidationError(`${name} must be true or false.`);
      clean[name] = value;
    } else if (type === "array") {
      if (!Array.isArray(value)) throw new ValidationError(`${name} must be an array.`);
      if (field.maxItems !== undefined && value.length > field.maxItems) throw new ValidationError(`${name} accepts at most ${field.maxItems} items.`);
      clean[name] = value;
    } else if (type === "object") {
      if (typeof value !== "object" || Array.isArray(value)) throw new ValidationError(`${name} must be an object.`);
      clean[name] = value;
    }
  }
  return clean;
}

export function estimateCost(toolName, args) {
  const videos = toolName === "generate_shot_list" ? args.max_videos ?? 1 : 1;
  const perVideo = CATALOGUE.pricing.apify.events["ad-shot-list"].usd.free + CATALOGUE.pricing.apify.events["script-rewrite"].usd.free;
  return Math.round(videos * perVideo * 100000) / 100000;
}

export function buildPayload(toolName, args) {
  const payload = {
    productBrief: args.product_brief,
    keyword: args.reference_keyword || "Nike",
    country: args.country || "US",
    activeStatus: args.active_status || "active",
    maxVideos: toolName === "generate_shot_list" ? args.max_videos ?? 1 : 1,
  };
  // RapidAPI rejects an explicit empty array for videoUrls; omit the arrays unless a reference is set.
  if (args.reference_video_url) payload.videoUrls = [args.reference_video_url];
  if (args.reference_page_id) payload.pageIds = [String(args.reference_page_id)];
  return payload;
}

function checkRateLimit() {
  const now = testNow();
  const windowMs = 60000;
  while (rateWindow.length && now - rateWindow[0] >= windowMs) rateWindow.shift();
  const limit = limits().wrapper_calls_per_minute;
  if (rateWindow.length >= limit) {
    return Math.max(1, Math.ceil((windowMs - (now - rateWindow[0])) / 1000));
  }
  rateWindow.push(now);
  return 0;
}

async function fetchJson(url, options) {
  const response = await testFetch(url, options);
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: response.status, data, text };
}

async function callApify(token, payload, timeoutSeconds) {
  const params = new URLSearchParams({ token, timeout: String(timeoutSeconds), memory: "512" });
  const response = await fetchJson(`${APIFY_RUN_URL}?${params}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": USER_AGENT },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutSeconds * 1000),
  });
  return { status: response.status, data: response.data, text: response.text };
}

async function callRapidApi(key, payload, timeoutSeconds) {
  const response = await fetchJson(RAPIDAPI_URL, {
    method: "POST",
    headers: {
      "x-rapidapi-key": key,
      "x-rapidapi-host": RAPIDAPI_HOST,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutSeconds * 1000),
  });
  return { status: response.status, data: response.data, text: response.text };
}

function rowMeta(row) {
  const keys = ["status", "ad_id", "ad_url", "page_id", "page_name", "video_duration_s", "hook_type", "hook_summary", "product_reveal_s", "pacing_cuts_per_10s", "latency_s", "error_code", "error_message", "analyzed_at"];
  return Object.fromEntries(keys.map((key) => [key, row[key] ?? null]));
}

function skeletonOf(row) {
  return (Array.isArray(row.rewritten_script) ? row.rewritten_script : []).map((item) => ({
    shot_number: item.shot_number,
    start_s: item.start_s,
    end_s: item.end_s,
    visual_direction: item.visual_direction,
    voiceover_line: item.voiceover_line,
    on_screen_text: item.on_screen_text,
    shot_job: item.shot_job,
  }));
}

function shapeResult(toolName, rows, usedProvider, cost) {
  const first = rows[0] || {};
  const data = {
    tool: toolName,
    provider: usedProvider,
    status: first.status ?? null,
    ad: rowMeta(first),
    estimated_cost_usd: cost,
    pricing: usedProvider === "apify" ? CATALOGUE.pricing.apify : CATALOGUE.pricing.rapidapi,
    limits: limits(),
    rows_returned: rows.length,
    analyzed_videos: rows.map((row) => ({
      status: row.status ?? null,
      ad_id: row.ad_id ?? null,
      page_name: row.page_name ?? null,
      video_duration_s: row.video_duration_s ?? null,
      hook_type: row.hook_type ?? null,
      shots_count: Array.isArray(row.shots) ? row.shots.length : 0,
      rewritten_script_count: Array.isArray(row.rewritten_script) ? row.rewritten_script.length : 0,
      error_code: row.error_code ?? null,
    })),
    rows,
  };
  if (toolName === "generate_shot_list") {
    data.shots = Array.isArray(first.shots) ? first.shots : [];
    data.rewritten_script = Array.isArray(first.rewritten_script) ? first.rewritten_script : [];
  } else {
    data.script_skeleton = skeletonOf(first);
    data.reference_shots = Array.isArray(first.shots) ? first.shots : [];
  }
  return data;
}

function sampleResult(args) {
  const kind = args.kind || "full";
  const data = {
    tool: "get_sample",
    no_key_required: true,
    source: { ...CATALOGUE.sample, ...CATALOGUE.actor },
    pricing: { apify: CATALOGUE.pricing.apify, rapidapi: CATALOGUE.pricing.rapidapi, checked_on: CATALOGUE.pricing.checked_on },
    limits: limits(),
    call_log: logPath(),
  };
  if (kind === "full" || kind === "shot_list") {
    data.status = SAMPLE.status;
    data.ad = rowMeta(SAMPLE);
    data.shots = SAMPLE.shots;
  }
  if (kind === "full" || kind === "script_skeleton") data.script_skeleton = skeletonOf(SAMPLE);
  if (kind === "full") data.row = SAMPLE;
  return toolResult(data);
}

export async function callTool(toolName, rawArgs) {
  const started = testNow();
  const tool = BY_NAME.get(toolName);
  if (!tool) {
    logCall({ ts: new Date().toISOString(), tool: toolName || "", ok: false, duration_ms: testNow() - started, error: "unknown_tool" });
    throw new ValidationError(`Unknown tool '${toolName}'. Allowed: ${[...BY_NAME.keys()].join(", ")}.`);
  }
  let args;
  try {
    args = validateArguments(tool, rawArgs);
  } catch (error) {
    logCall({ ts: new Date().toISOString(), tool: toolName, ok: false, duration_ms: testNow() - started, error: "invalid_arguments" });
    throw error;
  }
  if (!PAID_TOOLS.has(toolName)) {
    const result = sampleResult(args);
    logCall({ ts: new Date().toISOString(), tool: toolName, ok: !result.isError, provider: "sample", duration_ms: testNow() - started, rows: 1, kind: args.kind || "full" });
    return result;
  }
  const usedProvider = provider();
  const baseLog = { ts: new Date().toISOString(), tool: toolName, provider: usedProvider || "none" };
  if (!usedProvider) {
    const result = toolResult({
      error: "A paid tool needs an API key. Set APIFY_TOKEN (Apify API token) or RAPIDAPI_KEY (RapidAPI key) in the MCP server environment. get_sample works without a key.",
      links: links(),
      limits: limits(),
    }, true);
    logCall({ ...baseLog, ok: false, duration_ms: testNow() - started, error: "no_api_key" });
    return result;
  }
  const retryAfter = checkRateLimit();
  if (retryAfter) {
    const max = limits().wrapper_calls_per_minute;
    const result = toolResult({
      error: `Local rate limit reached: ${max} paid calls per minute. Try again in ${retryAfter} seconds.`,
      retry_after_seconds: retryAfter,
      limits: limits(),
      links: links(),
    }, true);
    logCall({ ...baseLog, ok: false, duration_ms: testNow() - started, error: "rate_limited" });
    return result;
  }
  const cost = estimateCost(toolName, args);
  const costCap = limits().max_estimated_cost_usd;
  if (cost > costCap) {
    const result = toolResult({
      error: `Estimated Free-plan cost $${cost.toFixed(5)} exceeds the local per-call cap $${costCap.toFixed(2)}. Reduce max_videos or raise SHOT_LIST_MCP_MAX_COST_USD.`,
      estimated_cost_usd: cost,
      limits: limits(),
      pricing: CATALOGUE.pricing,
      links: links(),
    }, true);
    logCall({ ...baseLog, ok: false, duration_ms: testNow() - started, error: "cost_cap", max_videos: args.max_videos ?? 1 });
    return result;
  }
  const payload = buildPayload(toolName, args);
  const timeoutSeconds = limits().upstream_timeout_seconds;
  let upstream;
  try {
    upstream = usedProvider === "apify"
      ? await callApify(providerToken("APIFY_TOKEN"), payload, timeoutSeconds)
      : await callRapidApi(providerToken("RAPIDAPI_KEY"), payload, timeoutSeconds);
  } catch (error) {
    const timedOut = error && (error.name === "TimeoutError" || error.name === "AbortError");
    const result = toolResult({
      error: timedOut ? `The upstream call did not finish within ${timeoutSeconds} seconds.` : "The upstream API request failed.",
      detail: error && error.name ? error.name : String(error).slice(0, 120),
      provider: usedProvider,
      retryable: true,
      links: links(),
    }, true);
    logCall({ ...baseLog, ok: false, duration_ms: testNow() - started, error: timedOut ? "timeout" : "upstream_error", max_videos: payload.maxVideos });
    return result;
  }
  if (upstream.status < 200 || upstream.status >= 300) {
    const detail = upstream.data && typeof upstream.data === "object"
      ? (upstream.data.error && (upstream.data.error.message || upstream.data.error)) || upstream.data.message || null
      : (upstream.text || "").slice(0, 300);
    const result = toolResult({
      error: "The upstream API returned an error status.",
      upstream_status: upstream.status,
      detail,
      provider: usedProvider,
      links: links(),
    }, true);
    logCall({ ...baseLog, ok: false, duration_ms: testNow() - started, error: `http_${upstream.status}`, max_videos: payload.maxVideos });
    return result;
  }
  if (!Array.isArray(upstream.data)) {
    const result = toolResult({
      error: "The upstream API did not return a JSON array of rows.",
      provider: usedProvider,
      links: links(),
    }, true);
    logCall({ ...baseLog, ok: false, duration_ms: testNow() - started, error: "unexpected_response", max_videos: payload.maxVideos });
    return result;
  }
  const rows = upstream.data;
  const okRows = rows.filter((row) => row && row.status === "ok");
  const data = shapeResult(toolName, rows, usedProvider, cost);
  const result = toolResult(data, okRows.length === 0);
  logCall({
    ...baseLog,
    ok: okRows.length > 0,
    duration_ms: testNow() - started,
    max_videos: payload.maxVideos,
    rows: rows.length,
    ad_ids: rows.map((row) => row && row.ad_id).filter(Boolean).slice(0, 5),
    error: okRows.length > 0 ? undefined : (rows[0] && rows[0].error_code) || "no_ok_row",
  });
  return result;
}

function answer(id, result = undefined, error = undefined) {
  return { jsonrpc: "2.0", id, ...(error ? { error } : { result }) };
}

export async function handle(message) {
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return answer(message && typeof message === "object" ? message.id ?? null : null, undefined, { code: -32600, message: "Invalid request" });
  }
  if (!Object.hasOwn(message, "id")) return null;
  const { id, method } = message;
  const params = message.params && typeof message.params === "object" ? message.params : {};
  if (method === "initialize") {
    const asked = params.protocolVersion;
    return answer(id, {
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: NAME, title: "Ad Video Shot List MCP Server", version: VERSION },
      instructions: "Three tools over Meta Ad Library video ads: generate_shot_list (video ad shot list from a product brief), generate_script_skeleton (UGC script skeleton from a product brief), and get_sample (saved real sample with no API key). Paid calls use APIFY_TOKEN or RAPIDAPI_KEY from the server environment. Prices and limits are returned by get_sample.",
    });
  }
  if (method === "ping") return answer(id, {});
  if (method === "tools/list") return answer(id, { tools: PUBLIC_TOOLS });
  if (method === "resources/list") return answer(id, { resources: [] });
  if (method === "prompts/list") return answer(id, { prompts: [] });
  if (method === "tools/call") {
    try {
      return answer(id, await callTool(params.name || "", params.arguments ?? {}));
    } catch (error) {
      if (error instanceof ValidationError) return answer(id, undefined, { code: -32602, message: error.message });
      return answer(id, undefined, { code: -32603, message: `Internal error: ${String(error).slice(0, 200)}` });
    }
  }
  return answer(id, undefined, { code: -32601, message: `Method not found: ${method}` });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--version") || args.includes("-V")) {
    process.stdout.write(`${NAME} ${VERSION}\n`);
    return 0;
  }
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(`Usage: node server.mjs\n\nStdio MCP server with tools: ${TOOLS.map((tool) => tool.name).join(", ")}.\nEnvironment: APIFY_TOKEN or RAPIDAPI_KEY for paid tools; SHOT_LIST_MCP_LOG for the call log path; SHOT_LIST_MCP_RATE_LIMIT; SHOT_LIST_MCP_MAX_COST_USD; SHOT_LIST_MCP_TIMEOUT.\n`);
    return 0;
  }
  let buffer = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let response;
      try {
        const message = JSON.parse(line);
        response = await handle(message);
      } catch {
        response = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } };
      }
      if (response) {
        process.stdout.write(`${JSON.stringify(response)}\n`);
      }
    }
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (error) => {
    process.stderr.write(`${String(error && error.stack ? error.stack : error)}\n`);
    process.exit(1);
  });
}

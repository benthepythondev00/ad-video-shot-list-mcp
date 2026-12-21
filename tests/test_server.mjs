import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  ValidationError,
  callTool,
  handle,
  resetRateLimitForTests,
  setFetchForTests,
  setNowForTests,
} from "../server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, "..", "server.mjs");
const SAMPLE = JSON.parse(fs.readFileSync(path.join(HERE, "..", "examples", "sample-output.json"), "utf8"));

function cleanEnv(values) {
  const keys = ["APIFY_TOKEN", "RAPIDAPI_KEY", "SHOT_LIST_MCP_LOG", "SHOT_LIST_MCP_RATE_LIMIT", "SHOT_LIST_MCP_MAX_COST_USD", "SHOT_LIST_MCP_TIMEOUT"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, values);
  return () => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
}

function tempLog() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-shot-mcp-"));
  return path.join(dir, "calls.jsonl");
}

function payload(result) {
  return result.structuredContent ?? JSON.parse(result.content[0].text);
}

function jsonResponse(status, payload) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return { status, text: async () => text };
}

test("initialize, tools/list and no-login get_sample work over stdio", async () => {
  const child = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH || "" }, stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { out += chunk; });
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0" } } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_sample", arguments: { kind: "shot_list" } } });
  child.stdin.end();
  const code = await new Promise((resolve) => child.on("exit", resolve));
  assert.equal(code, 0);
  const replies = out.trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(replies.length, 3);
  assert.equal(replies[0].result.serverInfo.name, "ad-video-shot-list-mcp");
  assert.equal(replies[0].result.capabilities.tools.listChanged, false);
  assert.deepEqual(replies[1].result.tools.map((tool) => tool.name), ["generate_shot_list", "generate_script_skeleton", "get_sample"]);
  assert.equal(replies[2].result.isError, false);
  const sample = payload(replies[2].result);
  assert.equal(sample.no_key_required, true);
  assert.equal(sample.shots.length, SAMPLE.shots.length);
  assert.equal(sample.ad.ad_id, "965234616610113");
});

test("get_sample returns the saved real row and both shaped views without a key", async () => {
  const restore = cleanEnv({ SHOT_LIST_MCP_LOG: tempLog() });
  try {
    const full = await callTool("get_sample", {});
    assert.equal(full.isError, false);
    const data = payload(full);
    assert.equal(data.source.run_id, "8bSZV9AZiEzgcnVVK");
    assert.equal(data.source.dataset_id, "BEFm5hQctAG635Zlq");
    assert.equal(data.row.shots.length, 14);
    assert.equal(data.row.rewritten_script.length, 14);
    assert.equal(data.shots.length, 14);
    assert.equal(data.script_skeleton.length, 14);
    assert.equal(data.pricing.apify.events["ad-shot-list"].usd.free, 0.04);
    assert.equal(data.limits.max_videos_per_call, 3);
    const script = await callTool("get_sample", { kind: "script_skeleton" });
    assert.equal(payload(script).script_skeleton[0].shot_job, "hook");
    assert.equal(payload(script).shots, undefined);
    assert.equal(script.isError, false);
  } finally {
    restore();
  }
});

test("argument validation rejects unknown arguments and out-of-range values", async () => {
  const restore = cleanEnv({ SHOT_LIST_MCP_LOG: tempLog() });
  try {
    await assert.rejects(() => callTool("generate_shot_list", {}), ValidationError);
    await assert.rejects(() => callTool("generate_shot_list", { product_brief: "x", extra: 1 }), /Unknown argument/);
    await assert.rejects(() => callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249.", max_videos: 4 }), /max_videos must be <= 3/);
    await assert.rejects(() => callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249.", country: "usa" }), /country must match/);
    await assert.rejects(() => callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249.", reference_page_id: "abc" }), /reference_page_id must match/);
    await assert.rejects(() => callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249.", geminiApiKey: "x" }), /Unknown argument/);
    await assert.rejects(() => callTool("missing_tool", {}), /Unknown tool/);
  } finally {
    restore();
  }
});

test("paid tool without a key returns a clear error and leaves get_sample usable", async () => {
  const log = tempLog();
  const restore = cleanEnv({ SHOT_LIST_MCP_LOG: log });
  try {
    const result = await callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249 with free shipping." });
    assert.equal(result.isError, true);
    assert.match(payload(result).error, /APIFY_TOKEN.*RAPIDAPI_KEY/);
    assert.match(payload(result).links.owned_page, /listingrail\.com/);
    const entry = JSON.parse(fs.readFileSync(log, "utf8").trim());
    assert.equal(entry.error, "no_api_key");
    assert.equal(JSON.stringify(entry).includes("Folding wall desk"), false);
  } finally {
    restore();
  }
});

test("generate_shot_list calls Apify run-sync with a bounded payload and logs the call", async () => {
  const log = tempLog();
  const restore = cleanEnv({ APIFY_TOKEN: "secret-apify-token", SHOT_LIST_MCP_LOG: log });
  let captured;
  setFetchForTests(async (url, options) => {
    captured = { url: String(url), options, body: JSON.parse(options.body) };
    return jsonResponse(201, [SAMPLE]);
  });
  try {
    const result = await callTool("generate_shot_list", {
      product_brief: "Folding wall desk for small apartments, $249 with free shipping.",
      reference_keyword: "standing desk",
      country: "GB",
      active_status: "all",
      max_videos: 2,
    });
    assert.equal(result.isError, false);
    const parsed = new URL(captured.url);
    assert.equal(parsed.pathname, "/v2/acts/benthepythondev~ad-video-shot-list-api/run-sync-get-dataset-items");
    assert.equal(parsed.searchParams.get("token"), "secret-apify-token");
    assert.equal(parsed.searchParams.get("memory"), "512");
    assert.equal(parsed.searchParams.get("timeout"), "150");
    assert.deepEqual(captured.body, {
      productBrief: "Folding wall desk for small apartments, $249 with free shipping.",
      keyword: "standing desk",
      country: "GB",
      activeStatus: "all",
      maxVideos: 2,
    });
    assert.equal("videoUrls" in captured.body, false);
    assert.equal("pageIds" in captured.body, false);
    const data = payload(result);
    assert.equal(data.provider, "apify");
    assert.equal(data.status, "ok");
    assert.equal(data.shots.length, 14);
    assert.equal(data.rewritten_script.length, 14);
    assert.equal(data.estimated_cost_usd, 0.12);
    assert.equal(data.analyzed_videos[0].ad_id, "965234616610113");
    const entries = fs.readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].tool, "generate_shot_list");
    assert.equal(entries[0].ok, true);
    assert.equal(entries[0].provider, "apify");
    assert.equal(entries[0].rows, 1);
    assert.equal(JSON.stringify(entries[0]).includes("secret-apify-token"), false);
    assert.equal(JSON.stringify(entries[0]).includes("Folding wall desk"), false);
  } finally {
    setFetchForTests(null);
    restore();
  }
});

test("generate_script_skeleton supports reference video URL and RapidAPI key", async () => {
  const log = tempLog();
  const restore = cleanEnv({ RAPIDAPI_KEY: "secret-rapidapi-key", SHOT_LIST_MCP_LOG: log });
  let captured;
  setFetchForTests(async (url, options) => {
    captured = { url: String(url), options, body: JSON.parse(options.body) };
    return jsonResponse(200, [SAMPLE]);
  });
  try {
    const result = await callTool("generate_script_skeleton", {
      product_brief: "Folding wall desk for small apartments, $249 with free shipping.",
      reference_video_url: "https://www.facebook.com/ads/library/?id=1475782647799186",
      reference_page_id: "15087023444",
    });
    assert.equal(result.isError, false);
    assert.equal(captured.url, "https://meta-ad-video-shot-list-scraper.p.rapidapi.com/");
    assert.equal(captured.options.headers["x-rapidapi-key"], "secret-rapidapi-key");
    assert.equal(captured.options.headers["x-rapidapi-host"], "meta-ad-video-shot-list-scraper.p.rapidapi.com");
    assert.deepEqual(captured.body.videoUrls, ["https://www.facebook.com/ads/library/?id=1475782647799186"]);
    assert.deepEqual(captured.body.pageIds, ["15087023444"]);
    assert.equal(captured.body.maxVideos, 1);
    const data = payload(result);
    assert.equal(data.provider, "rapidapi");
    assert.equal(data.script_skeleton.length, 14);
    assert.equal(data.script_skeleton[0].voiceover_line, "Stuck working in a tiny studio apartment?");
    assert.equal(data.estimated_cost_usd, 0.06);
    assert.equal(data.rewritten_script, undefined);
  } finally {
    setFetchForTests(null);
    restore();
  }
});

test("per-call cost cap and local rate limit stop runaway calls before the network", async () => {
  const restore = cleanEnv({ APIFY_TOKEN: "token", SHOT_LIST_MCP_MAX_COST_USD: "0.05", SHOT_LIST_MCP_LOG: tempLog() });
  let calls = 0;
  setFetchForTests(async () => { calls += 1; return jsonResponse(201, [SAMPLE]); });
  try {
    const capped = await callTool("generate_script_skeleton", { product_brief: "Folding wall desk for small apartments, $249." });
    assert.equal(capped.isError, true);
    assert.equal(payload(capped).limits.max_estimated_cost_usd, 0.05);
    assert.equal(calls, 0);
  } finally {
    setFetchForTests(null);
    restore();
  }
  const restore2 = cleanEnv({ APIFY_TOKEN: "token", SHOT_LIST_MCP_RATE_LIMIT: "1", SHOT_LIST_MCP_LOG: tempLog() });
  resetRateLimitForTests();
  const fixed = 1_800_000_000_000;
  setNowForTests(() => fixed);
  calls = 0;
  setFetchForTests(async () => { calls += 1; return jsonResponse(201, [SAMPLE]); });
  try {
    const first = await callTool("generate_script_skeleton", { product_brief: "Folding wall desk for small apartments, $249." });
    const second = await callTool("generate_script_skeleton", { product_brief: "Folding wall desk for small apartments, $249." });
    assert.equal(first.isError, false);
    assert.equal(second.isError, true);
    assert.equal(payload(second).retry_after_seconds, 60);
    assert.equal(calls, 1);
  } finally {
    setFetchForTests(null);
    setNowForTests(null);
    resetRateLimitForTests();
    restore2();
  }
});

test("upstream failure rows and HTTP errors surface as MCP errors without leaking the token", async () => {
  const restore = cleanEnv({ APIFY_TOKEN: "leak-me-not", SHOT_LIST_MCP_LOG: tempLog() });
  try {
    setFetchForTests(async () => jsonResponse(201, [{ ...SAMPLE, status: "error", charged: false, error_code: "video_unavailable", error_message: "expired link" }]));
    const rowError = await callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249." });
    assert.equal(rowError.isError, true);
    assert.equal(payload(rowError).status, "error");
    assert.equal(payload(rowError).rows[0].charged, false);
    setFetchForTests(async () => jsonResponse(429, { error: { type: "rate-limit-exceeded", message: "slow down" } }));
    const httpError = await callTool("generate_shot_list", { product_brief: "Folding wall desk for small apartments, $249." });
    assert.equal(httpError.isError, true);
    assert.equal(payload(httpError).upstream_status, 429);
    const text = JSON.stringify(httpError);
    assert.equal(text.includes("leak-me-not"), false);
  } finally {
    setFetchForTests(null);
    restore();
  }
});

test("unknown JSON-RPC methods and malformed tool calls return proper errors", async () => {
  const restore = cleanEnv({ SHOT_LIST_MCP_LOG: tempLog() });
  try {
    const missing = await handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_sample", arguments: { kind: "bogus" } } });
    assert.equal(missing.error.code, -32602);
    const notification = await handle({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(notification, null);
    const badMethod = await handle({ jsonrpc: "2.0", id: 2, method: "nope", params: {} });
    assert.equal(badMethod.error.code, -32601);
    const badRequest = await handle({ id: 3 });
    assert.equal(badRequest.error.code, -32600);
  } finally {
    restore();
  }
});

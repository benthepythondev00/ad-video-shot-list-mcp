# Ad Video Shot List MCP Server

[![Apify Actor](https://img.shields.io/badge/Apify-ad--video--shot--list--api-1a1916)](https://apify.com/benthepythondev/ad-video-shot-list-api)
[![RapidAPI](https://img.shields.io/badge/RapidAPI-meta--ad--video--shot--list--scraper-0055DA)](https://rapidapi.com/benthepythondev0/api/meta-ad-video-shot-list-scraper)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.benthepythondev00%2Fad--video--shot--list-2f6f4f)](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.benthepythondev00%2Fad-video-shot-list/versions/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-amber)](LICENSE)
[![Listingrail guide](https://img.shields.io/badge/guide-listingrail.com%2Ftools%2Fad--video--shot--list-1a1916)](https://listingrail.com/tools/ad-video-shot-list/)

Give Claude, Cursor, VS Code or any MCP client three tools over public Meta Ad Library video ads: a timed video ad shot list from a product brief, a UGC script skeleton from a product brief, and a real sample output that needs no API key.

The server is a single dependency-free Node.js file. Paid calls go to the live [Meta Ad Video Shot-List Scraper Actor](https://apify.com/benthepythondev/ad-video-shot-list-api) on Apify or its [RapidAPI listing](https://rapidapi.com/benthepythondev0/api/meta-ad-video-shot-list-scraper), using `APIFY_TOKEN` or `RAPIDAPI_KEY` from the environment.

## Tools

| Tool | What it returns | Cost | Key |
|---|---|---|---|
| `generate_shot_list` | Video ad shot list from a product brief. Analyzes 1 to 3 public reference videos by Meta Ad Library keyword, Ad Library URL, Meta Page ID or direct MP4, MOV or WebM URL. Returns `shots` with `start_s`, `end_s`, `visual_beat`, `voiceover`, `on_screen_text` and `shot_job`, plus `hook_type`, `hook_summary`, `product_reveal_s`, `pacing_cuts_per_10s` and `rewritten_script` for the brief. | Free Apify plan: $0.04 per analyzed video plus $0.02 script rewrite, $0 on failed videos. 3 videos max per call. | `APIFY_TOKEN` or `RAPIDAPI_KEY` |
| `generate_script_skeleton` | UGC script skeleton from a product brief. Analyzes one reference video and returns `script_skeleton` with `visual_direction`, `voiceover_line`, `on_screen_text`, `shot_job`, `start_s` and `end_s`. No competitor brand names or copied ad copy. | Free Apify plan: $0.06 for one video ($0.04 plus $0.02), $0 on a failed video. | `APIFY_TOKEN` or `RAPIDAPI_KEY` |
| `get_sample` | Saved real sample output from Apify run `8bSZV9AZiEzgcnVVK` (dataset `BEFm5hQctAG635Zlq`, build 1.0.7, 21 December 2026): 14 shots and 14 script skeleton entries, with pricing and limits. `kind` selects `full`, `shot_list` or `script_skeleton`. | Free | None |

## What a real call returns

The saved sample is one `ok` row from run `8bSZV9AZiEzgcnVVK` (dataset `BEFm5hQctAG635Zlq`), ad `965234616610113` (Fit2Run, The Runner's Superstore), 22.5 seconds, `hook_type: "pattern_interrupt"`, `pacing_cuts_per_10s: 6.22`, 14 reference shots and 14 rewritten script entries for a folding wall desk brief:

```json
{
  "status": "ok",
  "ad_id": "965234616610113",
  "page_name": "Fit2Run, The Runner's Superstore",
  "video_duration_s": 22.5,
  "hook_type": "pattern_interrupt",
  "pacing_cuts_per_10s": 6.22,
  "shots": [
    {
      "shot_number": 1,
      "start_s": 0,
      "end_s": 1,
      "visual_beat": "Close up of a runner tying his shoes in a park.",
      "voiceover": "",
      "on_screen_text": "",
      "shot_job": "hook"
    }
  ],
  "rewritten_script": [
    {
      "shot_number": 1,
      "start_s": 0,
      "end_s": 1,
      "visual_direction": "Close up of hands closing a cluttered laptop on a cramped tiny table.",
      "voiceover_line": "Stuck working in a tiny studio apartment?",
      "on_screen_text": "Tiny studio apartment?",
      "shot_job": "hook"
    }
  ]
}
```

The full 14-shot row is in [examples/sample-output.json](examples/sample-output.json) and the input that produced it is in [examples/sample-input.json](examples/sample-input.json). The same row imports directly into the free [Listingrail video ad shot list editor](https://listingrail.com/tools/ad-video-shot-list/).

## Install

Requirements: Node.js 18 or newer. There are no npm dependencies to install.

```bash
git clone https://github.com/benthepythondev00/ad-video-shot-list-mcp.git
cd ad-video-shot-list-mcp
node server.mjs --version
```

Create an Apify API token at [console.apify.com/settings/integrations](https://console.apify.com/settings/integrations), or use a RapidAPI key with an active plan on the [RapidAPI listing](https://rapidapi.com/benthepythondev0/api/meta-ad-video-shot-list-scraper).

Claude Desktop, Cursor and VS Code (`mcp.json`):

```json
{
  "mcpServers": {
    "ad-video-shot-list": {
      "command": "node",
      "args": ["/absolute/path/to/ad-video-shot-list-mcp/server.mjs"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

Set `RAPIDAPI_KEY` instead of `APIFY_TOKEN` to call the RapidAPI listing. If both are set, `APIFY_TOKEN` is used.

Claude Code:

```bash
claude mcp add ad-video-shot-list \
  --env APIFY_TOKEN=YOUR_APIFY_TOKEN \
  -- node /absolute/path/to/ad-video-shot-list-mcp/server.mjs
```

Claude Desktop can also install the bundled release `ad-video-shot-list-mcp.mcpb` from the [Releases page](https://github.com/benthepythondev00/ad-video-shot-list-mcp/releases). The bundle asks for your Apify token or RapidAPI key in the install dialog.

A copy-paste file for Cursor and Claude Desktop is in [mcp.json](mcp.json). `get_sample` works before you add a key, so you can verify the connection first.

## Pricing and rate limits

### Apify (pay per event)

Event prices from the published schedule starting `2026-12-22T11:50:57Z` on the [Actor pricing page](https://apify.com/benthepythondev/ad-video-shot-list-api/pricing):

| Event | Free / Bronze | Silver | Gold and above | Charged when |
|---|---|---|---|---|
| `ad-shot-list` | $0.040 per video | $0.035 per video | $0.030 per video | A video returns a validated shot list |
| `script-rewrite` | +$0.020 per video | +$0.018 per video | +$0.015 per video | `productBrief` is supplied and `rewritten_script` returns |
| `extra-video-minute` | +$0.010 per minute | +$0.010 per minute | +$0.010 per minute | Each started minute over 120 seconds |

Failed, expired or private videos return `status: "error"` and `charged: false` ($0.00). If the upstream analysis service is temporarily rate limited, the row carries `status: "error"`, `error_code: "analysis_temporarily_unavailable"` and `charged: false`; retry later. The Apify Store pricing page is authoritative and a previously scheduled legacy entry applied before `2026-12-22T11:50:57Z`.

### RapidAPI (monthly plans)

Plans read from the live RapidAPI Studio listing on 21 December 2026:

| Plan | Price | Requests per month | Limit | Overage | Rate limit |
|---|---|---|---|---|---|
| BASIC | $0 | 10 | hard | none | 1 request/second |
| PRO | $4.99 | 254 | soft | $0.01965 per request | 2 requests/second |
| ULTRA | $29.99 | 1,528 | soft | $0.01963 per request | 3 requests/second |
| MEGA | $99.99 | 5,094 | soft | $0.01963 per request | 3 requests/second |

### This server's guardrails

- `max_videos` is 1 to 3 on `generate_shot_list` (default 1). `generate_script_skeleton` always analyzes one reference video. Free Apify accounts are capped at 3 videos per run unless a BYOK `geminiApiKey` is supplied; this server does not expose `geminiApiKey` or `proxyConfiguration`.
- 12 paid calls per minute per server process (`SHOT_LIST_MCP_RATE_LIMIT`).
- Estimated Free-plan cost cap of $0.25 per call (`SHOT_LIST_MCP_MAX_COST_USD`). One video costs $0.06 estimated; three videos cost $0.18 estimated.
- 150 second upstream timeout (`SHOT_LIST_MCP_TIMEOUT`).
- `get_sample` is free and is not counted against the paid-call limit.

## Call logging

Every `tools/call` appends one JSON line to `~/.ad-video-shot-list-mcp/calls.jsonl` (override with `SHOT_LIST_MCP_LOG`). Each line records `ts`, `tool`, `ok`, `duration_ms`, `provider`, `rows` and, for paid calls, `max_videos`, `ad_ids` and `error`. The log never stores your API key or product brief. `get_sample` returns the active `call_log` path.

| Variable | Default | Purpose |
|---|---|---|
| `APIFY_TOKEN` | empty | Apify API token for paid tools |
| `RAPIDAPI_KEY` | empty | RapidAPI key used when `APIFY_TOKEN` is empty |
| `SHOT_LIST_MCP_LOG` | `~/.ad-video-shot-list-mcp/calls.jsonl` | Local call log path |
| `SHOT_LIST_MCP_RATE_LIMIT` | `12` | Paid calls allowed per minute per process |
| `SHOT_LIST_MCP_MAX_COST_USD` | `0.25` | Maximum estimated Free-plan cost per call |
| `SHOT_LIST_MCP_TIMEOUT` | `150` | Upstream request timeout in seconds, 30 to 240 |

## Prompts to try

- "Use generate_shot_list with this product brief: a folding wall-mounted desk for small apartments, $249 with free shipping. Use the reference keyword 'standing desk'."
- "Use generate_script_skeleton for an electrolyte hydration stick for endurance runners, zero sugar, 1000mg sodium, 30-day money-back guarantee."
- "Call get_sample first and show me the field names and one shot before I spend anything."

## FAQ

### What does generate_shot_list return?

One JSON object with `ad` metadata (`ad_id`, `ad_url`, `page_name`, `video_duration_s`, `hook_type`, `hook_summary`, `product_reveal_s`, `pacing_cuts_per_10s`), the reference `shots` array (`shot_number`, `start_s`, `end_s`, `visual_beat`, `voiceover`, `on_screen_text`, `shot_job`), the `rewritten_script` array for your product brief and the full raw `rows`. With `max_videos` above 1, `analyzed_videos` summarizes every row and `rows` holds them all.

### What does generate_script_skeleton return?

A `script_skeleton` array with one entry per shot: `shot_number`, `start_s`, `end_s`, `visual_direction`, `voiceover_line`, `on_screen_text` and `shot_job`. It uses one public reference video for pacing and returns an original script for your product brief.

### Do I need an Apify or RapidAPI key?

Yes for `generate_shot_list` and `generate_script_skeleton`. Set `APIFY_TOKEN` or `RAPIDAPI_KEY` in the server environment. `get_sample` needs no key and makes no network request.

### How much does one call cost?

On the Apify Free plan, one analyzed video with a product brief is $0.06 (ad-shot-list $0.04 plus script-rewrite $0.02). A failed or expired video is $0.00. Three videos in one `generate_shot_list` call cost at most $0.18 on the Free plan. RapidAPI plans are billed monthly with overage on PRO, ULTRA and MEGA. Check the live pricing page before a paid run.

### Which reference sources can I use?

A public Meta Ad Library search keyword (default `Nike`), a public Meta Ad Library URL, a numeric Meta advertiser Page ID, or a direct MP4, MOV or WebM URL you have permission to use. A reference video URL takes precedence over a page ID, which takes precedence over the keyword.

### Does the server keep my product brief?

No. The brief goes to Apify or RapidAPI for the call and is written to the local call log only as a row count and ad IDs, never as text. The Actor streams videos transiently and deletes them after extracting JSON.

### Is this affiliated with Meta or the creators of the ads it analyzes?

No. It reads public Meta Ad Library data and public video URLs. It does not copy competitor brand names or ad copy into the rewritten script, and you are responsible for the rights to any video URL you supply.

## Other surfaces

- [Listingrail shot list editor](https://listingrail.com/tools/ad-video-shot-list/) and its [Markdown guide](https://listingrail.com/tools/ad-video-shot-list.md)
- [Apify Actor](https://apify.com/benthepythondev/ad-video-shot-list-api) and [Markdown mirror](https://apify.com/benthepythondev/ad-video-shot-list-api.md)
- [RapidAPI listing](https://rapidapi.com/benthepythondev0/api/meta-ad-video-shot-list-scraper)
- [Glama server page](https://glama.ai/mcp/servers/benthepythondev00/ad-video-shot-list-mcp)
- [Official MCP Registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.benthepythondev00%2Fad-video-shot-list/versions/latest)
- [llms.txt package for the Actor](https://github.com/benthepythondev00/ad-video-shot-list-api-llms) and [n8n workflow](https://github.com/benthepythondev00/ad-video-shot-list-api-n8n-workflow)
- [MIT developer kit](https://github.com/benthepythondev00/oss-ad-video-shot-list-api)

## License

MIT. See [LICENSE](LICENSE). This is an independent product and is not affiliated with or endorsed by Meta, Instagram, TikTok or any advertiser whose public ad appears in the Meta Ad Library.

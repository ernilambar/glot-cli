import type { UsageInfo } from "../ai-client.ts";
import type { GlotConfig } from "../config.ts";
import { VERSION } from "../config.ts";
import { deps } from "../deps.ts";

// Summary mirrors GET /api/v1/info in `glot serve` (apiServer.ts) plus the
// local paths that endpoint cannot see from a request: dataDir, configPath,
// apiKey presence (never the key itself), and the full endpoint URL (userinfo
// query stripped, since those may carry credentials or deployment detail).
export interface InfoSummary {
  version: string;
  endpointUrl: string;
  modelId: string;
  apiKeySet: boolean;
  lang: string;
  dataDir: string;
  configPath: string;
  configFileFound: boolean;
  maxStrings: number;
  batchSize: number;
  concurrency: number;
  requestTimeout: number;
  batchDelay: number;
}

export type InfoAI =
  | { ok: true; latencyMs: number; usage: UsageInfo | null }
  | { ok: false; error: Error }
  | { skipped: string };

export interface InfoResult {
  summary: InfoSummary;
  ai: InfoAI;
}

// Local-only details the info summary adds to the config: where config.toml
// was looked for and whether it exists. The API endpoint cannot see these.
export interface InfoOptions {
  configPath?: string;
  configFileFound?: boolean;
}

// Like apiServer's endpointHost, but keeps scheme and path: drop only
// userinfo (u:p@) and the query string, which may carry an API key.
export function sanitizeEndpoint(endpointUrl: string): string {
  if (endpointUrl === "") {
    return "";
  }
  let url: URL;
  try {
    url = new URL(endpointUrl);
  } catch {
    return endpointUrl;
  }
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function summarize(config: GlotConfig, options: InfoOptions): InfoSummary {
  return {
    version: VERSION,
    endpointUrl: sanitizeEndpoint(config.endpointUrl),
    modelId: config.modelId,
    apiKeySet: config.apiKey !== "",
    lang: config.lang,
    dataDir: config.dataDir,
    configPath: options.configPath ?? "",
    configFileFound: options.configFileFound ?? false,
    maxStrings: config.maxStrings,
    batchSize: config.batchSize,
    concurrency: config.concurrency,
    requestTimeout: config.requestTimeout,
    batchDelay: config.batchDelay,
  };
}

// Always runs exactly one live AI request (unless endpoint/model is unset):
// same deps.callAI path as translate, so headers, session, timeout, 429
// retries and error mapping are identical. temperature 0, no max_tokens;
// the reply text is discarded, only latency and usage are reported.
export async function runInfo(config: GlotConfig, options: InfoOptions = {}): Promise<InfoResult> {
  const summary = summarize(config, options);

  const missing = config.endpointUrl === "" ? "GLOT_ENDPOINT_URL" : config.modelId === "" ? "GLOT_MODEL_ID" : "";
  if (missing !== "") {
    return { summary, ai: { skipped: `${missing} not set` } };
  }

  const started = performance.now();
  try {
    const result = await deps.callAI(config, "Reply with OK", "", 0);
    return { summary, ai: { ok: true, latencyMs: performance.now() - started, usage: result.usage } };
  } catch (err) {
    return { summary, ai: { ok: false, error: err instanceof Error ? err : new Error(String(err)) } };
  }
}

import type { Express, Request, Response } from "express";
import express from "express";

/**
 * A small allowlisted proxy for external block-explorer APIs that don't
 * reliably support being called directly from a browser (CORS). Started
 * out Blockscout-only (EVM history); now also covers Blockstream's esplora
 * API for Bitcoin (balance, UTXOs, fee estimates, and broadcasting a signed
 * transaction) for the same reason - the failure mode without this proxy is
 * a silently swallowed request that just looks like "nothing happened",
 * not a clear error.
 *
 * Route name kept as /api/blockscout-proxy for backwards compatibility with
 * existing client calls (txIndexer.ts) even though it now covers more than
 * just Blockscout.
 */
const ALLOWED_HOSTS = new Set([
  "bsc.blockscout.com",
  "eth.blockscout.com",
  "blockstream.info",
  "thornode.ninerealms.com",
  "midgard.ninerealms.com",
]);

function checkUrl(target: string): URL | null {
  try {
    const parsed = new URL(target);
    if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function registerBlockscoutProxyRoute(app: Express) {
  app.get("/api/blockscout-proxy", async (req: Request, res: Response) => {
    const target = typeof req.query.url === "string" ? req.query.url : "";
    const parsed = checkUrl(target);
    if (!parsed) {
      res.status(400).json({ error: "Invalid or disallowed url" });
      return;
    }

    try {
      const upstream = await fetch(parsed.toString(), { signal: AbortSignal.timeout(8000) });
      const body = await upstream.text();
      // Esplora's plain-text endpoints (fee-estimates etc) are still JSON in
      // body even without the header always being set - forward as-is.
      res.status(upstream.status).type(upstream.headers.get("content-type") ?? "application/json").send(body);
    } catch {
      res.status(502).json({ error: "Upstream fetch failed" });
    }
  });

  /** Used for broadcasting a signed Bitcoin transaction (esplora's POST /tx expects raw hex as the body). */
  app.post("/api/blockscout-proxy", express.text({ type: "*/*" }), async (req: Request, res: Response) => {
    const target = typeof req.query.url === "string" ? req.query.url : "";
    const parsed = checkUrl(target);
    if (!parsed) {
      res.status(400).json({ error: "Invalid or disallowed url" });
      return;
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        method: "POST",
        body: req.body,
        headers: { "Content-Type": "text/plain" },
        signal: AbortSignal.timeout(15000),
      });
      const body = await upstream.text();
      res.status(upstream.status).type("text/plain").send(body);
    } catch {
      res.status(502).json({ error: "Upstream broadcast failed" });
    }
  });
}

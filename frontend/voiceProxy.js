// Node only. Never forward browser credentials or sign caller-supplied URLs.
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { HttpRequest } from "@smithy/protocol-http";
import { SignatureV4 } from "@smithy/signature-v4";
import { Sha256 } from "@aws-crypto/sha256-js";

const host = "0e5mwye2ai.execute-api.ap-south-1.amazonaws.com";
const signer = new SignatureV4({
  credentials: defaultProvider(), service: "execute-api", region: "ap-south-1", sha256: Sha256,
});
const routes = new Set(["/api/voice/collect", "/api/voice/speak"]);

export async function voiceProxy(req, res, next) {
  const fail = (status) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Voice request failed", status }));
  };
  if (!routes.has(req.url)) return next ? next() : fail(404);
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return fail(405);
  // Only accept loopback connections. Production reverse proxies must authenticate users.
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) ||
      req.headers["x-savegap-voice"] !== "1" ||
      (req.headers.origin && !["http://" + req.headers.host, "https://" + req.headers.host].includes(req.headers.origin)))
    return fail(403);
  if (!req.headers["content-type"]?.startsWith("application/json")) return fail(415);
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 2850000) return fail(413);
      chunks.push(chunk);
    }
    const input = JSON.parse(Buffer.concat(chunks).toString());
    if (!["en-IN", "hi-IN"].includes(input?.language)) return fail(400);
    const { language, ...rest } = input;
    const speak = req.url.endsWith("/speak");
    const path = req.url.slice(4);
    const body = JSON.stringify(speak ? rest : input);
    const query = speak ? { language } : {};
    const request = await signer.sign(new HttpRequest({
      hostname: host, path, query, method: "POST", body,
      headers: { host, "content-type": "application/json" },
    }));
    const url = "https://" + host + path + (speak ? "?language=" + language : "");
    const response = await fetch(url, {
      method: "POST", headers: request.headers, body, redirect: "error", signal: AbortSignal.timeout(32000),
    });
    if (!response.ok) return fail(response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status, { "content-type": speak ? "audio/mpeg" : "application/json" });
    res.end(bytes);
  } catch (err) {
    if (err instanceof SyntaxError) return fail(400);
    console.error("Voice proxy:", err.name, err.cause?.code || "");
    fail(502);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer(voiceProxy).listen(8787, "127.0.0.1");
}

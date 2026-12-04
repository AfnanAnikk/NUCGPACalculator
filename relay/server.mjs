import http from "node:http";

const PORT = Number(process.env.PORT || 4000);
const UPSTREAM_URL =
  process.env.UPSTREAM_NU_URL || "http://result.nu.ac.bd/result_show.php";
const RELAY_SECRET = process.env.RELAY_SECRET || "";
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 15000);

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method !== "POST") {
    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Method Not Allowed" }));
    return;
  }

  if (RELAY_SECRET && req.headers["x-relay-secret"] !== RELAY_SECRET) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }

  try {
    const body = await readBody(req);
    const upstreamOrigin = new URL(UPSTREAM_URL).origin;

    const upstream = await fetch(UPSTREAM_URL, {
      method: "POST",
      headers: {
        "Content-Type":
          req.headers["content-type"] || "application/x-www-form-urlencoded",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Origin: upstreamOrigin,
        Referer: `${upstreamOrigin}/`,
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const html = await upstream.text();
    const headers = {
      "Content-Type": upstream.headers.get("content-type") || "text/html; charset=utf-8",
    };
    const location = upstream.headers.get("location");
    if (location) {
      headers.Location = location;
    }

    res.writeHead(upstream.status, headers);
    res.end(html);
  } catch (err) {
    console.error("[nu-relay] Upstream error:", err);
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Upstream NU server unreachable" }));
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[nu-relay] Listening on http://0.0.0.0:${PORT}`);
});

/**
 * Direct smoke test of lib/jobs/callback.ts's deliverJobCallback, run outside
 * the HTTP route — the route's own SSRF guard (lib/publish/url-safety.ts)
 * rejects a localhost callback_url before a job is ever created, so this is
 * the only way to exercise the actual webhook-delivery fetch against a real
 * server, the same "test the real function directly" shape gutenberg.ts and
 * ghost.ts's JWT signing got in the Direction A/C verification passes.
 *
 *   node scripts/smoke-test-job-callback.mjs
 */
import http from "node:http";
import { deliverJobCallback } from "../lib/jobs/callback.ts";

let received = null;
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    received = { headers: req.headers, body: JSON.parse(body) };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// 1. Successful delivery: completed job.
await deliverJobCallback(`http://127.0.0.1:${port}/hook`, {
  id: "job-1",
  status: "completed",
  result: { markdown: "# Title\n\nbody", title: "Title", wordCount: 2, readingTimeMinutes: 1 },
});
check(
  "completed payload delivered with content-type json and matching body",
  received?.headers["content-type"] === "application/json" &&
    received?.body?.id === "job-1" &&
    received?.body?.status === "completed" &&
    received?.body?.result?.title === "Title",
  JSON.stringify(received),
);

// 2. Failed job's error shape round-trips too.
received = null;
await deliverJobCallback(`http://127.0.0.1:${port}/hook`, {
  id: "job-2",
  status: "failed",
  error: { code: "generation_failed", message: "The model failed to produce an article." },
});
check(
  "failed payload delivered with error shape intact",
  received?.body?.id === "job-2" &&
    received?.body?.status === "failed" &&
    received?.body?.error?.code === "generation_failed",
  JSON.stringify(received),
);

// 3. null callback_url is a silent no-op (no fetch attempted, no throw).
received = null;
await deliverJobCallback(null, { id: "job-3", status: "completed" });
check("null callback_url is a no-op", received === null);

// 4. Delivery to a closed port doesn't throw (fire-and-log, per the file's own comment).
let threw = false;
try {
  await deliverJobCallback("http://127.0.0.1:1/hook", { id: "job-4", status: "completed" });
} catch {
  threw = true;
}
check("unreachable callback_url is swallowed, not thrown", threw === false);

// A brief pause before closing: on Windows, node's fetch/undici can still be
// tearing down the previous request's handle, and closing the server mid-teardown
// crashes with a libuv assertion. Not app code — this script's own cleanup only.
await new Promise((r) => setTimeout(r, 200));
server.close();
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);

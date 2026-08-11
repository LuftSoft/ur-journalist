// Sums the bytes of every <script src> a route pulls, so "First Load JS" is
// measured rather than guessed.
const base = process.argv[2] ?? "http://127.0.0.1:3100";
const routes = process.argv.slice(3);

for (const route of routes) {
  const html = await fetch(base + route).then((r) => r.text());
  const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const unique = [...new Set(srcs)];

  let total = 0;
  for (const src of unique) {
    const url = src.startsWith("http") ? src : base + src;
    const buf = await fetch(url).then((r) => r.arrayBuffer());
    total += buf.byteLength;
  }
  console.log(
    `${route.padEnd(8)} ${unique.length} scripts  ${(total / 1024).toFixed(1)} KB uncompressed`,
  );
}

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next dev serves its chunks same-origin only. Without this, opening the dev
  // server on anything other than "localhost" (127.0.0.1, a LAN IP for phone
  // testing) blocks the chunks and the page renders but never hydrates.
  allowedDevOrigins: ["127.0.0.1", "172.19.0.109"],
};

export default nextConfig;

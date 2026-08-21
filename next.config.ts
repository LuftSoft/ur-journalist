import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // Next dev serves its chunks same-origin only. Without this, opening the dev
  // server on anything other than "localhost" (127.0.0.1, a LAN IP for phone
  // testing) blocks the chunks and the page renders but never hydrates.
  allowedDevOrigins: ["127.0.0.1", "172.19.0.109"],
};

// Wires app/layout.tsx's getMessages()/NextIntlClientProvider and every
// useTranslations()/getTranslations() call to i18n/request.ts. No routing
// config here on purpose — see i18n/request.ts's own comment.
const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

export default withNextIntl(nextConfig);

import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Nothing under /api is useful to a crawler, and /auth/callback is a
        // one-time code exchange that must never be fetched by a bot.
        disallow: ["/api/", "/auth/"],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}

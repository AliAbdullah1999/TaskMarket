import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/email";

/** Search engines may index public pages only; signed-in areas and worker profiles are excluded. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/how-it-works", "/employers", "/workers", "/about", "/pricing", "/faq", "/contact", "/terms", "/privacy"],
      disallow: ["/admin", "/account", "/billing", "/dashboard", "/candidates", "/contacts", "/profile", "/api", "/reset-password", "/verify-email"],
    },
    sitemap: appUrl("/sitemap.xml"),
  };
}

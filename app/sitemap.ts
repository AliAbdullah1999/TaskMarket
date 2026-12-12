import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/email";

/** The public pages. Worker profiles are never public, so nothing else is listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: appUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: appUrl("/how-it-works"), changeFrequency: "monthly", priority: 0.8 },
    { url: appUrl("/employers"), changeFrequency: "monthly", priority: 0.8 },
    { url: appUrl("/workers"), changeFrequency: "monthly", priority: 0.8 },
    { url: appUrl("/about"), changeFrequency: "monthly", priority: 0.6 },
    { url: appUrl("/pricing"), changeFrequency: "monthly", priority: 0.6 },
    { url: appUrl("/faq"), changeFrequency: "monthly", priority: 0.5 },
    { url: appUrl("/contact"), changeFrequency: "yearly", priority: 0.4 },
    { url: appUrl("/terms"), changeFrequency: "yearly", priority: 0.2 },
    { url: appUrl("/privacy"), changeFrequency: "yearly", priority: 0.2 },
  ];
}

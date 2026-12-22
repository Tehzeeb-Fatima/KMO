import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // "/s/" and "/t/": dropshippers' private store and tracking pages
      disallow: ["/account", "/cart", "/checkout", "/order-confirmation", "/s/", "/t/"],
    },
    sitemap: "https://karachimartonline.com/sitemap.xml",
  };
}

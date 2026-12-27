import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Karachi Mart Online",
    short_name: "Karachi Mart",
    description: "Online shopping in Pakistan from verified vendors, with cash on delivery.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    lang: "en-PK",
    dir: "ltr",
    categories: ["shopping", "lifestyle"],
    background_color: "#ffffff",
    theme_color: "#4a2266",
    icons: [
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // full-bleed white square with the logo inside the safe zone, so Android's round/squircle masks don't cut it
      { src: "/maskable-192x192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // shown in Chrome's richer install sheet
    screenshots: [
      { src: "/pwa/phone-home.jpg", sizes: "540x1170", type: "image/jpeg", form_factor: "narrow", label: "Karachi Mart Online home" },
      { src: "/pwa/desktop-home.jpg", sizes: "1280x800", type: "image/jpeg", form_factor: "wide", label: "Karachi Mart Online home" },
    ],
    // long-press the app icon
    shortcuts: [
      { name: "Search", url: "/search", icons: [{ src: "/android-chrome-192x192.png", sizes: "192x192" }] },
      { name: "Cart", url: "/cart", icons: [{ src: "/android-chrome-192x192.png", sizes: "192x192" }] },
      { name: "Track my order", short_name: "Track order", url: "/track-order", icons: [{ src: "/android-chrome-192x192.png", sizes: "192x192" }] },
    ],
  };
}

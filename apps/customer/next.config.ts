import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@kmo/shared"],
  allowedDevOrigins: ["192.168.1.9", "192.168.5.115"],
  // Common policy URLs (e.g. asked for by Meta) point to the pages that already
  // exist, so search engines never see the same policy twice.
  // Basic browser protections: no framing by other sites, no MIME sniffing.
  async headers() {
    return [{ source: "/app/:file*.apk", headers: [{ key: "Content-Type", value: "application/vnd.android.package-archive" }, { key: "Content-Disposition", value: "attachment; filename=\"Karachi-Mart.apk\"" }] }, { source: "/:path*", headers: [{"key": "X-Frame-Options", "value": "DENY"}, {"key": "Content-Security-Policy", "value": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'"}, {"key": "X-Content-Type-Options", "value": "nosniff"}, {"key": "Referrer-Policy", "value": "strict-origin-when-cross-origin"}, {"key": "Permissions-Policy", "value": "camera=(self), microphone=(), geolocation=(self), payment=()"}] }];
  },
  // KMO Bazaar Dash: a self-contained game page linked from social posts.
  async rewrites() {
    return [{ source: "/game", destination: "/game.html" }];
  },
  async redirects() {
    return [
      { source: "/privacy-policy", destination: "/privacy", permanent: true },
      { source: "/return-refund-policy", destination: "/exchange-policy", permanent: true },
      { source: "/refund-policy", destination: "/exchange-policy", permanent: true },
    ];
  },
};

export default nextConfig;

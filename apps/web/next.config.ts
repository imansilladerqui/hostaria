import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4100";

/* The browser only talks to this origin: what is not a screen is forwarded to the API. */
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The production image carries only what the server needs.
  output: "standalone",
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
  // `next dev` would otherwise write AGENTS.md into the project.
  agentRules: false,
  // The address used in development; needed for reload on save.
  allowedDevOrigins: ["hostaria.localhost"],
  // Tailwind 4 compiles with Turbopack's loader, without PostCSS.
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } } },
  async headers() {
    return [
      {
        source: "/((?!api/|oauth/|mcp|\\.well-known/).*)",
        headers: [
          // Browsers ignore it over plain http, so it only takes effect in production.
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // Sessions and passkeys belong to one address: plain `localhost` is sent there.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "localhost" }],
        destination: "http://hostaria.localhost:3100/:path*",
        permanent: false,
      },
      { source: "/connections", destination: "/account", permanent: false },
    ];
  },
  async rewrites() {
    return ["/api/:path*", "/oauth/:path*", "/.well-known/:path*", "/mcp"].map((source) => ({
      source,
      destination: `${API_URL}${source}`,
    }));
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["sharp"],
  // The AI skill route reads these files at runtime.
  outputFileTracingIncludes: {
    "/kern-skill/[...path]": ["./skills/kerncms-astro/**/*", "./docs/kern-contract.md", "./docs/plugins.md", "./docs/website-informationen.md"],
    "/mcp": ["./skills/kerncms-astro/**/*", "./docs/kern-contract.md", "./docs/plugins.md", "./docs/website-informationen.md"],
  },
  // Legacy templates append /kern-overlay.js to the preview base URL.
  async rewrites() {
    return [{ source: "/api/public/preview-overlay/:revision/kern-overlay.js", destination: "/kern-overlay.js" }];
  },
  async headers() {
    return [{ source: "/kern-overlay.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
    // Uploads pass the proxy, which cuts off bodies above this size (videos: 100 MB plus form data).
    proxyClientMaxBodySize: "105mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

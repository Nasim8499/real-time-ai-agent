import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // playwright-core and the serverless chromium build must stay outside the
  // bundle, but their data files (browsers.json, brotli binaries) still need to
  // ship with the function.
  serverExternalPackages: ["playwright-core", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/playwright-core/**/*",
      "./node_modules/@sparticuz/chromium/**/*",
    ],
  },
};

export default nextConfig;

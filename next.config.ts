import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The live socket loads `ws` at runtime; bundling breaks its optional parts.
  serverExternalPackages: ["ws"],
  compress: true,
  productionBrowserSourceMaps: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

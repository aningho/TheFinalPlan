import type { NextConfig } from "next";

// Workspace packages ship TypeScript sources, so Next compiles them here.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@tripbroker/core", "@tripbroker/db", "@tripbroker/ui"],
};

export default nextConfig;

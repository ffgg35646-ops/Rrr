import type { NextConfig } from "next";

const desktopExport = process.env.RRR_DESKTOP_BUILD === "1";

const nextConfig: NextConfig = {
  ...(desktopExport ? {
    output: "export",
    trailingSlash: true,
    assetPrefix: "."
  } : {}),
  serverExternalPackages: ["mongodb"],
  poweredByHeader: false
};

export default nextConfig;

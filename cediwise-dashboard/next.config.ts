import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cediwise.app',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;

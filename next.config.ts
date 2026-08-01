import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Turbopack was inferring workspace root as src/app (can't resolve next/).
  turbopack: {
    root: projectRoot,
  },
  async redirects() {
    return [
      { source: '/dashboard', destination: '/manage', permanent: true },
      { source: '/review', destination: '/manage', permanent: true },
    ];
  },
};

export default nextConfig;

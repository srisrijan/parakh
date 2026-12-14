import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@parakh/core', '@parakh/ui'],
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: false,
  devIndicators: false,
};

export default config;

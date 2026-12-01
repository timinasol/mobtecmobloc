/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@mobloc/shared', '@mobloc/ui'],
  // Lint roda via `pnpm lint` (ESLint flat config compartilhado).
  eslint: { ignoreDuringBuilds: true },
  output: 'standalone',
};
export default nextConfig;

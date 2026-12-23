/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@mobloc/shared', '@mobloc/ui'],
  // Lint roda via `pnpm lint` (ESLint flat config compartilhado).
  eslint: { ignoreDuringBuilds: true },
  output: 'standalone',
  async headers() {
    return [
      // Service worker do webapp sempre atualizado (o navegador confere a cada abertura).
      { source: '/sw-app.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      { source: '/app.webmanifest', headers: [{ key: 'Content-Type', value: 'application/manifest+json' }] },
    ];
  },
};
export default nextConfig;

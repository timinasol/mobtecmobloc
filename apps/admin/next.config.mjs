/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@mobloc/shared', '@mobloc/ui'],
  // Lint roda via `pnpm lint` (ESLint flat config compartilhado).
  eslint: { ignoreDuringBuilds: true },
  output: 'standalone',
  async headers() {
    return [
      // Proteções básicas em todas as páginas: não abre dentro de site de terceiros (clickjacking),
      // só HTTPS, sem adivinhar tipo de arquivo, endereço completo só para o próprio site.
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      // Service worker do webapp sempre atualizado (o navegador confere a cada abertura).
      { source: '/sw-app.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      { source: '/app.webmanifest', headers: [{ key: 'Content-Type', value: 'application/manifest+json' }] },
    ];
  },
};
export default nextConfig;

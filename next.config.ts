import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', 'pdfkit', 'exceljs', 'nodemailer', 'bcryptjs'],
  experimental: { serverActions: { bodySizeLimit: '15mb' } },
  poweredByHeader: false,
  // gzip for `next start`; on Vercel the edge compresses with brotli/gzip automatically. Pages are split per route by default.
  compress: true,
  productionBrowserSourceMaps: false,
  // pdfkit reads its built-in font metrics from disk at runtime; make sure they are deployed with the report route
  outputFileTracingIncludes: { '/api/reports/[name]': ['./node_modules/pdfkit/js/data/**'] },
  async rewrites() {
    return [{ source: '/.well-known/assetlinks.json', destination: '/api/assetlinks' }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;

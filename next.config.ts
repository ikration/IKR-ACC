import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', 'pdfkit', 'exceljs', 'nodemailer', 'bcryptjs'],
  experimental: { serverActions: { bodySizeLimit: '15mb' } },
  poweredByHeader: false,
  // pdfkit reads its built-in font metrics from disk at runtime; make sure they are deployed with the report route
  outputFileTracingIncludes: { '/api/reports/[name]': ['./node_modules/pdfkit/js/data/**'] },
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
    ];
  },
};

export default nextConfig;

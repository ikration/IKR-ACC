// Digital Asset Links for the Android app (Trusted Web Activity).
// Served at /.well-known/assetlinks.json via a rewrite in next.config.ts.
// Without a matching fingerprint the Android app still works, but shows a browser address bar.
export const dynamic = 'force-dynamic';

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE || 'com.ikration.accounts';
  const prints = (process.env.ANDROID_CERT_SHA256 || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = prints.length
    ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=300' } });
}

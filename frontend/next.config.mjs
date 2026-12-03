/** @type {import('next').NextConfig} */
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:4000';

const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  // Socket.io and some API paths must not be redirected to a no-trailing-slash URL.
  skipTrailingSlashRedirect: true,
  // Same-origin API: the browser calls /api/*, Next forwards to the gateway.
  // This keeps the httpOnly refresh-token cookie first-party (no CORS cookie headaches).
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${GATEWAY_URL}/api/:path*` }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        // camera + location are needed by the caregiver check-in screen
        { key: 'Permissions-Policy', value: 'camera=(self "https://meet.jit.si"), microphone=(self "https://meet.jit.si"), geolocation=(self)' },
      ],
    }];
  },
};
export default nextConfig;

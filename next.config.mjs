/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  async headers() {
    const antiFramingHeaders = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    ]

    return [
      {
        source: "/:path*",
        headers: antiFramingHeaders,
      },
    ]
  },
};

export default nextConfig;

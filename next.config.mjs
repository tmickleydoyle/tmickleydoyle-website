/** @type {import('next').NextConfig} */
const nextConfig = {
  // SQLite's browser build only changes when the sql.js version does, so let
  // browsers keep it rather than ask about it on every visit.
  async headers() {
    return [
      {
        source: "/sqljs/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "avatars.githubusercontent.com", pathname: "/u/8069675" },
    ],
  },
};

export default nextConfig;

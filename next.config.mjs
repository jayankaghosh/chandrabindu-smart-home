/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@openrouter/sdk"],
  // Game Nights pictures and fonts: without this a TV asks the hub about each one every time it is shown.
  headers: async () => [{ source: "/games/:dir/:file(.+\\.(?:webp|woff2|m4a))", headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" }] }],
  experimental: { instrumentationHook: true }, // instrumentation.ts starts the timers
};

export default nextConfig;

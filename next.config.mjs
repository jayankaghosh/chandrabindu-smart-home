/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@openrouter/sdk"],
  experimental: { instrumentationHook: true }, // instrumentation.ts starts the timers
};

export default nextConfig;

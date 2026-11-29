/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Optional native deps pulled in by wallet libraries; not needed in the bundle.
  webpack: (config) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    // Optional x402 payment deps of the Base Account SDK (pulled in by wagmi/connectors) — unused here.
    for (const m of ["@x402/core/client", "@x402/evm", "@x402/evm/exact/client", "@x402/evm/upto/client", "@x402/svm/exact/client"]) {
      config.resolve.alias[m] = false;
    }
    return config;
  },
};

export default nextConfig;

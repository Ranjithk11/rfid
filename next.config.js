/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["serialport", "node-hid"],
};

module.exports = nextConfig;

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Compilar a otra carpeta (NEXT_DIST_DIR=.next-test) para probar la build sin pisar la de `next dev`
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

module.exports = nextConfig;

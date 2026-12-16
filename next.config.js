/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Versión publicada (commit de Vercel): entra en la URL de las respuestas en caché, ver src/lib/clubsCache.ts
  env: { NEXT_PUBLIC_BUILD_ID: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 8) },
  // Compilar a otra carpeta (NEXT_DIST_DIR=.next-test) para probar la build sin pisar la de `next dev`
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

module.exports = nextConfig;

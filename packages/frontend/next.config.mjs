/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Exporta HTML/JS estático para packages/frontend/out (site estático no Render).
  // Sem servidor Next: nada de API routes, middleware ou SSR.
  output: 'export',
  images: { unoptimized: true }
}

export default nextConfig

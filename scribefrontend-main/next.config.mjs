/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Lets a verification build run while `next dev` holds .next (e.g. NEXT_DIST_DIR=.next-build). Vercel uses the default.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  experimental: {
    // Reference data read with fs at runtime must be shipped inside the serverless function bundles.
    outputFileTracingIncludes: {
      '/api/medications/search': ['./data/medications/indian_medicines.csv'],
      '/api/medications/dose': ['./data/medications/dosing-rules.json'],
      '/api/reference/icd10/search': ['./data/icd/icd10cm_codes_2022-2.json'],
      '/api/icd10/search': ['./data/icd/icd10cm_codes_2022-2.json'],
    },
  },
}

export default nextConfig

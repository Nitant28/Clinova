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
      '/api/patient/conditions': ['./data/icd/icd10cm_codes_2022-2.json'],
      '/api/reference/conditions': ['./data/icd/icd10cm_codes_2022-2.json'],
      // Medication safety resolves typed brand names through the catalogue (live check and the sign gate).
      '/api/consultations/[id]/medication-safety': ['./data/medications/indian_medicines.csv'],
      '/api/consultations/[id]': ['./data/medications/indian_medicines.csv'],
      '/api/safety/drug-interactions': ['./data/medications/indian_medicines.csv'],
      '/api/drug-interactions': ['./data/medications/indian_medicines.csv'],
    },
  },
  // Clinical records, the media vault and reports now live in each patient's report.
  async redirects() {
    return [
      { source: '/clinical-records', destination: '/patients', permanent: false },
      { source: '/media', destination: '/patients', permanent: false },
      { source: '/reports', destination: '/patients', permanent: false },
    ]
  },
}

export default nextConfig

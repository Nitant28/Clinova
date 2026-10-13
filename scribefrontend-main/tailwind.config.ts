import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/features/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'var(--font-sans)',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: [
          '"SF Mono"',
          '"Fira Code"',
          '"Fira Mono"',
          '"Roboto Mono"',
          'monospace',
        ],
      },
      colors: {
        brand: {
          50: '#EEF6F4',
          100: '#D5EBE6',
          200: '#A9D5CC',
          500: '#2A7A6E',
          600: '#1F5F56',
          700: '#164A43',
          800: '#0F3A35',
        },
        canvas: '#F6F4F0',
        ink: '#141816',
        muted: '#5C6562',
        line: '#E6E2DA',
        surface: '#ffffff',
        'surface-raised': '#FBFAF8',
      },
      boxShadow: {
        card: '0 1px 2px rgba(20,24,22,0.04), 0 8px 24px rgba(20,24,22,0.04)',
        'card-hover': '0 8px 28px rgba(20,24,22,0.08)',
        soft: '0 12px 40px rgba(15,58,53,0.08)',
      },
    },
  },
  plugins: [],
}

export default config

import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/features/**/*.{js,ts,jsx,tsx,mdx}',
    './src/dev-preview/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'sans-serif'],
        mono: ['"SF Mono"', '"JetBrains Mono"', '"Fira Code"', '"Roboto Mono"', 'monospace'],
      },
      colors: {
        // MediKiosk blue — primary actions, active navigation, focus.
        brand: {
          50: '#F2F6FF',
          100: '#E4EDFF',
          200: '#C9DAFF',
          300: '#9EBBFF',
          400: '#6A93FF',
          500: '#3D6BFA',
          600: '#2550E6',
          700: '#1D40BF',
          800: '#1B3794',
          900: '#1A3175',
          950: '#0F1D47',
        },
        canvas: '#F5F7FB',
        surface: '#FFFFFF',
        'surface-raised': '#F9FAFD',
        ink: '#0C1631',
        'ink-soft': '#27324D',
        muted: '#5F6B85',
        subtle: '#8A94AB',
        line: '#E4E8F1',
        'line-strong': '#D2D9E6',
      },
      boxShadow: {
        card: '0 1px 2px rgba(12, 22, 49, 0.04), 0 1px 3px rgba(12, 22, 49, 0.06)',
        'card-hover': '0 4px 10px -2px rgba(12, 22, 49, 0.06), 0 12px 28px -8px rgba(12, 22, 49, 0.12)',
        soft: '0 20px 48px -20px rgba(37, 80, 230, 0.25)',
        pop: '0 16px 40px -12px rgba(12, 22, 49, 0.22)',
        'brand-glow': '0 8px 20px -8px rgba(37, 80, 230, 0.55)',
        'inner-top': 'inset 0 1px 0 rgba(255, 255, 255, 0.18)',
        focus: '0 0 0 4px rgba(61, 107, 250, 0.16)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #3D6BFA 0%, #2550E6 55%, #1D40BF 100%)',
        'hero-mesh':
          'radial-gradient(60rem 40rem at 10% -10%, rgba(61,107,250,0.18), transparent 60%), radial-gradient(40rem 30rem at 110% 10%, rgba(14,165,233,0.14), transparent 60%)',
        'grid-faint':
          'linear-gradient(rgba(12,22,49,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(12,22,49,0.035) 1px, transparent 1px)',
      },
      backgroundSize: {
        grid: '32px 32px',
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
      },
      animation: {
        'fade-in-up': 'fade-in-up 0.35s ease-out both',
        shimmer: 'shimmer 1.4s linear infinite',
      },
    },
  },
  plugins: [],
}

export default config

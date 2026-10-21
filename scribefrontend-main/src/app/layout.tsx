import type { Metadata, Viewport } from 'next'
import { Inter, Plus_Jakarta_Sans } from 'next/font/google'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
})

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
})

export const metadata: Metadata = {
  title: {
    default: 'MediKiosk — Clinical Workspace',
    template: '%s · MediKiosk',
  },
  description: 'Clinical documentation workspace for ENT clinics: intake, consented transcription, clinician-reviewed notes.',
}

export const viewport: Viewport = {
  themeColor: '#2550E6',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`}>
      <body className={inter.className}>{children}</body>
    </html>
  )
}

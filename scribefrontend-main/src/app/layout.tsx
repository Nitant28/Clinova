import type { Metadata, Viewport } from 'next'
import './globals.css'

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
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}

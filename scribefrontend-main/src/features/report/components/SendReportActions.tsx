'use client'

import { Mail, MessageCircle, Printer } from 'lucide-react'
import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'

/** WhatsApp needs the international number without "+" or spaces; 10-digit numbers are Indian mobiles. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`
  return digits.length >= 11 && digits.length <= 15 ? digits : null
}

/** Shares the signed report with the patient: print / PDF, WhatsApp, email. */
export default function SendReportActions({
  reportText,
  clinicName,
  phone,
  email,
  className,
}: {
  reportText: string
  clinicName: string
  phone: string | null
  email: string | null
  className?: string
}) {
  const message = `Your consultation report from ${clinicName}\n\n${reportText}`
  const wa = whatsappNumber(phone)
  return (
    <div className={cn('flex flex-wrap gap-2 print:hidden', className)}>
      <button type="button" className={ui.btnSecondary} onClick={() => window.print()}>
        <Printer className="h-4 w-4" aria-hidden />
        Print / PDF
      </button>
      {wa && (
        <a className={ui.btnPrimary} href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle className="h-4 w-4" aria-hidden />
          Send on WhatsApp
        </a>
      )}
      {email && (
        <a className={ui.btnSecondary} href={`mailto:${email}?subject=${encodeURIComponent(`Your consultation report — ${clinicName}`)}&body=${encodeURIComponent(message)}`}>
          <Mail className="h-4 w-4" aria-hidden />
          Email
        </a>
      )}
    </div>
  )
}

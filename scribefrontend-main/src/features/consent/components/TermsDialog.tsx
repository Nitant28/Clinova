'use client'

import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ClipboardList, Mic, Sparkles, X } from 'lucide-react'
import PrivacyNotice from '@/features/consent/components/PrivacyNotice'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * The check-in Terms & Conditions. Tapping "Agree & submit" on the form accepts these, and the server
 * records data-collection, documentation, recording and AI consents from it (notice v2.0-terms).
 * Modal: focus is trapped inside, Escape / backdrop / Close dismiss it, and focus returns to the opener.
 */
export default function TermsDialog({ open, onClose, clinicName }: { open: boolean; onClose: () => void; clinicName: string }) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      const panel = panelRef.current
      if (e.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (!panel.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
      opener?.focus()
    }
  }, [open])

  if (!open) return null

  const sections = [
    {
      icon: ClipboardList,
      title: 'Your check-in details',
      body: `${clinicName} and your doctor use the details and files you share on this form to register you and prepare for your consultation. They become part of your medical record.`,
    },
    {
      icon: Mic,
      title: 'Your consultation may be recorded',
      body: 'Your consultation may be audio-recorded so it can be turned into a written transcript for your doctor. The audio is deleted once the transcript is ready. Tell your doctor if you do not want to be recorded.',
    },
    {
      icon: Sparkles,
      title: 'AI helps your doctor write notes',
      body: 'The transcript may be processed by AI services outside India (Google Gemini) to draft clinical notes. Your doctor reviews every draft before it is added to your record. Your data is not sold or used for advertising.',
    },
  ]

  // Portalled to <body>: the form's animation transform would otherwise trap a fixed overlay.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[88vh] w-full supports-[height:1dvh]:max-h-[88dvh] max-w-lg animate-fade-in-up flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id={titleId} className="font-display text-lg font-bold tracking-tight text-ink">
              Terms &amp; Conditions
            </h2>
            <p className="mt-0.5 text-xs text-muted">You accept these when you tap Agree &amp; submit.</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15"
            onClick={onClose}
            aria-label="Close Terms & Conditions"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {/* Focusable so keyboard users can scroll the terms. */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 focus:outline-none" tabIndex={0}>
          {sections.map(({ icon: Icon, title, body }) => (
            <section key={title} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-ink">{title}</h3>
                <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{body}</p>
              </div>
            </section>
          ))}

          <section className="border-t border-line pt-5">
            <h3 className="mb-3 text-sm font-semibold text-ink">Privacy notice</h3>
            <PrivacyNotice />
          </section>
        </div>

        <div className="border-t border-line px-5 py-3">
          <button type="button" className="btn-secondary w-full" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

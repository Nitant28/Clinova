'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { Logo } from '@/components/ui/Logo'
import { Sidebar, SidebarContent, type SidebarProps } from './Sidebar'

/**
 * Two-pane application frame: white navigation rail on desktop, top bar + slide-over drawer on mobile.
 * Content scrolls independently on a soft canvas background.
 */
export function AppShell({ children, sidebar }: { children: React.ReactNode; sidebar: SidebarProps }) {
  const [open, setOpen] = React.useState(false)
  const pathname = usePathname()

  React.useEffect(() => setOpen(false), [pathname])

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas">
      <Sidebar {...sidebar} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white/85 px-4 backdrop-blur-md lg:hidden">
          <Logo />
          <button type="button" className="btn-icon" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open}>
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        </header>

        <main id="main" className="relative flex-1 overflow-y-auto">
          {children}
        </main>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[290px] max-w-[85vw] animate-fade-in-up bg-white shadow-pop">
            <button type="button" className="btn-icon absolute right-3 top-4 z-10" onClick={() => setOpen(false)} aria-label="Close navigation">
              <X className="h-5 w-5" aria-hidden />
            </button>
            <SidebarContent {...sidebar} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  )
}

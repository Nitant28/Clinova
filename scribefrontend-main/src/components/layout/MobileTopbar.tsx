'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

interface MobileTopbarProps {
  userName: string
  userInitials: string
}

export function MobileTopbar({ userName, userInitials }: MobileTopbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navItems = [
    { href: '/dashboard', label: 'Overview' },
    { href: '/patients', label: 'Patients' },
    { href: '/consultations', label: 'Consultations' },
    { href: '/clinical-records', label: 'Records' },
    { href: '/media', label: 'Media' },
    { href: '/reports', label: 'Reports' },
    { href: '/settings', label: 'Settings' },
  ]

  return (
    <>
      <header className="lg:hidden fixed top-0 left-0 right-0 z-30 flex h-14 items-center justify-between bg-brand-800 px-4 shadow-md">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
            </svg>
          </div>
          <span className="font-semibold text-white text-sm tracking-tight">MediKiosk</span>
        </div>
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white"
        >
          {menuOpen ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>
            </svg>
          )}
        </button>
      </header>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-20 flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <div className="relative flex w-72 flex-col bg-brand-800 pt-16 pb-6 px-4 shadow-xl">
            <div className="flex items-center gap-3 mb-6 px-2 py-3 border-b border-brand-700">
              <div className="h-9 w-9 rounded-full bg-brand-700 flex items-center justify-center text-white font-semibold text-sm">
                {userInitials}
              </div>
              <span className="text-white text-sm font-medium">{userName}</span>
            </div>
            <nav className="flex flex-col gap-1">
              {navItems.map(item => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-medium text-brand-100 hover:bg-brand-700 hover:text-white transition-colors"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
    </>
  )
}

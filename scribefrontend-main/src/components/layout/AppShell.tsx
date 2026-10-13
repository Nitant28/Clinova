'use client'

import * as React from 'react'
import { MobileTopbar } from './MobileTopbar'

interface AppShellProps {
  children: React.ReactNode
  sidebar?: React.ReactNode
  mobileUser?: { name: string; initials: string }
}

export function AppShell({ children, sidebar, mobileUser }: AppShellProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas">
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col">
        {mobileUser && (
          <MobileTopbar userName={mobileUser.name} userInitials={mobileUser.initials} />
        )}
        <main className="flex-1 overflow-y-auto pt-14 lg:pt-0">
          {children}
        </main>
      </div>
    </div>
  )
}

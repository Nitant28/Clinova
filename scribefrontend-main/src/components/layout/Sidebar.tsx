import * as React from 'react'
import Link from 'next/link'

interface NavItem {
  href: string
  label: string
  icon: React.ReactNode
  isActive?: boolean
  onClick?: () => void
}

interface SidebarProps {
  items: NavItem[]
  bottomItems?: NavItem[]
  clinicName: string
  userName: string
  userEmail: string
  userInitials: string
}

export function Sidebar({ items, bottomItems, clinicName, userName, userEmail, userInitials }: SidebarProps) {
  return (
    <aside className="hidden lg:flex w-64 flex-col border-r border-line bg-brand-800 text-white">
      <div className="flex h-16 items-center gap-3 px-6 border-b border-brand-700">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
          </svg>
        </div>
        <span className="font-semibold tracking-tight text-white">MediKiosk</span>
      </div>
      
      <div className="px-6 py-4 border-b border-brand-700">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-300 mb-2 truncate">{clinicName}</p>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-brand-700 font-semibold text-sm">
            {userInitials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{userName}</p>
            {userEmail && <p className="truncate text-xs text-brand-200">{userEmail}</p>}
          </div>
        </div>
      </div>


      <nav className="flex flex-1 flex-col gap-1 px-3 py-6 overflow-y-auto">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors ${
              item.isActive 
                ? 'bg-brand-700 text-white shadow-sm' 
                : 'text-brand-100 hover:bg-brand-700/50 hover:text-white'
            }`}
          >
            <div className={`${item.isActive ? 'text-brand-200' : 'text-brand-300'}`}>
              {item.icon}
            </div>
            {item.label}
          </Link>
        ))}
      </nav>

      {bottomItems && bottomItems.length > 0 && (
        <div className="border-t border-brand-700 p-3 space-y-1">
          {bottomItems.map((item) => (
            item.onClick ? (
              <button
                key={item.label}
                onClick={item.onClick}
                className="w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-brand-100 hover:bg-rose-500/20 hover:text-rose-200 transition-colors text-left"
              >
                <div className="text-brand-300">{item.icon}</div>
                {item.label}
              </button>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors ${
                  item.isActive 
                    ? 'bg-brand-700 text-white' 
                    : 'text-brand-100 hover:bg-brand-700/50 hover:text-white'
                }`}
              >
                <div className="text-brand-300">{item.icon}</div>
                {item.label}
              </Link>
            )
          ))}
        </div>
      )}
    </aside>
  )
}

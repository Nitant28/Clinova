import * as React from 'react'
import Link from 'next/link'
import { LogOut, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Logo } from '@/components/ui/Logo'
import { Avatar } from '@/components/ui/Avatar'
import type { NavGroup, NavItem } from './navigation'

export interface SidebarProps {
  groups: NavGroup[]
  footer?: NavItem[]
  /** Workspace label under the logo (clinic name or "Platform administration"). */
  contextLabel: string
  contextBadge?: string
  userName: string
  userEmail?: string
  primaryAction?: { href: string; label: string }
  onSignOut?: () => void
  onNavigate?: () => void
  logoSubtitle?: string
}

function NavLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={item.isActive ? 'page' : undefined}
      className={cn(
        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15',
        item.isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-soft hover:bg-slate-50 hover:text-ink',
      )}
    >
      {item.isActive && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand-600" aria-hidden />}
      <span className={cn('transition-colors', item.isActive ? 'text-brand-600' : 'text-subtle group-hover:text-ink-soft')}>{item.icon}</span>
      {item.label}
    </Link>
  )
}

/** Sidebar body — rendered in the desktop rail and inside the mobile drawer. */
export function SidebarContent({
  groups,
  footer = [],
  contextLabel,
  contextBadge,
  userName,
  userEmail,
  primaryAction,
  onSignOut,
  onNavigate,
  logoSubtitle,
}: SidebarProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[68px] items-center px-5">
        <Link href={groups[0]?.items[0]?.href ?? '/'} onClick={onNavigate} className="rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15">
          <Logo subtitle={logoSubtitle} />
        </Link>
      </div>

      <div className="px-4">
        <div className="rounded-xl border border-line bg-surface-raised px-3.5 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-subtle">Workspace</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-ink" title={contextLabel}>
              {contextLabel}
            </p>
            {contextBadge && <span className="badge-blue shrink-0 text-[10px]">{contextBadge}</span>}
          </div>
        </div>
        {primaryAction && (
          <Link href={primaryAction.href} onClick={onNavigate} className="btn-primary mt-3 w-full">
            <Plus className="h-4 w-4" strokeWidth={2.4} aria-hidden />
            {primaryAction.label}
          </Link>
        )}
      </div>

      <nav aria-label="Main" className="mt-5 flex-1 space-y-6 overflow-y-auto px-4 pb-4">
        {groups.map((group, i) => (
          <div key={group.label ?? i}>
            {group.label && <p className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-subtle">{group.label}</p>}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink key={item.href} item={item} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        ))}
        {footer.length > 0 && (
          <div className="space-y-0.5 border-t border-line pt-4">
            {footer.map((item) => (
              <NavLink key={item.href} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        )}
      </nav>

      <div className="border-t border-line p-4">
        <div className="flex items-center gap-3 rounded-xl px-1.5 py-1">
          <Avatar name={userName} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{userName}</p>
            {userEmail && <p className="truncate text-xs text-muted">{userEmail}</p>}
          </div>
          {onSignOut && (
            <button type="button" onClick={onSignOut} className="btn-icon hover:bg-rose-50 hover:text-rose-600" aria-label="Sign out" title="Sign out">
              <LogOut className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function Sidebar(props: SidebarProps) {
  return (
    <aside className="hidden w-[272px] shrink-0 border-r border-line bg-white lg:block">
      <SidebarContent {...props} />
    </aside>
  )
}

import {
  Activity,
  BarChart3,
  Building2,
  CreditCard,
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  Link2,
  Mail,
  ScrollText,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react'

export type NavItem = {
  href: string
  label: string
  icon: React.ReactNode
  isActive?: boolean
}

export type NavGroup = { label?: string; items: NavItem[] }

const icon = (Icon: typeof Users) => <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden />

function mark(items: NavItem[], pathname: string, exact: string[] = []): NavItem[] {
  return items.map((item) => ({
    ...item,
    isActive: exact.includes(item.href) ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`),
  }))
}

export function doctorNavigation(pathname: string): { groups: NavGroup[]; footer: NavItem[] } {
  return {
    groups: [
      {
        label: 'Workspace',
        items: mark(
          [
            { href: '/dashboard', label: 'Overview', icon: icon(LayoutDashboard) },
            { href: '/patients', label: 'Patients', icon: icon(Users) },
            { href: '/consultations', label: 'Consultations', icon: icon(Stethoscope) },
            { href: '/clinical-records', label: 'Clinical records', icon: icon(FileText) },
          ],
          pathname,
        ),
      },
      {
        label: 'Library',
        items: mark(
          [
            { href: '/media', label: 'Media vault', icon: icon(ImageIcon) },
            { href: '/reports', label: 'Reports', icon: icon(BarChart3) },
            { href: '/intake-links', label: 'Intake links', icon: icon(Link2) },
          ],
          pathname,
        ),
      },
    ],
    footer: mark(
      [
        { href: '/settings', label: 'Settings', icon: icon(Settings) },
        { href: '/privacy', label: 'Privacy & DPDP', icon: icon(ShieldCheck) },
      ],
      pathname,
    ),
  }
}

export function adminNavigation(pathname: string): { groups: NavGroup[]; footer: NavItem[] } {
  return {
    groups: [
      {
        label: 'Platform',
        items: mark(
          [
            { href: '/admin/dashboard', label: 'Overview', icon: icon(LayoutDashboard) },
            { href: '/admin/clinics', label: 'Clinics', icon: icon(Building2) },
            { href: '/admin/doctors', label: 'Clinicians', icon: icon(Users) },
            { href: '/admin/invitations', label: 'Invitations', icon: icon(Mail) },
          ],
          pathname,
        ),
      },
      {
        label: 'Operations',
        items: mark(
          [
            { href: '/admin/usage', label: 'Usage', icon: icon(BarChart3) },
            { href: '/admin/plans', label: 'Plans', icon: icon(CreditCard) },
            { href: '/admin/health', label: 'System health', icon: icon(Activity) },
            { href: '/admin/audit-logs', label: 'Audit trail', icon: icon(ScrollText) },
          ],
          pathname,
        ),
      },
    ],
    footer: mark([{ href: '/admin/settings', label: 'Settings', icon: icon(Settings) }], pathname),
  }
}

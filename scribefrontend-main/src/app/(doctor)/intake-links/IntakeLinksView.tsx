import { CalendarClock, Link2, MessageCircle, Plus, ShieldCheck, Smartphone } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { CopyLinkButton } from './CopyLinkButton'

export type IntakeLinkRow = {
  id: string
  token: string
  is_active: boolean
  expires_at: string | null
  created_at: string | null
}

export type IntakeLinksData = {
  links: IntakeLinkRow[]
  now: string
  createAction?: () => Promise<void>
  revokeAction?: (formData: FormData) => Promise<void>
}

function date(value: string | null) {
  return value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'
}

export function IntakeLinksView({ links, now, createAction, revokeAction }: IntakeLinksData) {
  const nowMs = new Date(now).getTime()
  const state = (l: IntakeLinkRow) => (!l.is_active ? 'revoked' : l.expires_at && new Date(l.expires_at).getTime() < nowMs ? 'expired' : 'active')
  const active = links.filter((l) => state(l) === 'active')
  const primary = active[0]

  return (
    <div className="page">
      <PageHeader
        eyebrow="Patient self check-in"
        title="Intake links"
        description="Patients open the link on their phone, fill in their details and consent, and appear in today's queue with a token."
        actions={
          createAction && (
            <form action={createAction}>
              <button type="submit" className="btn-primary">
                <Plus className="h-4 w-4" aria-hidden />
                Generate new link
              </button>
            </form>
          )
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-soft lg:col-span-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-100">Current check-in link</p>
          {primary ? (
            <>
              <p className="mt-3 break-all rounded-xl bg-white/10 px-4 py-3 font-mono text-sm ring-1 ring-inset ring-white/20">/patient/start/{primary.token}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <CopyLinkButton token={primary.token} />
                <span className="inline-flex items-center gap-1.5 text-xs text-brand-100">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                  Expires {date(primary.expires_at)}
                </span>
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-brand-100">No active link. Generate one to start accepting self check-ins.</p>
          )}
        </section>

        <section className="card p-6">
          <p className="card-title">How patients use it</p>
          <ol className="mt-4 space-y-3 text-sm text-ink-soft">
            <li className="flex gap-3">
              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              Share by WhatsApp or SMS, or print it at reception.
            </li>
            <li className="flex gap-3">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              The patient fills in date of birth, symptoms and photos in their language.
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              They give consent and receive a queue token.
            </li>
          </ol>
        </section>
      </div>

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">All links</h2>
            <p className="card-subtitle">Links expire after 30 days. Revoke a link immediately if it was shared by mistake.</p>
          </div>
        </div>
        {links.length === 0 ? (
          <EmptyState icon={<Link2 className="h-5 w-5" />} title="No intake links yet" description="Generate a link to let patients check themselves in." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Link</th>
                  <th>Status</th>
                  <th className="hidden sm:table-cell">Created</th>
                  <th className="hidden sm:table-cell">Expires</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {links.map((l) => {
                  const s = state(l)
                  return (
                    <tr key={l.id}>
                      <td>
                        <span className="font-mono text-xs text-ink-soft">…/{l.token.slice(0, 10)}…</span>
                      </td>
                      <td>
                        {s === 'active' ? <span className="badge-green">Active</span> : s === 'expired' ? <span className="badge-amber">Expired</span> : <span className="badge-gray">Revoked</span>}
                      </td>
                      <td className="hidden text-xs text-muted sm:table-cell">{date(l.created_at)}</td>
                      <td className="hidden text-xs text-muted sm:table-cell">{date(l.expires_at)}</td>
                      <td className="text-right">
                        {s === 'active' && (
                          <div className="flex items-center justify-end gap-2">
                            <CopyLinkButton token={l.token} />
                            {revokeAction && (
                              <form action={revokeAction}>
                                <input type="hidden" name="id" value={l.id} />
                                <button type="submit" className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50 hover:text-rose-700">
                                  Revoke
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

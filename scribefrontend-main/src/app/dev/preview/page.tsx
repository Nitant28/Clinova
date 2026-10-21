import Link from 'next/link'
import { notFound } from 'next/navigation'
import { isDesignPreviewEnabled } from '@/lib/dev/design-preview'
import { PREVIEWS } from '@/dev-preview/registry'
import { Logo } from '@/components/ui/Logo'

export const dynamic = 'force-dynamic'

export default function DesignPreviewIndex() {
  if (!isDesignPreviewEnabled()) notFound()
  const groups = Array.from(new Set(PREVIEWS.map((p) => p.group)))
  return (
    <div className="page-narrow">
      <Logo subtitle="Design preview" />
      <p className="mt-4 text-sm text-muted">Fictional fixture data. Available only in local development with DESIGN_PREVIEW=1.</p>
      {groups.map((group) => (
        <section key={group} className="card mt-6 p-5">
          <h2 className="card-title">{group}</h2>
          <ul className="mt-3 grid gap-1 sm:grid-cols-2">
            {PREVIEWS.filter((p) => p.group === group).map((p) => (
              <li key={p.name}>
                <Link href={`/dev/preview/${p.name}`} className="link text-sm">
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

import { notFound } from 'next/navigation'
import { isDesignPreviewEnabled } from '@/lib/dev/design-preview'
import { PREVIEWS } from '@/dev-preview/registry'
import { PreviewShell } from '@/dev-preview/PreviewShell'

export const dynamic = 'force-dynamic'

export default function DesignPreviewPage({ params }: { params: { name: string } }) {
  if (!isDesignPreviewEnabled()) notFound()
  const entry = PREVIEWS.find((p) => p.name === params.name)
  if (!entry) notFound()
  const content = entry.render()
  if (entry.shell === 'none') return <>{content}</>
  return (
    <PreviewShell kind={entry.shell} activePath={entry.activePath}>
      {content}
    </PreviewShell>
  )
}

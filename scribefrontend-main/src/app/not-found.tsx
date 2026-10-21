import Link from 'next/link'
import { ArrowLeft, Compass } from 'lucide-react'
import { StatusScreen } from '@/components/ui/StatusScreen'

export default function NotFound() {
  return (
    <StatusScreen
      icon={Compass}
      code="404"
      title="Page not found"
      description="The page you're looking for doesn't exist, or you may not have access to it."
      actions={
        <Link href="/dashboard" className="btn-primary">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to dashboard
        </Link>
      }
    />
  )
}

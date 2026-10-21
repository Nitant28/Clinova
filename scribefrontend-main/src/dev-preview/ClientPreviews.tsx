'use client'

import GlobalError from '@/app/error'

/** Client-side wrappers for previews whose components take function props. */
export function ErrorPreview() {
  return <GlobalError error={new Error('Preview error')} reset={() => {}} />
}

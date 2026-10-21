'use client'

import { LOCALE_LABELS, LOCALES, type Locale } from '@/lib/i18n/locales'
import { cn } from '@/lib/utils'

export default function LanguageSwitcher({
  value,
  onChange,
  label,
}: {
  value: Locale
  onChange: (locale: Locale) => void
  label: string
}) {
  return (
    <div>
      <p className="label mb-2">{label}</p>
      <div className="flex flex-wrap gap-2">
        {LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            onClick={() => onChange(locale)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
              value === locale
                ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                : 'border-line-strong bg-white text-ink-soft hover:border-brand-200 hover:text-brand-700',
            )}
          >
            {LOCALE_LABELS[locale]}
          </button>
        ))}
      </div>
    </div>
  )
}

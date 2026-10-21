/**
 * Shared class tokens for clinical surfaces (consultation wizard, workspace and their components).
 * Light, blue-and-white system — keep these in sync with globals.css component classes.
 */
export const ui = {
  panel: 'rounded-2xl border border-line bg-white p-5 shadow-card sm:p-6',
  panelHeader: 'mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4',
  panelTitle: 'font-display text-[15px] font-semibold tracking-tight text-ink',
  subtle: 'text-xs text-muted',
  label: 'mb-1.5 block text-[13px] font-medium text-ink-soft',
  input: 'input',
  textarea: 'input leading-relaxed',
  btnPrimary: 'btn-primary',
  btnSecondary: 'btn-secondary',
  btnDanger: 'btn-danger',
  btnGhost:
    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-600 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15 disabled:opacity-50',
  chip: 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset',
  chipAi: 'bg-violet-50 text-violet-700 ring-violet-200/70',
  chipDoctor: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
  chipPatient: 'bg-amber-50 text-amber-800 ring-amber-200/70',
  chipNeutral: 'bg-slate-50 text-slate-600 ring-slate-200',
  alertError: 'rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800',
  alertWarn: 'rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900',
  alertInfo: 'rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900',
  alertSuccess: 'rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900',
  dropdown: 'absolute left-0 right-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-pop',
  // Inset area inside a panel (list rows, transcript box, sub-cards).
  inset: 'rounded-xl border border-line bg-surface-raised',
} as const

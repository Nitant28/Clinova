'use client'

import { useRef, useState } from 'react'

type Props = {
  consultationId: string
  initialNote: string
  initialStatus: 'draft' | 'completed'
  patientEmail: string
  patientName: string
}

export default function NoteEditor({ consultationId, initialNote, initialStatus, patientEmail, patientName }: Props) {
  const inFlight = useRef(false)
  const [note, setNote] = useState(initialNote)
  const [status, setStatus] = useState<'draft' | 'completed'>(initialStatus)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(newStatus?: 'draft' | 'completed') {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    const nextStatus = newStatus ?? status
    try {
      const res = await fetch(`/api/consultations/${consultationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note_text: note,
          clinical_notes: note,
          status: nextStatus === 'completed' ? 'COMPLETED' : undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Could not save note')
      setStatus(nextStatus)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note')
    } finally {
      setSaving(false)
      inFlight.current = false
    }
  }

  function download() {
    const blob = new Blob([note], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `note-${patientName.replace(/\s+/g, '-').toLowerCase()}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function copy() {
    await navigator.clipboard.writeText(note)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="card overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className={status === 'completed' ? 'badge-green' : 'badge-amber'}>
            {status === 'completed' ? 'Completed' : 'Draft'}
          </span>
          <span className="text-xs text-gray-400">Clinical Note</span>
        </div>
        <div className="flex gap-1.5">
          <button onClick={copy} className="btn-ghost text-xs py-1 px-2">
            {copied ? (
              <>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                Copied
              </>
            ) : (
              <>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                </svg>
                Copy
              </>
            )}
          </button>
          <button onClick={download} className="btn-ghost text-xs py-1 px-2">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
            </svg>
            Download
          </button>
          <a
            href={`mailto:${patientEmail}?subject=Your Consultation Note&body=${encodeURIComponent(note)}`}
            className={`btn-ghost text-xs py-1 px-2 ${!patientEmail ? 'opacity-40 pointer-events-none' : ''}`}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
            </svg>
            Email
          </a>
        </div>
      </div>

      {/* Editable note */}
      <div className="bg-gray-50 p-5">
        <textarea
          className="note-display w-full bg-transparent text-gray-700 focus:outline-none resize-none"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={Math.max(20, note.split('\n').length + 2)}
        />
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
        <p className="text-xs text-gray-400">
          {saved ? '✓ Saved' : 'Edit note above then save'}
        </p>
        <div className="flex gap-2">
          {error && <p className="text-xs text-red-600">{error}</p>}
          {status === 'draft' && (
            <button onClick={() => save('completed')} className="btn-primary text-xs py-1.5" disabled={saving}>
              {saving ? 'Saving…' : 'Mark Complete'}
            </button>
          )}
          <button onClick={() => save()} className="btn-secondary text-xs py-1.5" disabled={saving}>
            {saving ? 'Saving…' : 'Save Draft'}
          </button>
        </div>
      </div>
    </div>
  )
}

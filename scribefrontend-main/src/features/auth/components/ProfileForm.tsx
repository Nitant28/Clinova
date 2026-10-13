'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/client'

type Props = { userId: string; initialName: string; email: string }

export default function ProfileForm({ userId, initialName, email }: Props) {
  const supabase = createClient()
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  async function save() {
    setSaving(true); setMsg(null)
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() || null }).eq('id', userId)
    setSaving(false)
    if (error) {
      setMsg({ kind: 'err', text: 'Could not save — please try again.' })
    } else {
      setMsg({ kind: 'ok', text: 'Saved. This name now appears on the patient consent notice and generated notes.' })
      router.refresh() // re-fetch the layout/profile so the new name shows everywhere
    }
  }

  return (
    <div className="card max-w-lg space-y-4 p-5">
      <div>
        <label className="label">Display name</label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Dr. Yash Khanna"
        />
        <p className="mt-1 text-xs text-gray-400">
          Shown to patients in the consent notice and on generated clinical notes.
        </p>
      </div>
      <div>
        <label className="label">Email</label>
        <input className="input bg-gray-50 text-gray-500" value={email} disabled />
      </div>
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving} className="btn-primary disabled:opacity-40">
          {saving ? 'Saving…' : 'Save'}
        </button>
        {msg && (
          <span className={msg.kind === 'ok' ? 'text-xs text-green-600' : 'text-xs text-red-600'}>{msg.text}</span>
        )}
      </div>
    </div>
  )
}

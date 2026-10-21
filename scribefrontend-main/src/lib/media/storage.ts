import { createServiceClient } from '@/lib/db/supabase/service'
import { PATIENT_MEDIA_BUCKET, SIGNED_URL_TTL_SECONDS } from '@/lib/media/limits'

export type ObjectStore = {
  upload: (path: string, bytes: Buffer, contentType: string) => Promise<void>
  remove: (path: string) => Promise<void>
  signedUrl: (path: string, expiresIn?: number) => Promise<string>
  createSignedUpload: (path: string) => Promise<{ signedUrl: string; token: string; path: string }>
  download: (path: string) => Promise<Buffer>
}

export function createSupabaseObjectStore(bucket = PATIENT_MEDIA_BUCKET): ObjectStore {
  const supabase = createServiceClient()
  return {
    async upload(path, bytes, contentType) {
      const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
        upsert: false,
        contentType,
      })
      if (error) throw new Error(`Storage upload failed: ${error.message}`)
    },
    async remove(path) {
      const { error } = await supabase.storage.from(bucket).remove([path])
      if (error) throw new Error(`Storage cleanup failed: ${error.message}`)
    },
    async signedUrl(path, expiresIn = SIGNED_URL_TTL_SECONDS) {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresIn)
      if (error || !data?.signedUrl) {
        throw new Error(`Could not issue media URL: ${error?.message || 'unknown'}`)
      }
      return data.signedUrl
    },
    async createSignedUpload(path) {
      const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(path)
      if (error || !data?.signedUrl || !data.token) {
        throw new Error(`Could not issue upload URL: ${error?.message || 'unknown'}`)
      }
      return { signedUrl: data.signedUrl, token: data.token, path: data.path || path }
    },
    async download(path) {
      const { data, error } = await supabase.storage.from(bucket).download(path)
      if (error || !data) {
        throw new Error(`Could not read uploaded object: ${error?.message || 'unknown'}`)
      }
      return Buffer.from(await data.arrayBuffer())
    },
  }
}

export async function uploadWithRollback(
  store: ObjectStore,
  path: string,
  bytes: Buffer,
  contentType: string,
  persist: () => Promise<void>,
) {
  await store.upload(path, bytes, contentType)
  try {
    await persist()
  } catch (err) {
    try {
      await store.remove(path)
    } catch (cleanupErr) {
      console.error('Orphan media object requires reconciliation', { path, cleanupErr })
    }
    throw err
  }
}

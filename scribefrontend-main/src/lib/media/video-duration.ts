/**
 * Server-side duration from container metadata. Never trust a client-supplied value.
 * Fail closed when duration cannot be parsed.
 *
 * WebM/EBML is not parsed. Those uploads are rejected until a tested EBML reader exists.
 */

export function readIsoBmffDurationSeconds(bytes: Buffer): number | null {
  const marker = Buffer.from('mvhd')
  let searchFrom = 0
  while (searchFrom < bytes.length - 8) {
    const found = bytes.indexOf(marker, searchFrom)
    if (found < 4) return null
    const version = bytes[found + 4]
    try {
      if (version === 0) {
        if (found + 24 > bytes.length) return null
        const timescale = bytes.readUInt32BE(found + 16)
        const duration = bytes.readUInt32BE(found + 20)
        if (!timescale) return null
        return duration / timescale
      }
      if (version === 1) {
        if (found + 36 > bytes.length) return null
        const timescale = bytes.readUInt32BE(found + 24)
        const duration = Number(bytes.readBigUInt64BE(found + 28))
        if (!timescale || !Number.isFinite(duration)) return null
        return duration / timescale
      }
    } catch {
      return null
    }
    searchFrom = found + 4
  }
  return null
}

export function buildMinimalMp4(durationSeconds: number, timescale = 1000): Buffer {
  const duration = Math.max(0, Math.round(durationSeconds * timescale))
  const mvhdPayload = Buffer.alloc(100)
  mvhdPayload.writeUInt32BE(0, 0)
  mvhdPayload.writeUInt32BE(0, 4)
  mvhdPayload.writeUInt32BE(0, 8)
  mvhdPayload.writeUInt32BE(timescale, 12)
  mvhdPayload.writeUInt32BE(duration, 16)
  mvhdPayload.writeUInt32BE(0x00010000, 20)
  const mvhd = box('mvhd', mvhdPayload)
  const moov = box('moov', mvhd)
  const ftypPayload = Buffer.alloc(16)
  ftypPayload.write('isom', 0, 4, 'ascii')
  ftypPayload.writeUInt32BE(0, 4)
  ftypPayload.write('isom', 8, 4, 'ascii')
  ftypPayload.write('mp41', 12, 4, 'ascii')
  const ftyp = box('ftyp', ftypPayload)
  return Buffer.concat([ftyp, moov])
}

function box(type: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + payload.length, 0)
  header.write(type, 4, 4, 'ascii')
  return Buffer.concat([header, payload])
}

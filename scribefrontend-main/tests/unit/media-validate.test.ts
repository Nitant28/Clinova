/**
 * Label: unit
 * Sniffs file bytes and enforces size/extension rules. No network.
 */
import {
  assertValidMediaFile,
  MediaValidationError,
  sniffKind,
} from '@/lib/media/validate'
import { MAX_IMAGE_BYTES, MAX_VIDEO_DURATION_SECONDS } from '@/lib/media/limits'
import { buildMinimalMp4 } from '@/lib/media/video-duration'

function jpegStub(size = 64) {
  const buf = Buffer.alloc(size, 0)
  buf[0] = 0xff
  buf[1] = 0xd8
  buf[2] = 0xff
  buf[3] = 0xe0
  return buf
}

function pdfStub() {
  return Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(32, 0x20)])
}

function mp4Stub() {
  const buf = Buffer.alloc(32, 0)
  buf.write('ftyp', 4, 'ascii')
  buf.write('isom', 8, 'ascii')
  return buf
}

describe('media validation (unit)', () => {
  it('detects jpeg/pdf/mp4 signatures', () => {
    expect(sniffKind(jpegStub())?.mime).toBe('image/jpeg')
    expect(sniffKind(pdfStub())?.mime).toBe('application/pdf')
    expect(sniffKind(mp4Stub())?.kind).toBe('video')
  })

  it('rejects spoofed MIME when bytes are jpeg', () => {
    expect(() =>
      assertValidMediaFile({
        bytes: jpegStub(),
        declaredMime: 'application/pdf',
        originalName: 'note.pdf',
      }),
    ).toThrow(MediaValidationError)
  })

  it('rejects oversized images', () => {
    expect(() =>
      assertValidMediaFile({
        bytes: jpegStub(MAX_IMAGE_BYTES + 1),
        declaredMime: 'image/jpeg',
        originalName: 'big.jpg',
      }),
    ).toThrow(/under 10 MB/)
  })

  it('rejects unknown signatures', () => {
    expect(() =>
      assertValidMediaFile({
        bytes: Buffer.from('MZ executable'),
        declaredMime: 'image/jpeg',
        originalName: 'x.jpg',
      }),
    ).toThrow(/Unsupported/)
  })

  it('rejects video longer than the server duration limit using file metadata', () => {
    expect(() =>
      assertValidMediaFile({
        bytes: buildMinimalMp4(MAX_VIDEO_DURATION_SECONDS + 1),
        declaredMime: 'video/mp4',
        originalName: 'long.mp4',
      }),
    ).toThrow(/180 seconds/)
  })

  it('accepts video within the duration limit and ignores a matching claim only after parsing the file', () => {
    const valid = assertValidMediaFile({
      bytes: buildMinimalMp4(12),
      declaredMime: 'video/mp4',
      originalName: 'ok.mp4',
      claimedDurationSeconds: 12,
    })
    expect(valid.kind).toBe('video')
    expect(valid.durationSeconds).toBe(12)
  })

  it('rejects a client-claimed duration that does not match the file', () => {
    expect(() =>
      assertValidMediaFile({
        bytes: buildMinimalMp4(12),
        declaredMime: 'video/mp4',
        originalName: 'ok.mp4',
        claimedDurationSeconds: 1,
      }),
    ).toThrow(/does not match/)
  })

  it('rejects video bytes with no parseable duration (fail closed)', () => {
    expect(() =>
      assertValidMediaFile({
        bytes: mp4Stub(),
        declaredMime: 'video/mp4',
        originalName: 'empty.mp4',
      }),
    ).toThrow(/Could not determine video duration/)
  })
})

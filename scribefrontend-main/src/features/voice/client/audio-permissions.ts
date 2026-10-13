import { PERMISSION_DENIED_MESSAGE, VoiceError } from '../errors'

export async function requestMicrophoneStream(
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream> = (c) =>
    navigator.mediaDevices.getUserMedia(c),
): Promise<MediaStream> {
  try {
    return await getUserMedia({ audio: true, video: false })
  } catch {
    throw new VoiceError('permission_denied', PERMISSION_DENIED_MESSAGE)
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop())
}

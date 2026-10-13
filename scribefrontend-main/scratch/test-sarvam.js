const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

async function testSarvam() {
  const apiKey = process.env.SARVAM_API_KEY;
  console.log('SARVAM_API_KEY present:', Boolean(apiKey));
  console.log('SARVAM_API_KEY length:', apiKey ? apiKey.length : 0);

  // Create a minimal 1-second silent WAV file (44 bytes header + silence)
  const sampleRate = 16000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const dataLength = sampleRate * 1 * (bitsPerSample / 8); // 1 second
  const buffer = Buffer.alloc(44 + dataLength);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // subchunk1size
  buffer.writeUInt16LE(1, 20);  // audio format (PCM)
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataLength, 40);

  const form = new FormData();
  const audioBlob = new Blob([buffer], { type: 'audio/wav' });
  form.append('file', audioBlob, 'test.wav');
  form.append('model', 'saaras:v4');
  form.append('with_diarization', 'true');

  try {
    const res = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
      },
      body: form,
    });

    console.log('Sarvam status:', res.status, res.statusText);
    const text = await res.text();
    console.log('Sarvam body:', text);
  } catch (err) {
    console.error('Sarvam fetch error:', err);
  }
}

testSarvam();

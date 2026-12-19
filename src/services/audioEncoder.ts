/**
 * Real Pure-TypeScript Audio Engine & PCM WAV Encoder.
 *
 * IMPORTANT HONESTY RULES:
 * - Web Speech API does NOT expose raw audio buffers -> NEVER fake WAV/MP3 export from Web Speech API.
 * - Real WAV export operates ONLY on genuine AudioBuffers/Blobs (recorded via microphone or uploaded files).
 * - Never renames extensions to pretend a file is MP3 when it is WebM/WAV.
 */

export function simpleScriptHash(text: string): string {
  const s = (text || '').trim();
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h${(hash >>> 0).toString(16)}`;
}

/**
 * Encodes an AudioBuffer (mono or stereo) into a genuine 16-bit PCM RIFF/WAVE Blob.
 */
export function encodeAudioBufferToWavBlob(
  buffer: AudioBuffer,
  targetSampleRate?: number,
): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const srcRate = buffer.sampleRate;
  const outRate = targetSampleRate && targetSampleRate > 0 ? targetSampleRate : srcRate;

  const ratio = srcRate / outRate;
  const outLength = Math.max(1, Math.floor(buffer.length / ratio));

  // Interleave & resample linearly
  const interleaved = new Float32Array(outLength * numChannels);
  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < outLength; i++) {
      const srcIdx = i * ratio;
      const idx0 = Math.floor(srcIdx);
      const idx1 = Math.min(channelData.length - 1, idx0 + 1);
      const frac = srcIdx - idx0;
      interleaved[i * numChannels + ch] =
        channelData[idx0] * (1 - frac) + channelData[idx1] * frac;
    }
  }

  const dataByteLength = interleaved.length * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(arrayBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF header
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');

  // fmt chunk
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * numChannels * 2, true); // ByteRate
  view.setUint16(32, numChannels * 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample

  // data chunk
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < interleaved.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, interleaved[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([arrayBuffer], {type: 'audio/wav'});
}

/**
 * Decodes any browser-supported audio Blob (WAV/MP3/WebM/OGG/M4A) into an AudioBuffer.
 */
export async function decodeBlobToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arr = await blob.arrayBuffer();
    return await ctx.decodeAudioData(arr.slice(0));
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Concatenates multiple AudioBuffers with configurable silence pauses (in ms) into a single real WAV Blob.
 */
export async function concatAudioBlobsToWav(
  items: Array<{blob: Blob; pauseAfterMs?: number}>,
  sampleRateHz: 16000 | 22050 | 44100 = 22050,
): Promise<{wavBlob: Blob; durationSec: number}> {
  if (items.length === 0) {
    throw new Error('Chưa có đoạn audio thật nào (ghi âm hoặc tải tệp lên) để ghép xuất WAV.');
  }

  const decoded: Array<{buffer: AudioBuffer; pauseAfterMs: number}> = [];
  for (const item of items) {
    const buf = await decodeBlobToAudioBuffer(item.blob);
    decoded.push({buffer: buf, pauseAfterMs: item.pauseAfterMs ?? 600});
  }

  const totalFrames = decoded.reduce((sum, d) => {
    const audioFrames = Math.ceil((d.buffer.duration || 0) * sampleRateHz);
    const pauseFrames = Math.ceil((d.pauseAfterMs / 1000) * sampleRateHz);
    return sum + audioFrames + pauseFrames;
  }, 0);

  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const offline = new OfflineAudioContext(1, Math.max(1, totalFrames), sampleRateHz);

  let cursorSec = 0;
  for (const d of decoded) {
    const src = offline.createBufferSource();
    src.buffer = d.buffer;
    src.connect(offline.destination);
    src.start(cursorSec);
    cursorSec += d.buffer.duration + d.pauseAfterMs / 1000;
  }

  const rendered = await offline.startRendering();
  const wavBlob = encodeAudioBufferToWavBlob(rendered, sampleRateHz);
  return {wavBlob, durationSec: Math.round(rendered.duration * 10) / 10};
}

/**
 * Trims an audio Blob between startSec and endSec and outputs a real WAV PCM Blob.
 */
export async function trimAudioBlobToWav(
  blob: Blob,
  startSec: number,
  endSec: number,
  sampleRateHz?: number,
): Promise<{wavBlob: Blob; durationSec: number}> {
  const src = await decodeBlobToAudioBuffer(blob);
  const clampedStart = Math.max(0, Math.min(src.duration, startSec));
  const clampedEnd = Math.max(clampedStart + 0.1, Math.min(src.duration, endSec));
  const lengthSec = clampedEnd - clampedStart;
  const targetRate = sampleRateHz || src.sampleRate;
  const frameCount = Math.max(1, Math.floor(lengthSec * targetRate));
  const offline = new OfflineAudioContext(Math.min(2, src.numberOfChannels), frameCount, targetRate);
  const node = offline.createBufferSource();
  node.buffer = src;
  node.connect(offline.destination);
  node.start(0, clampedStart, lengthSec);
  const rendered = await offline.startRendering();
  return {
    wavBlob: encodeAudioBufferToWavBlob(rendered, targetRate),
    durationSec: Math.round(rendered.duration * 10) / 10,
  };
}

export function triggerAudioDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

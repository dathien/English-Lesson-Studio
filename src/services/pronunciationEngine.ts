// Local-First, Zero-API-Cost Pronunciation Assessment Engine
// Tier 1: MediaRecorder + Web Audio API measurable acoustic analysis (RMS, speech activity, pitch contour F0) + IndexedDB blob persistence + Speech Synthesis
// Tier 2: Web Speech Recognition word-level transcript comparison (explicitly labeled, never fakes phoneme scores)
// Tier 3/4: Optional server-side AI analysis (/api/ai/pronunciation-assess) ONLY when online & enabled in Settings (Azure strictly opt-in)
// Tier 5: Honest offline recording fallback (listen, record, replay, submit for teacher rubric grading)

import {LocalDatabaseProvider} from '../providers/LocalDatabaseProvider';
import {loadServicePreferences} from '../providers/ServiceConnectionsProvider';

export type PronunciationMode = 'word' | 'sentence' | 'passage' | 'free';
export type EvaluationType = 'ai_pronunciation' | 'transcript_comparison' | 'offline_recording';
export type WordStatus = 'good' | 'practice' | 'fix' | 'missing' | 'extra' | 'insufficient';

export interface WordAssessmentItem {
  word: string;
  status: WordStatus;
  score?: number;
  phonemeIssue?: string;
  tipVi?: string;
}

export interface DeviceAudioCapabilities {
  hasWebAudio: boolean;
  hasMediaRecorder: boolean;
  hasWebSpeech: boolean;
  hasWasm: boolean;
  hasWebGPU: boolean;
}

export interface AudioQualityReport {
  durationSec: number;
  avgRms: number;
  peakRms: number;
  speechActivityRatio: number; // 0..1 fraction of frames with active voice
  pitchContourHz: number[]; // Real autocorrelation F0 samples (Hz) for intonation curve
  tooShort: boolean;
  tooQuiet: boolean;
  noisyBackground: boolean;
  qualityOk: boolean;
  warningVi?: string;
}

export interface PronunciationAssessmentResult {
  evaluationType: EvaluationType;
  evaluationLabelVi: string;
  honestNoticeVi: string;
  targetText: string;
  heardTranscript?: string;
  overallScore100?: number;
  scale10Score?: number;
  metrics: {
    accuracy?: number;
    fluency?: number;
    completeness?: number;
    prosody?: number;
    wordMatch?: number;
  };
  words: WordAssessmentItem[];
  strengthsVi: string[];
  improvementsVi: string[];
  summaryVi: string;
  audioQuality: AudioQualityReport;
  audioDataUrl: string;
  audioBlobId?: string;
  assessedAtMs: number;
}

export interface MinimalPairGroup {
  id: string;
  label: string;
  ipaPair: string;
  explanationVi: string;
  pairs: Array<{
    left: {word: string; ipa: string; meaningVi: string};
    right: {word: string; ipa: string; meaningVi: string};
  }>;
}

export function detectDeviceAudioCapabilities(): DeviceAudioCapabilities {
  if (typeof window === 'undefined') {
    return {
      hasWebAudio: false,
      hasMediaRecorder: false,
      hasWebSpeech: false,
      hasWasm: false,
      hasWebGPU: false,
    };
  }
  const win = window as unknown as Record<string, unknown>;
  return {
    hasWebAudio: Boolean(win.AudioContext || win.webkitAudioContext),
    hasMediaRecorder: typeof MediaRecorder !== 'undefined',
    hasWebSpeech: Boolean(win.SpeechRecognition || win.webkitSpeechRecognition),
    hasWasm: typeof WebAssembly === 'object',
    hasWebGPU: typeof navigator !== 'undefined' && 'gpu' in navigator,
  };
}

export const THPT_MINIMAL_PAIRS: MinimalPairGroup[] = [
  {
    id: 'long_short_i',
    label: 'Nguyên âm dài /iː/ và ngắn /ɪ/',
    ipaPair: '/iː/ – /ɪ/',
    explanationVi:
      '/iː/ kéo dài hơn và khóe miệng căng sang hai bên; /ɪ/ ngắn, thả lỏng môi và lưỡi hạ nhẹ.',
    pairs: [
      {left: {word: 'sheep', ipa: '/ʃiːp/', meaningVi: 'con cừu'}, right: {word: 'ship', ipa: '/ʃɪp/', meaningVi: 'con tàu'}},
      {left: {word: 'leave', ipa: '/liːv/', meaningVi: 'rời đi'}, right: {word: 'live', ipa: '/lɪv/', meaningVi: 'sinh sống'}},
      {left: {word: 'seat', ipa: '/siːt/', meaningVi: 'chỗ ngồi'}, right: {word: 'sit', ipa: '/sɪt/', meaningVi: 'ngồi'}},
      {left: {word: 'reach', ipa: '/riːtʃ/', meaningVi: 'vươn tới'}, right: {word: 'rich', ipa: '/rɪtʃ/', meaningVi: 'giàu có'}},
    ],
  },
  {
    id: 'ae_e',
    label: 'Nguyên âm /æ/ và /e/',
    ipaPair: '/æ/ – /e/',
    explanationVi:
      '/æ/ mở hàm rộng hơn và đầu lưỡi hạ thấp chạm răng dưới; /e/ mở miệng vừa phải, âm gọn.',
    pairs: [
      {left: {word: 'bad', ipa: '/bæd/', meaningVi: 'tệ'}, right: {word: 'bed', ipa: '/bed/', meaningVi: 'giường'}},
      {left: {word: 'man', ipa: '/mæn/', meaningVi: 'người đàn ông'}, right: {word: 'men', ipa: '/men/', meaningVi: 'những người đàn ông'}},
      {left: {word: 'pan', ipa: '/pæn/', meaningVi: 'cái chảo'}, right: {word: 'pen', ipa: '/pen/', meaningVi: 'cây bút'}},
      {left: {word: 'flash', ipa: '/flæʃ/', meaningVi: 'tia chớp'}, right: {word: 'flesh', ipa: '/fleʃ/', meaningVi: 'phần thịt'}},
    ],
  },
  {
    id: 'th_pair',
    label: 'Phụ âm răng /θ/ và /ð/',
    ipaPair: '/θ/ – /ð/',
    explanationVi:
      'Đặt nhẹ đầu lưỡi giữa hai hàm răng. /θ/ là âm vô thanh (chỉ bật luồng hơi); /ð/ là âm hữu thanh (rung dây thanh).',
    pairs: [
      {left: {word: 'think', ipa: '/θɪŋk/', meaningVi: 'suy nghĩ'}, right: {word: 'this', ipa: '/ðɪs/', meaningVi: 'cái này'}},
      {left: {word: 'bath', ipa: '/bɑːθ/', meaningVi: 'bồn tắm'}, right: {word: 'bathe', ipa: '/beɪð/', meaningVi: 'tắm rửa'}},
      {left: {word: 'breath', ipa: '/breθ/', meaningVi: 'hơi thở'}, right: {word: 'breathe', ipa: '/briːð/', meaningVi: 'hít thở'}},
      {left: {word: 'thank', ipa: '/θæŋk/', meaningVi: 'cảm ơn'}, right: {word: 'that', ipa: '/ðæt/', meaningVi: 'cái kia'}},
    ],
  },
  {
    id: 's_sh',
    label: 'Phụ âm xát /s/ và /ʃ/',
    ipaPair: '/s/ – /ʃ/',
    explanationVi:
      '/s/ cười nhẹ, đầu lưỡi gần lợi trên; /ʃ/ chu môi tròn về phía trước, luồng hơi dày hơn.',
    pairs: [
      {left: {word: 'see', ipa: '/siː/', meaningVi: 'nhìn thấy'}, right: {word: 'she', ipa: '/ʃiː/', meaningVi: 'cô ấy'}},
      {left: {word: 'same', ipa: '/seɪm/', meaningVi: 'giống nhau'}, right: {word: 'shame', ipa: '/ʃeɪm/', meaningVi: 'đáng tiếc'}},
      {left: {word: 'seat', ipa: '/siːt/', meaningVi: 'ghế ngồi'}, right: {word: 'sheet', ipa: '/ʃiːt/', meaningVi: 'tờ giấy'}},
      {left: {word: 'sign', ipa: '/saɪn/', meaningVi: 'dấu hiệu'}, right: {word: 'shine', ipa: '/ʃaɪn/', meaningVi: 'tỏa sáng'}},
    ],
  },
  {
    id: 'ch_dz',
    label: 'Phụ âm tắc-xát /tʃ/ và /dʒ/',
    ipaPair: '/tʃ/ – /dʒ/',
    explanationVi:
      'Cùng vị trí lưỡi chạm ngạc cứng nhưng /tʃ/ vô thanh (bật hơi mạnh), còn /dʒ/ hữu thanh (rung cổ họng).',
    pairs: [
      {left: {word: 'cheap', ipa: '/tʃiːp/', meaningVi: 'rẻ'}, right: {word: 'jeep', ipa: '/dʒiːp/', meaningVi: 'xe jeep'}},
      {left: {word: 'cherry', ipa: '/ˈtʃeri/', meaningVi: 'quả anh đào'}, right: {word: 'Jerry', ipa: '/ˈdʒeri/', meaningVi: 'tên riêng'}},
      {left: {word: 'rich', ipa: '/rɪtʃ/', meaningVi: 'giàu có'}, right: {word: 'ridge', ipa: '/rɪdʒ/', meaningVi: 'sống núi'}},
      {left: {word: 'match', ipa: '/mætʃ/', meaningVi: 'trận đấu'}, right: {word: 'badge', ipa: '/bædʒ/', meaningVi: 'huy hiệu'}},
    ],
  },
];

export function convertScore100To10(score100: number): number {
  return Math.round(Math.max(0, Math.min(100, score100)) * 0.1 * 10) / 10;
}

export function getScoreLevelMeta(score100?: number): {
  label: string;
  badgeClass: string;
  barClass: string;
} {
  if (typeof score100 !== 'number') {
    return {
      label: 'Chưa đủ dữ liệu',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      barClass: 'bg-slate-400',
    };
  }
  if (score100 >= 80) {
    return {
      label: 'Tốt',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      barClass: 'bg-emerald-500',
    };
  }
  if (score100 >= 60) {
    return {
      label: 'Cần luyện thêm',
      badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
      barClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Cần sửa',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    barClass: 'bg-rose-500',
  };
}

export function getWordStatusMeta(status: WordStatus): {
  label: string;
  chipClass: string;
  symbol: string;
} {
  switch (status) {
    case 'good':
      return {
        label: 'Tốt',
        chipClass: 'bg-emerald-50 text-emerald-900 border-emerald-300',
        symbol: '✓',
      };
    case 'practice':
      return {
        label: 'Cần luyện thêm',
        chipClass: 'bg-amber-50 text-amber-900 border-amber-300',
        symbol: '!',
      };
    case 'fix':
      return {
        label: 'Cần sửa',
        chipClass: 'bg-rose-50 text-rose-900 border-rose-300',
        symbol: '✕',
      };
    case 'missing':
      return {
        label: 'Thiếu từ',
        chipClass: 'bg-rose-50 text-rose-800 border-rose-300 line-through',
        symbol: '−',
      };
    case 'extra':
      return {
        label: 'Thừa từ',
        chipClass: 'bg-orange-50 text-orange-900 border-orange-300',
        symbol: '+',
      };
    default:
      return {
        label: 'Chưa đủ dữ liệu',
        chipClass: 'bg-slate-100 text-slate-700 border-slate-200',
        symbol: '?',
      };
  }
}

export function speakModelEnglish(
  text: string,
  accent: 'en-GB' | 'en-US' = 'en-GB',
  rate = 0.92,
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = accent;
  utter.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find((v) => v.lang.toLowerCase() === accent.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en'));
  if (preferred) utter.voice = preferred;
  window.speechSynthesis.speak(utter);
}

// Lightweight real autocorrelation fundamental frequency (F0) estimator for voiced frames
function estimatePitchHz(buffer: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < buffer.length; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / buffer.length);
  if (rms < 0.02) return null;

  const minLag = Math.floor(sampleRate / 380); // ~380 Hz max voice F0
  const maxLag = Math.min(Math.floor(sampleRate / 80), Math.floor(buffer.length / 2)); // ~80 Hz min
  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag < maxLag; lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < buffer.length - lag; i += 2) {
      const a = buffer[i];
      const b = buffer[i + lag];
      corr += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const normalized = denom > 0 ? corr / denom : 0;
    if (normalized > bestCorr) {
      bestCorr = normalized;
      bestLag = lag;
    }
  }

  if (bestLag > 0 && bestCorr > 0.6) {
    return Math.round(sampleRate / bestLag);
  }
  return null;
}

// ============================================================================
// Tier 1 + Tier 2 Recording Session (Web Audio API + optional Web Speech API)
// ============================================================================

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export interface RecordedPronunciationCapture {
  audioBlob: Blob;
  audioDataUrl: string;
  audioBase64: string;
  mimeType: string;
  quality: AudioQualityReport;
  browserTranscript: string;
}

export interface ActiveRecordingHandle {
  stop: () => Promise<RecordedPronunciationCapture>;
  cancel: () => void;
}

export async function startPronunciationRecording(
  accent: 'en-GB' | 'en-US',
  onLevel: (level: number) => void,
  onInterimTranscript?: (text: string) => void,
): Promise<ActiveRecordingHandle> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      'Trình duyệt hiện chưa hỗ trợ ghi âm micro. Hãy dùng Chrome hoặc Edge mới nhất.',
    );
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

  const recorder = mimeType ? new MediaRecorder(stream, {mimeType}) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  const startedAt = Date.now();

  let rmsSamples = 0;
  let rmsSum = 0;
  let peakRms = 0;
  let voicedSamples = 0;
  let highFloorSamples = 0;
  const rawPitchSamples: number[] = [];

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  let audioCtx: AudioContext | null = null;
  let rafId = 0;

  if (AudioCtx) {
    audioCtx = new AudioCtx();
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const floatData = new Float32Array(analyser.fftSize);
    let frameIdx = 0;

    const tick = () => {
      analyser.getFloatTimeDomainData(floatData);
      let sqSum = 0;
      for (let i = 0; i < floatData.length; i++) {
        sqSum += floatData[i] * floatData[i];
      }
      const rms = Math.sqrt(sqSum / floatData.length);
      rmsSamples++;
      rmsSum += rms;
      if (rms > peakRms) peakRms = rms;
      if (rms > 0.022) voicedSamples++;
      if (rms > 0.08) highFloorSamples++;

      // Sample F0 every 4 frames (~15 Hz) for intonation visualization
      if (frameIdx % 4 === 0 && audioCtx) {
        const f0 = estimatePitchHz(floatData, audioCtx.sampleRate);
        if (f0 !== null) rawPitchSamples.push(f0);
      }
      frameIdx++;

      onLevel(Math.min(100, Math.round(rms * 380)));
      rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  // Tier 2: Optional Web Speech API parallel transcript capture
  let browserTranscript = '';
  let recognition: BrowserSpeechRecognition | null = null;
  try {
    const SpeechRecCtor =
      (window as unknown as {SpeechRecognition?: new () => BrowserSpeechRecognition})
        .SpeechRecognition ||
      (window as unknown as {webkitSpeechRecognition?: new () => BrowserSpeechRecognition})
        .webkitSpeechRecognition;
    if (SpeechRecCtor) {
      recognition = new SpeechRecCtor();
      recognition.lang = accent;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          const item = ev.results[i]?.[0]?.transcript;
          if (item) parts.push(item.trim());
        }
        browserTranscript = parts.join(' ').trim();
        onInterimTranscript?.(browserTranscript);
      };
      recognition.onerror = () => {
        // Silent fallback if browser speech service is unavailable
      };
      recognition.start();
    }
  } catch {
    recognition = null;
  }

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start(200);

  const cleanupStreams = () => {
    if (rafId) cancelAnimationFrame(rafId);
    onLevel(0);
    stream.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => {});
    try {
      recognition?.stop();
    } catch {
      // Ignore recognition stop errors
    }
  };

  return {
    cancel: () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore
        }
      }
      cleanupStreams();
    },
    stop: () =>
      new Promise<RecordedPronunciationCapture>((resolve) => {
        recorder.onstop = () => {
          cleanupStreams();
          const durationSec = Math.max(0.1, Number(((Date.now() - startedAt) / 1000).toFixed(2)));
          const avgRms = rmsSamples > 0 ? Number((rmsSum / rmsSamples).toFixed(4)) : 0;
          const speechActivityRatio =
            rmsSamples > 0 ? Number((voicedSamples / rmsSamples).toFixed(2)) : 0;
          const tooShort = durationSec < 0.45;
          const tooQuiet = rmsSamples > 5 && peakRms < 0.025;
          const noisyBackground =
            rmsSamples > 15 && avgRms > 0.14 && highFloorSamples / rmsSamples > 0.85;

          // Downsample pitch contour to <= 40 smooth points
          const pitchContourHz: number[] = [];
          if (rawPitchSamples.length > 0) {
            const step = Math.max(1, Math.ceil(rawPitchSamples.length / 40));
            for (let i = 0; i < rawPitchSamples.length; i += step) {
              pitchContourHz.push(rawPitchSamples[i]);
            }
          }

          let warningVi: string | undefined;
          if (tooShort) {
            warningVi = 'Bản ghi quá ngắn (< 0,5 giây). Hãy bấm ghi âm và đọc rõ toàn bộ nội dung.';
          } else if (tooQuiet) {
            warningVi = 'Âm lượng thu vào quá nhỏ. Hãy đưa micro lại gần hơn và đọc to, rõ hơn.';
          } else if (noisyBackground) {
            warningVi =
              'Môi trường xung quanh có nhiều tiếng ồn nền. Hãy thử lại ở nơi yên tĩnh hơn.';
          }

          const quality: AudioQualityReport = {
            durationSec,
            avgRms,
            peakRms: Number(peakRms.toFixed(4)),
            speechActivityRatio,
            pitchContourHz,
            tooShort,
            tooQuiet,
            noisyBackground,
            qualityOk: !tooShort && !tooQuiet,
            warningVi,
          };

          const actualMime = recorder.mimeType || mimeType || 'audio/webm';
          const audioBlob = new Blob(chunks, {type: actualMime});
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const commaIdx = dataUrl.indexOf(',');
            const audioBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
            resolve({
              audioBlob,
              audioDataUrl: dataUrl,
              audioBase64,
              mimeType: actualMime.split(';')[0] || 'audio/webm',
              quality,
              browserTranscript,
            });
          };
          reader.readAsDataURL(audioBlob);
        };

        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          cleanupStreams();
        }
      }),
  };
}

// ============================================================================
// Tier 2 Honest Transcript Comparison (NEVER fakes phoneme/prosody scores!)
// ============================================================================

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function buildTranscriptComparisonResult(
  targetText: string,
  capture: RecordedPronunciationCapture,
  audioBlobId?: string,
): PronunciationAssessmentResult {
  const targetTokens = normalizeTokens(targetText);
  const spokenTokens = normalizeTokens(capture.browserTranscript);

  if (spokenTokens.length === 0) {
    return {
      evaluationType: 'offline_recording',
      evaluationLabelVi: 'Ghi âm & phân tích âm học cục bộ (Ngoại tuyến)',
      honestNoticeVi:
        'Bản ghi âm đã được lưu cục bộ trong IndexedDB kèm chỉ số âm học thực tế. Bạn có thể nghe lại, đối chiếu với giọng mẫu hoặc nộp giáo viên chấm theo thang tiêu chí.',
      targetText,
      metrics: {},
      words: targetTokens.map((w) => ({word: w, status: 'insufficient'})),
      strengthsVi:
        capture.quality.speechActivityRatio >= 0.45
          ? ['Âm lượng và nhịp nói ổn định trong suốt bản ghi âm.']
          : [],
      improvementsVi: [
        'Nghe lại bản ghi âm của bạn và đối chiếu với giọng mẫu Anh-Anh / Anh-Mỹ.',
        'Đảm bảo nói rõ âm cuối và đúng trọng âm từ.',
      ],
      summaryVi:
        'Đã lưu bản ghi âm hợp lệ trên thiết bị. Chưa đủ dữ liệu lời nói để đối chiếu từ tự động.',
      audioQuality: capture.quality,
      audioDataUrl: capture.audioDataUrl,
      audioBlobId,
      assessedAtMs: Date.now(),
    };
  }

  const spokenCounts = new Map<string, number>();
  for (const w of spokenTokens) {
    spokenCounts.set(w, (spokenCounts.get(w) || 0) + 1);
  }

  let matched = 0;
  const words: WordAssessmentItem[] = [];
  const usedSpoken = new Map<string, number>();

  for (const tw of targetTokens) {
    const avail = (spokenCounts.get(tw) || 0) - (usedSpoken.get(tw) || 0);
    if (avail > 0) {
      matched++;
      usedSpoken.set(tw, (usedSpoken.get(tw) || 0) + 1);
      words.push({word: tw, status: 'good'});
    } else {
      words.push({
        word: tw,
        status: 'missing',
        tipVi: `Không nhận diện thấy từ "${tw}" trong lời đọc.`,
      });
    }
  }

  for (const sw of spokenTokens) {
    const used = usedSpoken.get(sw) || 0;
    if (used > 0) {
      usedSpoken.set(sw, used - 1);
    } else {
      words.push({
        word: sw,
        status: 'extra',
        tipVi: `Từ thừa hoặc nhận diện nhầm: "${sw}".`,
      });
    }
  }

  const wordMatch = targetTokens.length > 0 ? Math.round((matched / targetTokens.length) * 100) : 0;

  return {
    evaluationType: 'transcript_comparison',
    evaluationLabelVi: 'Đối chiếu nội dung nói (Trình duyệt cục bộ)',
    honestNoticeVi:
      'Đây là kết quả đối chiếu từ vựng đã đọc qua nhận diện giọng nói trình duyệt (không thay thế chấm âm vị chuyên sâu). Bạn có thể nghe lại bản ghi để tự kiểm tra trọng âm và ngữ điệu.',
    targetText,
    heardTranscript: capture.browserTranscript,
    overallScore100: wordMatch,
    scale10Score: convertScore100To10(wordMatch),
    metrics: {
      wordMatch,
    },
    words,
    strengthsVi:
      matched > 0
        ? [`Nhận diện khớp ${matched}/${targetTokens.length} từ theo nội dung mẫu.`]
        : [],
    improvementsVi:
      matched < targetTokens.length
        ? ['Đọc lại chậm và rõ hơn các từ được đánh dấu thiếu hoặc chưa khớp, chú ý âm cuối.']
        : ['Nội dung đã khớp đủ từ. Nghe lại bản ghi và quan sát đường cao độ để hoàn thiện ngữ điệu.'],
    summaryVi: `Đối chiếu nội dung nói khớp ${matched}/${targetTokens.length} từ (${wordMatch}%).`,
    audioQuality: capture.quality,
    audioDataUrl: capture.audioDataUrl,
    audioBlobId,
    assessedAtMs: Date.now(),
  };
}

// ============================================================================
// Main Local-First Hybrid Orchestrator
// ============================================================================

export async function assessPronunciationHybrid(params: {
  targetText: string;
  ipa?: string;
  accent: 'en-GB' | 'en-US';
  mode: PronunciationMode;
  capture: RecordedPronunciationCapture;
}): Promise<PronunciationAssessmentResult> {
  const {targetText, ipa, accent, mode, capture} = params;

  // Persist binary audio blob in IndexedDB (NEVER localStorage)
  let audioBlobId: string | undefined;
  try {
    const blobKey = `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    audioBlobId = await LocalDatabaseProvider.saveAudioBlob(blobKey, capture.audioBlob);
  } catch {
    audioBlobId = undefined;
  }

  // Tier 1 quality gate: refuse to fabricate scores for silent or too-short recordings
  if (!capture.quality.qualityOk) {
    return {
      evaluationType: 'offline_recording',
      evaluationLabelVi: 'Chưa đủ dữ liệu âm thanh để đánh giá',
      honestNoticeVi:
        capture.quality.warningVi ||
        'Âm thanh thu vào chưa đạt yêu cầu. Vui lòng kiểm tra micro và đọc lại rõ ràng.',
      targetText,
      metrics: {},
      words: normalizeTokens(targetText).map((w) => ({word: w, status: 'insufficient'})),
      strengthsVi: [],
      improvementsVi: [
        capture.quality.warningVi || 'Kiểm tra quyền micro và đọc rõ toàn bộ từ/câu.',
      ],
      summaryVi: 'Chưa đủ dữ liệu âm thanh đạt chuẩn để chấm điểm.',
      audioQuality: capture.quality,
      audioDataUrl: capture.audioDataUrl,
      audioBlobId,
      assessedAtMs: Date.now(),
    };
  }

  // Optional Tier 3/4: Server-side AI ONLY when online AND enabled in Settings
  const prefs = loadServicePreferences();
  if (prefs.optionalAiEnabled && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const resp = await fetch('/api/ai/pronunciation-assess', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          audioBase64: capture.audioBase64,
          mimeType: capture.mimeType,
          targetText,
          ipa: ipa || '',
          accent,
          mode,
          durationSec: capture.quality.durationSec,
          allowAzureOptIn: prefs.azureSpeechOptIn,
        }),
      });

      if (resp.ok) {
        const json = await resp.json();
        if (json?.ok && json.data) {
          const d = json.data;
          const overall =
            typeof d.overallScore === 'number'
              ? Math.max(0, Math.min(100, Math.round(d.overallScore)))
              : undefined;
          return {
            evaluationType: 'ai_pronunciation',
            evaluationLabelVi:
              json.provider === 'azure'
                ? 'Đánh giá phát âm chuyên sâu (Azure Speech)'
                : 'Đánh giá phát âm AI (Phân tích âm thanh trực tiếp)',
            honestNoticeVi:
              'Kết quả được phân tích trực tiếp từ tệp ghi âm của bạn. Giáo viên có toàn quyền điều chỉnh điểm chính thức khi chấm bài tập.',
            targetText,
            heardTranscript:
              typeof d.heardTranscript === 'string' ? d.heardTranscript : capture.browserTranscript,
            overallScore100: overall,
            scale10Score: typeof overall === 'number' ? convertScore100To10(overall) : undefined,
            metrics: {
              ...(typeof d.accuracyScore === 'number' ? {accuracy: Math.round(d.accuracyScore)} : {}),
              ...(typeof d.fluencyScore === 'number' ? {fluency: Math.round(d.fluencyScore)} : {}),
              ...(typeof d.completenessScore === 'number'
                ? {completeness: Math.round(d.completenessScore)}
                : {}),
              ...(typeof d.prosodyScore === 'number' ? {prosody: Math.round(d.prosodyScore)} : {}),
            },
            words: Array.isArray(d.words)
              ? d.words.map((w: Record<string, unknown>) => ({
                  word: String(w.word || ''),
                  status: (['good', 'practice', 'fix', 'missing', 'extra'].includes(String(w.status))
                    ? String(w.status)
                    : 'insufficient') as WordStatus,
                  score: typeof w.score === 'number' ? Math.round(w.score) : undefined,
                  phonemeIssue: typeof w.phonemeIssue === 'string' ? w.phonemeIssue : undefined,
                  tipVi: typeof w.tipVi === 'string' ? w.tipVi : undefined,
                }))
              : [],
            strengthsVi: Array.isArray(d.strengthsVi) ? d.strengthsVi.map(String) : [],
            improvementsVi: Array.isArray(d.improvementsVi) ? d.improvementsVi.map(String) : [],
            summaryVi:
              typeof d.summaryVi === 'string' && d.summaryVi
                ? d.summaryVi
                : 'Đã hoàn tất phân tích bản ghi âm.',
            audioQuality: capture.quality,
            audioDataUrl: capture.audioDataUrl,
            audioBlobId,
            assessedAtMs: Date.now(),
          };
        }
      }
    } catch {
      // Gracefully fall back to local Tier 2 / Tier 5 below
    }
  }

  // Tier 2 / Tier 5 Local-First honest evaluation
  return buildTranscriptComparisonResult(targetText, capture, audioBlobId);
}

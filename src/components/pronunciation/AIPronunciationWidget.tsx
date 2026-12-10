import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import {
  assessPronunciationHybrid,
  getScoreLevelMeta,
  getWordStatusMeta,
  speakModelEnglish,
  startPronunciationRecording,
  THPT_MINIMAL_PAIRS,
  type ActiveRecordingHandle,
  type PronunciationAssessmentResult,
  type PronunciationMode,
} from '../../services/pronunciationEngine';

export interface AIPronunciationWidgetProps {
  initialMode?: PronunciationMode;
  initialText?: string;
  initialIpa?: string;
  initialMeaningVi?: string;
  initialAccent?: 'en-GB' | 'en-US';
  allowFreePractice?: boolean;
  showMinimalPairs?: boolean;
  compact?: boolean;
  darkSurface?: boolean;
  onAssessmentComplete?: (result: PronunciationAssessmentResult) => void;
  onAssignCustomText?: (text: string, mode: PronunciationMode, accent: 'en-GB' | 'en-US') => void;
}

function splitPassageIntoSentences(passage: string): string[] {
  return passage
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export const AIPronunciationWidget: React.FC<AIPronunciationWidgetProps> = ({
  initialMode = 'word',
  initialText = 'environment',
  initialIpa = '/ɪnˈvaɪrənmənt/',
  initialMeaningVi = 'môi trường',
  initialAccent = 'en-GB',
  allowFreePractice = true,
  showMinimalPairs = true,
  compact = false,
  darkSurface = false,
  onAssessmentComplete,
  onAssignCustomText,
}) => {
  const [mode, setMode] = useState<PronunciationMode>(initialMode);
  const [accent, setAccent] = useState<'en-GB' | 'en-US'>(initialAccent);
  const [slowMode, setSlowMode] = useState(false);
  const [targetText, setTargetText] = useState(initialText);
  const [freeDraft, setFreeDraft] = useState(initialText);
  const [selectedSentenceIdx, setSelectedSentenceIdx] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'practice' | 'minimal_pairs'>('practice');

  const [isRecording, setIsRecording] = useState(false);
  const [isAssessing, setIsAssessing] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PronunciationAssessmentResult | null>(null);

  const recordingRef = useRef<ActiveRecordingHandle | null>(null);

  useEffect(() => {
    setTargetText(initialText);
    setFreeDraft(initialText);
    setSelectedSentenceIdx(null);
    setResult(null);
  }, [initialText]);

  useEffect(() => {
    return () => {
      recordingRef.current?.cancel();
    };
  }, []);

  const passageSentences = useMemo(
    () => (mode === 'passage' ? splitPassageIntoSentences(targetText) : []),
    [mode, targetText],
  );

  const activePracticeText = useMemo(() => {
    if (mode === 'passage' && selectedSentenceIdx !== null && passageSentences[selectedSentenceIdx]) {
      return passageSentences[selectedSentenceIdx];
    }
    return targetText.trim();
  }, [mode, selectedSentenceIdx, passageSentences, targetText]);

  const handleStartStop = async () => {
    setErrorMsg(null);
    if (isRecording && recordingRef.current) {
      setIsRecording(false);
      setIsAssessing(true);
      try {
        const capture = await recordingRef.current.stop();
        recordingRef.current = null;
        const assessed = await assessPronunciationHybrid({
          targetText: activePracticeText,
          ipa: mode === 'word' ? initialIpa : undefined,
          accent,
          mode,
          capture,
        });
        setResult(assessed);
        onAssessmentComplete?.(assessed);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể phân tích bản ghi âm lúc này.');
      } finally {
        setIsAssessing(false);
      }
      return;
    }

    if (!activePracticeText) {
      setErrorMsg('Vui lòng nhập từ, câu hoặc đoạn văn tiếng Anh trước khi ghi âm.');
      return;
    }

    setResult(null);
    setInterimText('');
    try {
      const handle = await startPronunciationRecording(accent, setMicLevel, setInterimText);
      recordingRef.current = handle;
      setIsRecording(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể truy cập micro. Vui lòng cấp quyền micro trong trình duyệt.',
      );
    }
  };

  const applyFreeText = () => {
    const cleaned = freeDraft.trim();
    if (!cleaned) return;
    setTargetText(cleaned);
    setSelectedSentenceIdx(null);
    setResult(null);
    const wordCount = cleaned.split(/\s+/).length;
    if (wordCount <= 2) setMode('word');
    else if (splitPassageIntoSentences(cleaned).length >= 2) setMode('passage');
    else setMode('sentence');
  };

  const scoreMeta = getScoreLevelMeta(result?.overallScore100);
  const surfaceClass = darkSurface
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';

  return (
    <div className={`rounded-2xl border ${compact ? 'p-4' : 'p-5'} space-y-4 ${surfaceClass}`}>
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-base leading-tight">
              Luyện &amp; Đánh giá Phát âm Tiếng Anh
            </h4>
            <p className={`text-sm ${darkSurface ? 'text-slate-400' : 'text-slate-600'}`}>
              Nghe giọng chuẩn · Ghi âm trực tiếp · Phân tích lỗi và hướng dẫn sửa
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {showMinimalPairs && (
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('practice')}
                className={`px-3 py-1 rounded-lg text-sm font-semibold transition ${
                  activeTab === 'practice'
                    ? 'bg-white text-[#2563EB] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Luyện đọc
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('minimal_pairs')}
                className={`px-3 py-1 rounded-lg text-sm font-semibold transition ${
                  activeTab === 'minimal_pairs'
                    ? 'bg-white text-[#2563EB] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cặp âm dễ nhầm
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setAccent((a) => (a === 'en-GB' ? 'en-US' : 'en-GB'))}
            className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-sm font-semibold text-[#1E40AF] hover:bg-blue-100"
          >
            {accent === 'en-GB' ? 'Anh-Anh (UK)' : 'Anh-Mỹ (US)'}
          </button>
          <button
            type="button"
            onClick={() => setSlowMode((s) => !s)}
            className={`px-3 py-1.5 rounded-xl border text-sm font-semibold ${
              slowMode
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {slowMode ? 'Chậm 0.7x' : 'Chuẩn 1.0x'}
          </button>
        </div>
      </div>

      {activeTab === 'minimal_pairs' && showMinimalPairs ? (
        <div className="space-y-3">
          {THPT_MINIMAL_PAIRS.map((group) => (
            <div
              key={group.id}
              className={`rounded-xl border p-3.5 space-y-2 ${
                darkSurface ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-base text-[#1E40AF]">
                  {group.label} <span className="font-ipa ml-1">{group.ipaPair}</span>
                </div>
              </div>
              <p className={`text-sm ${darkSurface ? 'text-slate-300' : 'text-slate-600'}`}>
                {group.explanationVi}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {group.pairs.map((pair, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                      darkSurface ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        speakModelEnglish(pair.left.word, accent, slowMode ? 0.72 : 0.92);
                        setTargetText(pair.left.word);
                        setFreeDraft(pair.left.word);
                        setMode('word');
                        setActiveTab('practice');
                      }}
                      className="text-left hover:text-[#2563EB] flex-1"
                    >
                      <div className="font-bold flex items-center gap-1">
                        <Volume2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                        {pair.left.word}
                      </div>
                      <div className="font-ipa text-sm text-slate-500">
                        {pair.left.ipa} · {pair.left.meaningVi}
                      </div>
                    </button>
                    <span className="text-slate-400 font-semibold">vs</span>
                    <button
                      type="button"
                      onClick={() => {
                        speakModelEnglish(pair.right.word, accent, slowMode ? 0.72 : 0.92);
                        setTargetText(pair.right.word);
                        setFreeDraft(pair.right.word);
                        setMode('word');
                        setActiveTab('practice');
                      }}
                      className="text-right hover:text-[#059669] flex-1"
                    >
                      <div className="font-bold inline-flex items-center gap-1 justify-end">
                        {pair.right.word}
                        <Volume2 className="w-4 h-4 text-[#059669] shrink-0" />
                      </div>
                      <div className="font-ipa text-sm text-slate-500">
                        {pair.right.ipa} · {pair.right.meaningVi}
                      </div>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Free Practice Input */}
          {allowFreePractice && (
            <div
              className={`rounded-xl border p-3.5 space-y-2.5 ${
                darkSurface ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold">
                  Nhập từ, cụm từ, câu hoặc đoạn văn muốn luyện phát âm:
                </label>
                {onAssignCustomText && targetText.trim() && (
                  <button
                    type="button"
                    onClick={() => onAssignCustomText(targetText.trim(), mode, accent)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <Send className="w-4 h-4" />
                    Giao bài tập phát âm này
                  </button>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <textarea
                  rows={2}
                  value={freeDraft}
                  onChange={(e) => setFreeDraft(e.target.value)}
                  placeholder="Ví dụ: Sustainable energy reduces greenhouse gas emissions in modern cities."
                  className={`flex-1 rounded-xl border px-3 py-2 text-base outline-none focus:border-[#2563EB] ${
                    darkSurface
                      ? 'border-slate-600 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
                <button
                  type="button"
                  onClick={applyFreeText}
                  className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] self-start sm:self-stretch whitespace-nowrap"
                >
                  Tạo bài luyện
                </button>
              </div>
            </div>
          )}

          {/* Target Text Card */}
          <div
            className={`rounded-2xl border p-4 space-y-3 ${
              darkSurface ? 'border-blue-800 bg-blue-950/30' : 'border-blue-200 bg-blue-50/50'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="text-sm font-semibold text-[#2563EB]">
                  {mode === 'word'
                    ? 'Luyện phát âm từ vựng'
                    : mode === 'passage'
                      ? 'Luyện đọc đoạn văn (bấm vào từng câu để luyện lại câu đó)'
                      : 'Luyện đọc câu'}
                </div>

                {mode === 'passage' && passageSentences.length > 1 ? (
                  <div className="space-y-1.5 pt-1">
                    {passageSentences.map((sent, idx) => {
                      const active = selectedSentenceIdx === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setSelectedSentenceIdx((prev) => (prev === idx ? null : idx))
                          }
                          className={`block w-full text-left rounded-xl px-3 py-2 border transition ${
                            active
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : darkSurface
                                ? 'bg-slate-900/70 border-slate-700 hover:border-blue-500'
                                : 'bg-white border-slate-200 hover:border-blue-400'
                          }`}
                        >
                          <span className="font-semibold mr-1.5">Câu {idx + 1}:</span>
                          {sent}
                        </button>
                      );
                    })}
                    {selectedSentenceIdx !== null && (
                      <button
                        type="button"
                        onClick={() => setSelectedSentenceIdx(null)}
                        className="text-sm font-semibold text-[#2563EB] hover:underline"
                      >
                        Luyện lại cả đoạn văn
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-xl sm:text-2xl font-bold leading-snug break-words">
                    {activePracticeText}
                  </div>
                )}

                {mode === 'word' && initialIpa && targetText === initialText && (
                  <div className="flex flex-wrap items-center gap-2 text-base">
                    <span className="font-ipa font-semibold text-[#0284C7]">{initialIpa}</span>
                    {initialMeaningVi && (
                      <span className={darkSurface ? 'text-slate-300' : 'text-slate-600'}>
                        · {initialMeaningVi}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  speakModelEnglish(activePracticeText, accent, slowMode ? 0.72 : 0.94)
                }
                className="inline-flex items-center gap-2 rounded-xl bg-white border border-blue-200 px-4 py-2.5 text-sm font-bold text-[#1E40AF] hover:bg-blue-50 shrink-0 shadow-xs"
              >
                <Volume2 className="w-5 h-5" />
                Nghe giọng mẫu
              </button>
            </div>

            {/* Record / Stop Action Row */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartStop}
                disabled={isAssessing}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white transition shadow-sm disabled:opacity-60 ${
                  isRecording
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-gradient-to-r from-[#2563EB] to-[#1E40AF] hover:opacity-95'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-5 h-5" />
                    Dừng &amp; Chấm phát âm
                  </>
                ) : isAssessing ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    Đang phân tích bản ghi âm...
                  </>
                ) : (
                  <>
                    <Mic className="w-5 h-5" />
                    Bắt đầu đọc &amp; Ghi âm
                  </>
                )}
              </button>

              {isRecording && (
                <div className="flex-1 min-w-[180px] space-y-1">
                  <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-75"
                      style={{width: `${Math.max(8, micLevel)}%`}}
                    />
                  </div>
                  <div className="text-sm text-slate-600 truncate">
                    {interimText ? `Đang nghe: "${interimText}"` : 'Đang thu âm từ micro...'}
                  </div>
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Assessment Result Panel */}
          {result && (
            <div
              className={`rounded-2xl border p-4 space-y-4 ${
                darkSurface ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              {/* Honest Evaluation Type Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
                <div>
                  <div className="text-sm font-bold text-[#1E40AF]">
                    {result.evaluationLabelVi}
                  </div>
                  <p className={`text-sm mt-0.5 ${darkSurface ? 'text-slate-300' : 'text-slate-600'}`}>
                    {result.honestNoticeVi}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {typeof result.overallScore100 === 'number' && (
                    <div className="text-right">
                      <div className="text-2xl font-extrabold font-mono-tabular text-[#0F172A] dark:text-white">
                        {result.overallScore100}/100
                      </div>
                      {typeof result.scale10Score === 'number' && (
                        <div className="text-sm font-semibold text-[#2563EB]">
                          Quy đổi: {result.scale10Score}/10 điểm
                        </div>
                      )}
                    </div>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-sm font-bold ${scoreMeta.badgeClass}`}
                  >
                    {scoreMeta.label}
                  </span>
                </div>
              </div>

              {/* Audio Playback & Quality Warning */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-semibold">
                    Bản ghi của bạn ({result.audioQuality.durationSec}s):
                  </span>
                  {result.heardTranscript && (
                    <span className="text-slate-600">
                      Nội dung nghe được: <strong>&ldquo;{result.heardTranscript}&rdquo;</strong>
                    </span>
                  )}
                </div>
                <audio controls src={result.audioDataUrl} className="w-full h-10" />

                {/* Real Measured Acoustic Metrics & Pitch Intonation Contour (Web Audio API) */}
                <div
                  className={`rounded-xl border p-3 space-y-2 ${
                    darkSurface ? 'border-slate-700 bg-slate-900/70' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
                    <span>Chỉ số âm học đo thực tế (Web Audio)</span>
                    <div className="flex flex-wrap items-center gap-3 font-mono-tabular">
                      <span>Thời lượng: {result.audioQuality.durationSec}s</span>
                      <span>
                        Nhịp nói liên tục: {Math.round(result.audioQuality.speechActivityRatio * 100)}%
                      </span>
                      {result.audioQuality.pitchContourHz.length >= 2 && (
                        <span>
                          Cao độ: {Math.min(...result.audioQuality.pitchContourHz)}–
                          {Math.max(...result.audioQuality.pitchContourHz)} Hz
                        </span>
                      )}
                    </div>
                  </div>
                  {result.audioQuality.pitchContourHz.length >= 2 && (() => {
                    const pts = result.audioQuality.pitchContourHz;
                    const minHz = Math.max(70, Math.min(...pts) - 15);
                    const maxHz = Math.max(minHz + 40, Math.max(...pts) + 15);
                    const poly = pts
                      .map((hz, i) => {
                        const x = (i / Math.max(1, pts.length - 1)) * 320;
                        const y = 44 - ((hz - minHz) / (maxHz - minHz)) * 38;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <div className="space-y-1">
                        <svg
                          viewBox="0 0 320 48"
                          className="w-full h-12 rounded-lg bg-blue-50/60 border border-blue-100"
                          aria-label="Đường cao độ ngữ điệu giọng nói"
                        >
                          <polyline
                            fill="none"
                            stroke="#2563EB"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={poly}
                          />
                        </svg>
                        <div className="text-xs text-slate-500">
                          Đường cao độ ngữ điệu (F0) đo trực tiếp từ giọng đọc của bạn — hữu ích khi luyện lên/xuống giọng ở cuối câu.
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {result.audioQuality.warningVi && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {result.audioQuality.warningVi}
                  </div>
                )}
              </div>

              {/* Only display metrics genuinely evaluated */}
              {Object.keys(result.metrics).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    {key: 'accuracy', label: 'Độ chính xác âm', val: result.metrics.accuracy},
                    {key: 'fluency', label: 'Độ trôi chảy', val: result.metrics.fluency},
                    {key: 'completeness', label: 'Độ đầy đủ', val: result.metrics.completeness},
                    {key: 'prosody', label: 'Ngữ điệu & trọng âm', val: result.metrics.prosody},
                    {key: 'wordMatch', label: 'Độ khớp từ đã đọc', val: result.metrics.wordMatch},
                  ]
                    .filter((m) => typeof m.val === 'number')
                    .map((m) => {
                      const meta = getScoreLevelMeta(m.val);
                      return (
                        <div
                          key={m.key}
                          className={`rounded-xl border p-3 space-y-1.5 ${
                            darkSurface ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="text-sm font-semibold text-slate-600">{m.label}</div>
                          <div className="text-xl font-extrabold font-mono-tabular">{m.val}%</div>
                          <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full ${meta.barClass}`}
                              style={{width: `${m.val}%`}}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Word-level color + symbol + text label highlights */}
              {result.words.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-bold">
                    Phân tích từng từ (bấm vào từ để nghe lại giọng mẫu):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.words.map((w, i) => {
                      const meta = getWordStatusMeta(w.status);
                      return (
                        <button
                          key={`${w.word}-${i}`}
                          type="button"
                          onClick={() => speakModelEnglish(w.word, accent, 0.8)}
                          title={w.tipVi || `${w.word}: ${meta.label}`}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-base font-semibold transition hover:opacity-90 ${meta.chipClass}`}
                        >
                          <span aria-hidden="true">{meta.symbol}</span>
                          <span>{w.word}</span>
                          <span className="text-xs opacity-80">({meta.label})</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="space-y-1.5 pt-1">
                    {result.words
                      .filter((w) => w.phonemeIssue || w.tipVi)
                      .slice(0, 6)
                      .map((w, i) => (
                        <div
                          key={`tip-${i}`}
                          className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-800"
                        >
                          <strong className="text-[#1E40AF]">{w.word}</strong>
                          {w.phonemeIssue ? ` (${w.phonemeIssue})` : ''}: {w.tipVi}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Actionable Vietnamese Feedback */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {result.strengthsVi.length > 0 && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1">
                    <div className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Điểm tốt
                    </div>
                    <ul className="list-disc pl-5 text-sm text-emerald-900 space-y-0.5">
                      {result.strengthsVi.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.improvementsVi.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1">
                    <div className="text-sm font-bold text-amber-950">Hướng dẫn sửa cụ thể</div>
                    <ul className="list-disc pl-5 text-sm text-amber-950 space-y-0.5">
                      {result.improvementsVi.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

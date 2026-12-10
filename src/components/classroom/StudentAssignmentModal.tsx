import React, {useEffect, useMemo, useRef, useState} from 'react';
import {CheckCircle2, Clock, Headphones, Send, Volume2, X} from 'lucide-react';
import type {
  AssignmentSubmission,
  ClassAssignment,
  PronunciationSummaryRecord,
} from '../../types/classroom';
import {
  evaluateAssignmentSubmission,
  submitStudentAssignment,
} from '../../services/classroomStore';
import {RenderFormattedText} from '../../utils/richText';
import {speakModelEnglish} from '../../services/pronunciationEngine';
import {AIPronunciationWidget} from '../pronunciation/AIPronunciationWidget';

interface StudentAssignmentModalProps {
  assignment: ClassAssignment;
  studentUid: string;
  studentName: string;
  parentUids?: string[];
  existingAttemptsCount: number;
  onClose: () => void;
  onSubmitted: (submission: AssignmentSubmission, synced: boolean) => void;
}

export const StudentAssignmentModal: React.FC<StudentAssignmentModalProps> = ({
  assignment,
  studentUid,
  studentName,
  parentUids,
  existingAttemptsCount,
  onClose,
  onSubmitted,
}) => {
  const snapshot = assignment.contentSnapshot;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [writingText, setWritingText] = useState('');
  const [speakingAudioUrl, setSpeakingAudioUrl] = useState('');
  const [pronSummary, setPronSummary] = useState<PronunciationSummaryRecord | undefined>(undefined);
  const [playsUsed, setPlaysUsed] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [resultState, setResultState] = useState<{
    submission: AssignmentSubmission;
    synced: boolean;
    evalDetails: ReturnType<typeof evaluateAssignmentSubmission>;
  } | null>(null);

  const startedAtRef = useRef(Date.now());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [remainingSec, setRemainingSec] = useState<number | null>(
    assignment.timeLimitMin ? assignment.timeLimitMin * 60 : null,
  );

  const questions = useMemo(() => {
    const base = [...(snapshot.questions || [])];
    if (assignment.shuffleQuestions) {
      base.sort((a, b) => a.id.localeCompare(b.id));
    }
    return base;
  }, [snapshot.questions, assignment.shuffleQuestions]);

  const maxPlays = assignment.listeningMaxPlays || snapshot.audio?.maxPlays || 0;
  const wordCount = useMemo(
    () => (writingText.trim() ? writingText.trim().split(/\s+/).length : 0),
    [writingText],
  );

  const handleSubmit = async () => {
    if (submitting || resultState) return;
    setSubmitting(true);
    try {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      const evalDetails = evaluateAssignmentSubmission(assignment, answers);
      const {submission, synced} = await submitStudentAssignment({
        assignment,
        studentUid,
        studentName,
        parentUids,
        attemptNumber: existingAttemptsCount + 1,
        answers,
        writingText,
        speakingAudioUrl,
        pronunciationSummary: pronSummary,
        durationSec,
      });
      setResultState({submission, synced, evalDetails});
      onSubmitted(submission, synced);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (remainingSec === null || resultState) return;
    if (remainingSec <= 0) {
      void handleSubmit();
      return;
    }
    const id = window.setInterval(() => {
      setRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [remainingSec, resultState]);

  const handlePlayListening = () => {
    if (maxPlays > 0 && playsUsed >= maxPlays) return;
    setPlaysUsed((p) => p + 1);
    if (snapshot.audio?.url && audioRef.current) {
      audioRef.current.playbackRate = speed;
      audioRef.current.currentTime = 0;
      void audioRef.current.play();
    } else if (snapshot.audio?.transcript) {
      speakModelEnglish(snapshot.audio.transcript, snapshot.audio.accent || 'en-GB', speed * 0.92);
    }
  };

  const canRevealAnswers =
    assignment.answerReleasePolicy === 'after_submit' ||
    (assignment.answerReleasePolicy === 'after_due' &&
      Boolean(assignment.dueAtMs && Date.now() > assignment.dueAtMs));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC]">
      {/* Sticky Exam Top Bar */}
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#2563EB]">
            {assignment.className} · Lần làm #{existingAttemptsCount + 1}/{assignment.maxAttempts}
          </div>
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0F172A] truncate">
            {assignment.title}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {remainingSec !== null && !resultState && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 font-mono-tabular font-bold ${
                remainingSec < 120
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-blue-200 bg-blue-50 text-[#1E40AF]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, '0')}
            </div>
          )}

          {!resultState && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Đang nộp...' : 'Nộp bài'}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <X className="w-4 h-4" />
            Đóng
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto studio-scroll px-4 sm:px-6 py-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {resultState && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-lg font-extrabold text-emerald-900">
                  <CheckCircle2 className="w-6 h-6" />
                  Đã nộp bài thành công!
                </div>
                <span className="rounded-xl bg-white border border-emerald-200 px-3 py-1 text-sm font-bold text-emerald-800">
                  {resultState.synced ? 'Đã đồng bộ lên hệ thống' : 'Đã lưu trên thiết bị (chờ đồng bộ)'}
                </span>
              </div>
              <p className="text-base text-emerald-900">
                {resultState.evalDetails.autoGradedCount > 0
                  ? `Phần trắc nghiệm/tự động: Đúng ${resultState.evalDetails.correctCount}/${resultState.evalDetails.autoGradedCount} câu (${resultState.evalDetails.autoScore}/${assignment.maxScore} điểm).`
                  : 'Bài làm của bạn đã được ghi nhận.'}
                {resultState.evalDetails.needsManualGrading
                  ? ' Phần tự luận / Nói / Viết đang chờ giáo viên chấm điểm chính thức.'
                  : ''}
              </p>
            </div>
          )}

          {assignment.description && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-base text-slate-800">
              <strong className="text-[#1E40AF]">Hướng dẫn của giáo viên:</strong> {assignment.description}
            </div>
          )}

          {/* Listening Section with Enforced Play Limit */}
          {snapshot.audio && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-lg text-[#0F172A]">
                  <Headphones className="w-5 h-5 text-[#2563EB]" />
                  Phần Nghe (Listening)
                </div>
                <div className="flex items-center gap-2 text-sm">
                  {maxPlays > 0 && (
                    <span className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1 font-bold text-amber-900">
                      Số lượt nghe còn lại: {Math.max(0, maxPlays - playsUsed)}/{maxPlays}
                    </span>
                  )}
                  <select
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 bg-white font-semibold"
                  >
                    <option value={0.85}>0.85x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.15}>1.15x</option>
                  </select>
                </div>
              </div>
              {snapshot.audio.url && <audio ref={audioRef} src={snapshot.audio.url} className="hidden" />}
              <button
                type="button"
                disabled={maxPlays > 0 && playsUsed >= maxPlays}
                onClick={handlePlayListening}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF] disabled:opacity-45"
              >
                <Volume2 className="w-5 h-5" />
                {maxPlays > 0 && playsUsed >= maxPlays ? 'Đã hết lượt nghe cho phép' : 'Phát bài nghe'}
              </button>
            </div>
          )}

          {/* Intact Reading Passage + Questions Cluster */}
          {snapshot.passage && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-xs">
              <h3 className="font-display text-xl font-bold text-[#0F172A]">
                {snapshot.passage.title}
              </h3>
              <div className="space-y-3 text-base leading-relaxed text-slate-800">
                {snapshot.passage.paragraphs.map((p, idx) => (
                  <p key={idx}>
                    <RenderFormattedText text={p} />
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Objective & Transformation Questions */}
          {questions.length > 0 && (
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const chosen = answers[q.id] || '';
                const evalItem = resultState?.evalDetails.questionResults[q.id];
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs"
                  >
                    <div className="font-bold text-base text-[#0F172A]">
                      Câu {idx + 1}. <RenderFormattedText text={q.prompt} />
                    </div>
                    {q.transformationMeta?.sourceSentence && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-base">
                        <strong>Câu gốc:</strong> {q.transformationMeta.sourceSentence}
                        {q.transformationMeta.cueWord && (
                          <span className="ml-2 font-bold text-[#2563EB]">
                            ({q.transformationMeta.cueWord})
                          </span>
                        )}
                      </div>
                    )}

                    {q.options && q.options.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {q.options.map((opt) => {
                          const selected = chosen === opt.label;
                          const isCorrectOpt =
                            Boolean(resultState && canRevealAnswers && opt.label === q.correctAnswer);
                          const isWrongSelected =
                            Boolean(
                              resultState &&
                                canRevealAnswers &&
                                selected &&
                                opt.label !== q.correctAnswer,
                            );
                          return (
                            <button
                              key={opt.id || opt.label}
                              type="button"
                              disabled={Boolean(resultState)}
                              onClick={() =>
                                setAnswers((prev) => ({...prev, [q.id]: opt.label}))
                              }
                              className={`text-left rounded-xl border px-4 py-3 text-base transition ${
                                isCorrectOpt
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold'
                                  : isWrongSelected
                                    ? 'border-rose-500 bg-rose-50 text-rose-950'
                                    : selected
                                      ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF] font-bold'
                                      : 'border-slate-200 bg-white hover:border-blue-300'
                              }`}
                            >
                              <span className="font-bold mr-2">{opt.label}.</span>
                              <RenderFormattedText text={opt.text} />
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        type="text"
                        disabled={Boolean(resultState)}
                        value={chosen}
                        onChange={(e) =>
                          setAnswers((prev) => ({...prev, [q.id]: e.target.value}))
                        }
                        placeholder={
                          q.transformationMeta?.prefix
                            ? `${q.transformationMeta.prefix}...`
                            : 'Nhập câu trả lời của bạn...'
                        }
                        className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base outline-none focus:border-[#2563EB]"
                      />
                    )}

                    {resultState && canRevealAnswers && evalItem && (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                          evalItem.correct === true
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : evalItem.correct === false
                              ? 'border-rose-200 bg-rose-50 text-rose-900'
                              : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                      >
                        <div>{evalItem.feedback}</div>
                        {q.explanation && (
                          <div className="mt-1 opacity-90">Giải thích: {q.explanation}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Speaking / AI Pronunciation Task */}
          {(snapshot.speakingPrompt || (snapshot.pronunciationItems && snapshot.pronunciationItems.length > 0)) && (
            <div className="space-y-4">
              {snapshot.speakingPrompt && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 shadow-xs">
                  <h3 className="font-bold text-lg text-[#0F172A]">Nhiệm vụ Luyện Nói (Speaking)</h3>
                  <div className="text-base text-slate-800">
                    <RenderFormattedText text={snapshot.speakingPrompt.prompt} />
                  </div>
                  {snapshot.speakingPrompt.cues && snapshot.speakingPrompt.cues.length > 0 && (
                    <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
                      {snapshot.speakingPrompt.cues.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <AIPronunciationWidget
                initialMode={
                  snapshot.pronunciationItems?.[0]?.mode || 'sentence'
                }
                initialText={
                  snapshot.pronunciationItems?.[0]?.text ||
                  snapshot.speakingPrompt?.sampleSentences?.[0] ||
                  snapshot.speakingPrompt?.prompt ||
                  assignment.title
                }
                initialIpa={snapshot.pronunciationItems?.[0]?.ipa}
                initialMeaningVi={snapshot.pronunciationItems?.[0]?.meaningVi}
                allowFreePractice={false}
                showMinimalPairs={false}
                onAssessmentComplete={(res) => {
                  setSpeakingAudioUrl(res.audioDataUrl);
                  setPronSummary({
                    evaluationType: res.evaluationType,
                    overallScore100: res.overallScore100,
                    scale10Score: res.scale10Score,
                    transcript: res.heardTranscript,
                    feedbackVi: res.summaryVi,
                  });
                }}
              />
            </div>
          )}

          {/* Writing Task */}
          {snapshot.writingPrompt && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-lg text-[#0F172A]">Phần Viết (Writing)</h3>
                <span className="text-sm font-mono-tabular font-bold text-[#2563EB]">
                  Số từ: {wordCount}
                  {snapshot.writingPrompt.minWords ? ` / tối thiểu ${snapshot.writingPrompt.minWords} từ` : ''}
                </span>
              </div>
              <div className="text-base text-slate-800">
                <RenderFormattedText text={snapshot.writingPrompt.prompt} />
              </div>
              {assignment.showHints && snapshot.writingPrompt.outlineHints && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700">
                  <strong>Gợi ý dàn ý:</strong> {snapshot.writingPrompt.outlineHints.join(' · ')}
                </div>
              )}
              <textarea
                rows={8}
                disabled={Boolean(resultState)}
                value={writingText}
                onChange={(e) => setWritingText(e.target.value)}
                placeholder="Viết bài làm tiếng Anh của bạn tại đây..."
                className="w-full rounded-xl border border-slate-300 p-4 text-base leading-relaxed outline-none focus:border-[#2563EB]"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

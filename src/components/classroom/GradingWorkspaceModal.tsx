import React, {useMemo, useState} from 'react';
import {CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, Save, Send, X} from 'lucide-react';
import type {AssignmentSubmission, ClassAssignment} from '../../types/classroom';
import {SUBMISSION_STATUS_META} from '../../types/classroom';
import {DEFAULT_SPEAKING_RUBRIC, DEFAULT_WRITING_RUBRIC} from '../../types/lesson';
import {gradeSubmission} from '../../services/classroomStore';

interface GradingWorkspaceModalProps {
  assignment: ClassAssignment;
  submissions: AssignmentSubmission[];
  initialIndex?: number;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const FEEDBACK_BANK = [
  'Bài làm tốt, nắm vững kiến thức trọng tâm và trình bày rõ ràng.',
  'Cần chú ý lại thì động từ và sự hòa hợp chủ ngữ – động từ.',
  'Phát âm khá rõ ràng, cần nhấn mạnh hơn âm cuối (/s/, /t/, /ed/) và trọng âm từ.',
  'Bài viết đủ ý, bố cục mạch lạc; nên dùng thêm từ nối (Moreover, However, Therefore).',
  'Cần đọc kỹ yêu cầu đề và kiểm tra lại các câu đã làm sai trước khi nộp lại.',
];

export const GradingWorkspaceModal: React.FC<GradingWorkspaceModalProps> = ({
  assignment,
  submissions,
  initialIndex = 0,
  onClose,
  onUpdated,
}) => {
  const [idx, setIdx] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, submissions.length - 1)),
  );
  const current = submissions[idx];

  const rubricCriteria = useMemo(() => {
    if (assignment.contentSnapshot.speakingPrompt?.rubricCriteria?.length) {
      return assignment.contentSnapshot.speakingPrompt.rubricCriteria;
    }
    if (assignment.contentSnapshot.writingPrompt?.rubricCriteria?.length) {
      return assignment.contentSnapshot.writingPrompt.rubricCriteria;
    }
    if (assignment.skill === 'speaking') return DEFAULT_SPEAKING_RUBRIC;
    if (assignment.skill === 'writing') return DEFAULT_WRITING_RUBRIC;
    return [];
  }, [assignment]);

  const [teacherScore, setTeacherScore] = useState<number>(() =>
    typeof current?.teacherScore === 'number'
      ? current.teacherScore
      : (current?.autoScore ?? current?.aiSuggestedScore ?? 0),
  );
  const [teacherFeedback, setTeacherFeedback] = useState<string>(
    current?.teacherFeedback || '',
  );
  const [rubricScores, setRubricScores] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const r of current?.rubricScores || []) {
      map[r.criterionId] = r.score;
    }
    return map;
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadSubmissionAt = (nextIdx: number) => {
    const item = submissions[nextIdx];
    if (!item) return;
    setIdx(nextIdx);
    setTeacherScore(
      typeof item.teacherScore === 'number'
        ? item.teacherScore
        : (item.autoScore ?? item.aiSuggestedScore ?? 0),
    );
    setTeacherFeedback(item.teacherFeedback || '');
    const map: Record<string, number> = {};
    for (const r of item.rubricScores || []) map[r.criterionId] = r.score;
    setRubricScores(map);
    setToast(null);
  };

  if (!current) return null;

  const handleSave = async (status: 'graded' | 'returned' | 'retry_requested') => {
    setSaving(true);
    setToast(null);
    try {
      const rubricArr = rubricCriteria.map((c) => ({
        criterionId: c.id,
        score: rubricScores[c.id] || 0,
      }));
      await gradeSubmission(current.classId, current.id, {
        teacherScore: Math.max(0, Math.min(current.maxScore, Number(teacherScore))),
        teacherFeedback,
        rubricScores: rubricArr.length > 0 ? rubricArr : undefined,
        status,
      });
      await onUpdated();
      setToast(
        status === 'returned'
          ? 'Đã lưu điểm và trả bài cho học sinh.'
          : status === 'retry_requested'
            ? 'Đã gửi yêu cầu làm lại bài cho học sinh.'
            : 'Đã lưu điểm chấm của giáo viên.',
      );
    } finally {
      setSaving(false);
    }
  };

  const applyRubricTotal = (nextMap: Record<string, number>) => {
    setRubricScores(nextMap);
    const total = rubricCriteria.reduce((s, c) => s + (nextMap[c.id] || 0), 0);
    const maxRubric = rubricCriteria.reduce((s, c) => s + c.maxScore, 0);
    if (maxRubric > 0) {
      setTeacherScore(Number(((total / maxRubric) * current.maxScore).toFixed(1)));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC]">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#2563EB]">
            Chấm bài tuần tự ({idx + 1}/{submissions.length}) · {assignment.title}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">
              {current.studentName}
            </h2>
            <span
              className={`rounded-lg border px-2.5 py-0.5 text-xs font-bold ${SUBMISSION_STATUS_META[current.status].badgeClass}`}
            >
              {SUBMISSION_STATUS_META[current.status].label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => loadSubmissionAt(idx - 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            Bài trước
          </button>
          <button
            type="button"
            disabled={idx >= submissions.length - 1}
            onClick={() => loadSubmissionAt(idx + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40"
          >
            Bài tiếp
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white"
          >
            <X className="w-4 h-4" />
            Đóng
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Student Work */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
              <h3 className="font-bold text-base text-[#0F172A]">Chi tiết bài làm của học sinh</h3>

              {current.speakingAudioUrl && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-2">
                  <div className="text-sm font-bold text-[#1E40AF]">Bản ghi âm bài nói / phát âm:</div>
                  <audio controls src={current.speakingAudioUrl} className="w-full h-10" />
                  {current.pronunciationSummary && (
                    <div className="text-sm text-slate-700 space-y-1">
                      {typeof current.pronunciationSummary.overallScore100 === 'number' && (
                        <div>
                          Điểm gợi ý AI phát âm:{' '}
                          <strong>{current.pronunciationSummary.overallScore100}/100</strong> (
                          {current.pronunciationSummary.scale10Score}/10)
                        </div>
                      )}
                      {current.pronunciationSummary.transcript && (
                        <div>Nội dung nghe được: &ldquo;{current.pronunciationSummary.transcript}&rdquo;</div>
                      )}
                      {current.pronunciationSummary.feedbackVi && (
                        <div>Ghi chú phân tích: {current.pronunciationSummary.feedbackVi}</div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {current.writingText && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                  <div className="text-sm font-bold text-slate-700">
                    Bài viết ({current.writingText.trim().split(/\s+/).length} từ):
                  </div>
                  <div className="whitespace-pre-wrap text-base leading-relaxed text-slate-900">
                    {current.writingText}
                  </div>
                </div>
              )}

              {assignment.contentSnapshot.questions.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-sm font-bold text-slate-700">Câu trả lời của học sinh:</div>
                  {assignment.contentSnapshot.questions.map((q, qIdx) => {
                    const studentAns = current.answers?.[q.id] || '(Bỏ trống)';
                    return (
                      <div key={q.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1">
                        <div className="font-semibold text-slate-900">
                          Câu {qIdx + 1}: {q.prompt.replace(/<[^>]+>/g, '')}
                        </div>
                        <div>
                          HS trả lời: <strong className="text-[#1E40AF]">{studentAns}</strong>
                        </div>
                        {q.correctAnswer && (
                          <div className="text-emerald-700">Đáp án chuẩn: {q.correctAnswer}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Official Teacher Grading & Rubric */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <h3 className="font-bold text-base text-[#0F172A]">Chấm điểm chính thức của Giáo viên</h3>

              {/* Clear Separation: Auto/AI Suggested vs Official Teacher Score */}
              <div className="grid grid-cols-2 gap-2.5 text-sm">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-slate-600">Điểm tự động / Gợi ý AI</div>
                  <div className="text-lg font-extrabold font-mono-tabular text-slate-800 mt-0.5">
                    {typeof current.autoScore === 'number'
                      ? `${current.autoScore}/${current.maxScore}`
                      : typeof current.aiSuggestedScore === 'number'
                        ? `${current.aiSuggestedScore}/${current.maxScore}`
                        : 'Chưa có'}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="text-[#1E40AF] font-semibold">Điểm chính thức GV</div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <input
                      type="number"
                      step={0.25}
                      min={0}
                      max={current.maxScore}
                      value={teacherScore}
                      onChange={(e) => setTeacherScore(Number(e.target.value))}
                      className="w-20 rounded-lg border border-blue-300 bg-white px-2 py-1 text-lg font-extrabold font-mono-tabular text-[#1E40AF]"
                    />
                    <span className="font-bold text-[#1E40AF]">/ {current.maxScore}</span>
                  </div>
                </div>
              </div>

              {rubricCriteria.length > 0 && (
                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="text-sm font-bold text-slate-700">
                    Bảng tiêu chí chấm điểm ({rubricCriteria.length} tiêu chí):
                  </div>
                  {rubricCriteria.map((c) => (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold">{c.name}</span>
                        <span className="font-mono-tabular font-bold text-[#2563EB]">
                          {(rubricScores[c.id] || 0).toFixed(1)}/{c.maxScore}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={c.maxScore}
                        step={0.5}
                        value={rubricScores[c.id] || 0}
                        onChange={(e) =>
                          applyRubricTotal({
                            ...rubricScores,
                            [c.id]: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#2563EB]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Reusable Feedback Bank */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-slate-700">Nhận xét của giáo viên</label>
                <div className="flex flex-wrap gap-1.5">
                  {FEEDBACK_BANK.map((tpl, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() =>
                        setTeacherFeedback((prev) => (prev ? `${prev}\n${tpl}` : tpl))
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 text-left"
                    >
                      + {tpl.slice(0, 42)}...
                    </button>
                  ))}
                </div>
                <textarea
                  rows={4}
                  value={teacherFeedback}
                  onChange={(e) => setTeacherFeedback(e.target.value)}
                  placeholder="Nhập nhận xét chi tiết và hướng dẫn cải thiện cho học sinh..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-base outline-none focus:border-[#2563EB]"
                />
              </div>

              {toast && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {toast}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('graded')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2563EB] bg-blue-50 py-2.5 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
                >
                  <Save className="w-4 h-4" />
                  Lưu điểm
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('returned')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <Send className="w-4 h-4" />
                  Trả bài cho HS
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('retry_requested')}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100"
                >
                  <RotateCcw className="w-4 h-4" />
                  Yêu cầu học sinh làm lại
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

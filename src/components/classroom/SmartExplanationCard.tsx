import React from 'react';
import {BookOpen, CheckCircle2, HelpCircle, Lightbulb, Quote, XCircle} from 'lucide-react';
import type {QuestionBankItemV2} from '../../types/education';
import type {GradeResult30} from '../../services/questionGradingEngine';

interface SmartExplanationCardProps {
  question: QuestionBankItemV2;
  studentAnswer: string;
  result: GradeResult30;
  allowAnswerReveal?: boolean;
}

/**
 * 12-part Smart Explanation Card (Section XIV).
 * Strictly hides answers & hints if `allowAnswerReveal === false` (test mode).
 * Never appends "Picture A" onto completed English sentences.
 */
export const SmartExplanationCard: React.FC<SmartExplanationCardProps> = ({
  question,
  studentAnswer,
  result,
  allowAnswerReveal = true,
}) => {
  if (!allowAnswerReveal) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[14px] text-slate-700">
        Đã ghi nhận bài làm. Đáp án và giải thích chi tiết sẽ hiển thị theo chính sách công bố của giáo viên.
      </div>
    );
  }

  const isCorrect = result.status === 'correct';
  const isPending = result.status === 'pending_review';
  const ex = question.explanation || {whyCorrectVi: ''};

  const borderClass = isCorrect
    ? 'border-emerald-200 bg-emerald-50/50'
    : isPending
      ? 'border-amber-200 bg-amber-50/50'
      : 'border-rose-200 bg-rose-50/40';

  return (
    <div className={`rounded-2xl border p-4 space-y-3 text-[15px] ${borderClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold">
          {isCorrect ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          ) : isPending ? (
            <HelpCircle className="w-5 h-5 text-amber-600" />
          ) : (
            <XCircle className="w-5 h-5 text-rose-600" />
          )}
          <span className={isCorrect ? 'text-emerald-900' : isPending ? 'text-amber-900' : 'text-rose-900'}>
            {result.feedbackVi}
          </span>
        </div>
        <span className="text-[13px] font-semibold px-2.5 py-0.5 rounded-full bg-white/80 border border-slate-200 text-slate-700">
          {isPending ? 'Chờ giáo viên chấm' : `${result.awardedPoints} / ${result.maxPoints} điểm`}
        </span>
      </div>

      {/* 1–3. Core Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[14px]">
        <div className="rounded-xl bg-white border border-slate-200/80 p-3">
          <div className="text-slate-500 text-[12px] font-semibold uppercase">Bài làm của học sinh</div>
          <div className="font-semibold text-slate-900 mt-0.5">
            {studentAnswer.trim() || '(Bỏ trống)'}
          </div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200/80 p-3">
          <div className="text-slate-500 text-[12px] font-semibold uppercase">Đáp án chuẩn</div>
          <div className="font-semibold text-blue-700 mt-0.5">
            {question.correctAnswer}
            {question.acceptedAnswers && question.acceptedAnswers.length > 0 && (
              <span className="text-slate-500 font-normal ml-1">
                (Chấp nhận: {question.acceptedAnswers.join(', ')})
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 4. Vietnamese Translation */}
      {ex.translationVi && (
        <div className="text-[14px] text-slate-800 bg-white/75 rounded-xl p-3 border border-slate-200/70">
          <strong className="text-slate-900">Bản dịch:</strong> {ex.translationVi}
        </div>
      )}

      {/* 5–6. Key Vocabulary + Reliable IPA */}
      {ex.keyVocabulary && ex.keyVocabulary.length > 0 && (
        <div className="text-[14px] bg-white/75 rounded-xl p-3 border border-slate-200/70 space-y-1">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-blue-600" />
            Từ vựng &amp; IPA trọng tâm
          </div>
          <ul className="space-y-0.5">
            {ex.keyVocabulary.map((v, idx) => (
              <li key={idx} className="text-slate-700">
                <strong>{v.word}</strong> {v.ipa ? <span className="font-mono text-slate-500">{v.ipa}</span> : null} — {v.meaningVi}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 7. Grammar Structure */}
      {ex.grammarStructure && (
        <div className="text-[14px] bg-white/75 rounded-xl p-3 border border-slate-200/70">
          <strong className="text-slate-900">Cấu trúc ngữ pháp:</strong> {ex.grammarStructure}
        </div>
      )}

      {/* 8. Why Correct */}
      {ex.whyCorrectVi && (
        <div className="text-[14px] bg-white/90 rounded-xl p-3 border border-emerald-200/80 flex items-start gap-2">
          <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900">Giải thích:</strong> {ex.whyCorrectVi}
          </div>
        </div>
      )}

      {/* Evidence Quote (Reading / Listening script excerpt) */}
      {ex.evidenceQuote && (
        <div className="text-[14px] bg-cyan-50/70 rounded-xl p-3 border border-cyan-200/80 flex items-start gap-2">
          <Quote className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
          <div>
            <strong className="text-cyan-900">Căn cứ trong bài đọc / Script:</strong>{' '}
            <em className="text-cyan-950">"{ex.evidenceQuote}"</em>
          </div>
        </div>
      )}

      {/* 9. Why distractors are wrong */}
      {question.options?.some((o) => o.distractorExplanationVi) && (
        <div className="text-[14px] bg-white/75 rounded-xl p-3 border border-slate-200/70 space-y-1">
          <div className="font-bold text-slate-900">Vì sao các phương án khác chưa đúng:</div>
          <ul className="space-y-0.5 text-slate-700">
            {question.options
              .filter((o) => o.distractorExplanationVi)
              .map((o) => (
                <li key={o.id}>
                  <strong>{o.label}.</strong> {o.distractorExplanationVi}
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* 11–12. Review Focus & Similar Practice */}
      {(ex.reviewFocusVi || ex.similarExercisePrompt) && (
        <div className="text-[14px] bg-blue-50/70 rounded-xl p-3 border border-blue-200/80 space-y-1">
          {ex.reviewFocusVi && (
            <div>
              <strong className="text-blue-900">Kiến thức cần ôn:</strong> {ex.reviewFocusVi}
            </div>
          )}
          {ex.similarExercisePrompt && (
            <div>
              <strong className="text-blue-900">Bài tương tự:</strong> {ex.similarExercisePrompt}
              {ex.similarExerciseAnswer ? ` (Đáp án: ${ex.similarExerciseAnswer})` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

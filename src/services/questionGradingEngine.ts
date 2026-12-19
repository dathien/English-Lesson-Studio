import type {QuestionBankItemV2} from '../types/education';
import {getQuestionTypeMeta} from '../data/questionTypes30';

export function normalizeAnswerText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[“”"'`’]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.!?,;:]+$/g, '')
    .trim();
}

export interface GradeResult30 {
  status: 'correct' | 'incorrect' | 'pending_review' | 'blank';
  awardedPoints: number;
  maxPoints: number;
  matchedBy?: 'exact' | 'equivalent' | 'manual_required';
  feedbackVi: string;
}

/**
 * Deterministic grading engine for all 30 question types.
 * NEVER fabricates scores for Speaking, Writing, or Pronunciation.
 */
export function evaluateQuestionV2(
  question: QuestionBankItemV2,
  studentResponse: string,
): GradeResult30 {
  const meta = getQuestionTypeMeta(question.typeId);
  const raw = (studentResponse || '').trim();

  if (meta.scoringMode === 'rubric_manual') {
    if (!raw) {
      return {
        status: 'blank',
        awardedPoints: 0,
        maxPoints: question.points,
        matchedBy: 'manual_required',
        feedbackVi: 'Học sinh chưa nộp bài nói/viết.',
      };
    }
    return {
      status: 'pending_review',
      awardedPoints: 0,
      maxPoints: question.points,
      matchedBy: 'manual_required',
      feedbackVi: 'Dạng bài này cần giáo viên chấm theo rubric (hệ thống không tự giả lập điểm).',
    };
  }

  if (!raw) {
    return {
      status: 'blank',
      awardedPoints: 0,
      maxPoints: question.points,
      feedbackVi: 'Chưa trả lời câu hỏi này.',
    };
  }

  // Exact option/label/ID match
  if (meta.scoringMode === 'exact') {
    const normStudent = raw.trim().toLowerCase();
    const normCorrect = question.correctAnswer.trim().toLowerCase();
    if (normStudent === normCorrect) {
      return {
        status: 'correct',
        awardedPoints: question.points,
        maxPoints: question.points,
        matchedBy: 'exact',
        feedbackVi: 'Chính xác!',
      };
    }
    // Check if student answered by option label while correctAnswer stores option ID (or vice versa)
    const matchedOpt = question.options?.find(
      (o) =>
        o.id.toLowerCase() === normStudent ||
        o.label.toLowerCase() === normStudent,
    );
    const correctOpt = question.options?.find(
      (o) =>
        o.id.toLowerCase() === normCorrect ||
        o.label.toLowerCase() === normCorrect,
    );
    if (matchedOpt && correctOpt && matchedOpt.id === correctOpt.id) {
      return {
        status: 'correct',
        awardedPoints: question.points,
        maxPoints: question.points,
        matchedBy: 'exact',
        feedbackVi: 'Chính xác!',
      };
    }
    return {
      status: 'incorrect',
      awardedPoints: 0,
      maxPoints: question.points,
      feedbackVi: 'Chưa chính xác. Xem giải thích chi tiết bên dưới.',
    };
  }

  // Sequence (e.g., "2,1,4,3" or "2-1-4-3")
  if (meta.scoringMode === 'sequence') {
    const cleanSeq = (s: string) => s.replace(/[\s\-;,/]+/g, ',').replace(/^,+|,+$/g, '').toLowerCase();
    if (cleanSeq(raw) === cleanSeq(question.correctAnswer)) {
      return {
        status: 'correct',
        awardedPoints: question.points,
        maxPoints: question.points,
        matchedBy: 'exact',
        feedbackVi: 'Đúng thứ tự!',
      };
    }
    return {
      status: 'incorrect',
      awardedPoints: 0,
      maxPoints: question.points,
      feedbackVi: `Thứ tự chưa khớp (đáp án mẫu: ${question.correctAnswer}).`,
    };
  }

  // Pair matching (JSON map or "1-B,2-A")
  if (meta.scoringMode === 'pair_match') {
    const parsePairs = (s: string): Record<string, string> => {
      try {
        const obj = JSON.parse(s);
        if (obj && typeof obj === 'object') {
          const out: Record<string, string> = {};
          Object.entries(obj).forEach(([k, v]) => {
            out[k.trim().toLowerCase()] = String(v).trim().toLowerCase();
          });
          return out;
        }
      } catch {
        // Fallback: "1-B,2-A"
      }
      const out: Record<string, string> = {};
      s.split(/[,;\n]+/).forEach((part) => {
        const [k, v] = part.split(/[:=\-→>]+/);
        if (k && v) out[k.trim().toLowerCase()] = v.trim().toLowerCase();
      });
      return out;
    };
    const expected = parsePairs(question.correctAnswer);
    const actual = parsePairs(raw);
    const keys = Object.keys(expected);
    if (keys.length === 0) {
      return {
        status: 'pending_review',
        awardedPoints: 0,
        maxPoints: question.points,
        matchedBy: 'manual_required',
        feedbackVi: 'Câu hỏi chưa có cặp đáp án chuẩn; cần giáo viên xem lại.',
      };
    }
    let hit = 0;
    for (const k of keys) {
      if (actual[k] && actual[k] === expected[k]) hit += 1;
    }
    const ratio = hit / keys.length;
    const pts = Math.round(question.points * ratio * 100) / 100;
    return {
      status: hit === keys.length ? 'correct' : 'incorrect',
      awardedPoints: pts,
      maxPoints: question.points,
      matchedBy: 'exact',
      feedbackVi: `Đúng ${hit}/${keys.length} cặp.`,
    };
  }

  // Normalized text & equivalent accepted answers
  const normStudent = normalizeAnswerText(raw);
  const candidates = [question.correctAnswer, ...(question.acceptedAnswers || [])]
    .filter(Boolean)
    .map(normalizeAnswerText);

  if (candidates.includes(normStudent)) {
    return {
      status: 'correct',
      awardedPoints: question.points,
      maxPoints: question.points,
      matchedBy: normStudent === normalizeAnswerText(question.correctAnswer) ? 'exact' : 'equivalent',
      feedbackVi:
        normStudent === normalizeAnswerText(question.correctAnswer)
          ? 'Chính xác!'
          : 'Chấp nhận theo đáp án tương đương đã duyệt!',
    };
  }

  // Honest review hint when answer is close or sentence-length (avoid wrongly marking equivalent prose as wrong)
  if (
    question.typeId === 'sentence_transformation' ||
    question.typeId === 'sentence_completion' ||
    question.typeId === 'look_read_and_answer'
  ) {
    const wordsExpected = new Set(normalizeAnswerText(question.correctAnswer).split(' ').filter(Boolean));
    const wordsStudent = normStudent.split(' ').filter(Boolean);
    const overlap = wordsStudent.filter((w) => wordsExpected.has(w)).length;
    if (wordsExpected.size > 0 && overlap / wordsExpected.size >= 0.65) {
      return {
        status: 'pending_review',
        awardedPoints: 0,
        maxPoints: question.points,
        matchedBy: 'manual_required',
        feedbackVi: 'Câu trả lời có nhiều từ khóa tương đồng với đáp án mẫu — chuyển giáo viên kiểm tra tính tương đương.',
      };
    }
  }

  return {
    status: 'incorrect',
    awardedPoints: 0,
    maxPoints: question.points,
    feedbackVi: 'Chưa khớp đáp án mẫu. Xem lời giải chi tiết để đối chiếu.',
  };
}

export interface QAIssue {
  questionId: string;
  severity: 'error' | 'warning';
  rule: 'duplicate_prompt' | 'missing_answer' | 'missing_options' | 'missing_rubric' | 'short_explanation' | 'sample_unverified';
  messageVi: string;
}

/**
 * Rule-based QA check (distinct from optional AI review).
 */
export function runRuleBasedQuestionQA(items: QuestionBankItemV2[]): QAIssue[] {
  const issues: QAIssue[] = [];
  const seenPrompts = new Map<string, string>();

  for (const item of items) {
    const meta = getQuestionTypeMeta(item.typeId);
    const normPrompt = normalizeAnswerText(item.promptEn);
    if (normPrompt.length >= 10) {
      const prev = seenPrompts.get(normPrompt);
      if (prev) {
        issues.push({
          questionId: item.id,
          severity: 'warning',
          rule: 'duplicate_prompt',
          messageVi: `Nội dung câu hỏi trùng với mã "${prev}".`,
        });
      } else {
        seenPrompts.set(normPrompt, item.id);
      }
    }

    if (meta.scoringMode !== 'rubric_manual' && !item.correctAnswer?.trim()) {
      issues.push({
        questionId: item.id,
        severity: 'error',
        rule: 'missing_answer',
        messageVi: 'Thiếu đáp án đúng.',
      });
    }

    if (meta.scoringMode === 'exact' && (!item.options || item.options.length < 2)) {
      issues.push({
        questionId: item.id,
        severity: 'error',
        rule: 'missing_options',
        messageVi: 'Dạng trắc nghiệm/chọn đáp án cần tối thiểu 2 phương án.',
      });
    }

    if (meta.needsRubric && (!item.rubric || item.rubric.length === 0)) {
      issues.push({
        questionId: item.id,
        severity: 'warning',
        rule: 'missing_rubric',
        messageVi: 'Thiếu tiêu chí Rubric chấm điểm.',
      });
    }

    if (!item.explanation?.whyCorrectVi?.trim()) {
      issues.push({
        questionId: item.id,
        severity: 'warning',
        rule: 'short_explanation',
        messageVi: 'Chưa có giải thích đáp án.',
      });
    }

    if (item.isSampleTemplate && item.status !== 'approved') {
      issues.push({
        questionId: item.id,
        severity: 'warning',
        rule: 'sample_unverified',
        messageVi: 'Học liệu mẫu chưa được giáo viên thẩm định.',
      });
    }
  }

  return issues;
}

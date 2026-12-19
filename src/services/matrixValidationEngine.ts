import type {NormalizedMatrixDocument} from './matrixIntelligenceEngine';
import type {QuestionBankItemV2} from '../types/education';
import {getQuestionTypeMeta} from '../data/questionTypes30';
import {normalizeAnswerText} from './questionGradingEngine';

export interface ValidationReportRow {
  id: string;
  checkName: string;
  category: 'structural' | 'pedagogical_review';
  required: string;
  actual: string;
  delta: string;
  status: 'pass' | 'warning' | 'error';
  location: string;
  suggestionVi: string;
}

export interface MatrixValidationReport {
  generatedAtMs: number;
  matrixVersionId: string;
  structuralErrors: number;
  warnings: number;
  pedagogicalReminders: number;
  canPublish: boolean;
  rows: ValidationReportRow[];
}

/**
 * Independent Matrix Validation Engine.
 * Explicitly separates algorithmic structural checks from pedagogical content review.
 * NEVER claims 100% pedagogical accuracy solely from structural compliance.
 */
export function runIndependentMatrixValidation(
  matrix: NormalizedMatrixDocument,
  questions: QuestionBankItemV2[],
): MatrixValidationReport {
  const rows: ValidationReportRow[] = [];
  const requiredTotalQ = matrix.cells.reduce((s, c) => s + c.questionCount, 0);
  const requiredTotalPts = Math.round(matrix.cells.reduce((s, c) => s + c.totalPoints, 0) * 100) / 100;
  const actualTotalPts = Math.round(questions.reduce((s, q) => s + q.points, 0) * 100) / 100;

  // 1. Total question count
  rows.push({
    id: 'val-total-q',
    checkName: 'Tổng số câu',
    category: 'structural',
    required: `${requiredTotalQ} câu`,
    actual: `${questions.length} câu`,
    delta: `${questions.length - requiredTotalQ >= 0 ? '+' : ''}${questions.length - requiredTotalQ}`,
    status: questions.length === requiredTotalQ ? 'pass' : 'error',
    location: 'Toàn đề',
    suggestionVi: questions.length === requiredTotalQ ? 'Khớp số câu ma trận.' : 'Bổ sung hoặc gỡ câu hỏi để khớp đúng tổng số câu.',
  });

  // 2. Total points
  const ptsDelta = Math.round((actualTotalPts - requiredTotalPts) * 100) / 100;
  rows.push({
    id: 'val-total-pts',
    checkName: 'Tổng điểm',
    category: 'structural',
    required: `${requiredTotalPts} điểm`,
    actual: `${actualTotalPts} điểm`,
    delta: `${ptsDelta >= 0 ? '+' : ''}${ptsDelta}`,
    status: Math.abs(ptsDelta) <= 0.01 ? 'pass' : 'error',
    location: 'Toàn đề',
    suggestionVi: Math.abs(ptsDelta) <= 0.01 ? 'Tổng điểm khớp.' : 'Điều chỉnh điểm từng câu hoặc cấu hình điểm từng ô ma trận.',
  });

  // 3. Per-cell skill / count check
  for (const cell of matrix.cells) {
    const linked = cell.linkedQuestionIds
      .map((id) => questions.find((q) => q.id === id))
      .filter((q): q is QuestionBankItemV2 => Boolean(q));
    const delta = linked.length - cell.questionCount;
    rows.push({
      id: `val-cell-${cell.matrixCellId}`,
      checkName: `Ô ma trận: ${cell.topic}`,
      category: 'structural',
      required: `${cell.questionCount} câu (${cell.skill})`,
      actual: `${linked.length} câu`,
      delta: `${delta >= 0 ? '+' : ''}${delta}`,
      status: delta === 0 ? 'pass' : 'error',
      location: `${cell.unitLabel} · ${cell.matrixCellId}`,
      suggestionVi: delta === 0 ? 'Đã gắn đủ câu.' : 'Bấm gắn lại hoặc bổ sung câu hỏi cho riêng ô này.',
    });
  }

  // 4. Duplicate prompts
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const q of questions) {
    const norm = normalizeAnswerText(q.promptEn);
    if (norm.length < 10) continue;
    if (seen.has(norm)) duplicates.push(`${q.id} trùng ${seen.get(norm)}`);
    else seen.set(norm, q.id);
  }
  rows.push({
    id: 'val-duplicates',
    checkName: 'Trùng lặp câu hỏi',
    category: 'structural',
    required: '0 câu trùng',
    actual: `${duplicates.length} câu trùng`,
    delta: duplicates.length > 0 ? `+${duplicates.length}` : '0',
    status: duplicates.length === 0 ? 'pass' : 'error',
    location: duplicates.join('; ') || 'Toàn đề',
    suggestionVi: duplicates.length === 0 ? 'Không phát hiện câu trùng.' : 'Thay thế câu hỏi bị trùng bằng câu khác trong ngân hàng.',
  });

  // 5. Missing answers / audio / images / distractors
  const missingAnswers: string[] = [];
  const missingAudio: string[] = [];
  const missingImages: string[] = [];
  const weakDistractors: string[] = [];
  const multiAnswers: string[] = [];

  for (const q of questions) {
    const meta = getQuestionTypeMeta(q.typeId);
    if (meta.scoringMode !== 'rubric_manual' && !q.correctAnswer?.trim()) {
      missingAnswers.push(q.id);
    }
    if (meta.needsAudio && !q.audioSegmentId && !q.audioScript?.trim()) {
      missingAudio.push(q.id);
    }
    if (meta.needsImage && !q.imageDataUrl && !q.imageAssetId) {
      missingImages.push(q.id);
    }
    if (meta.scoringMode === 'exact' && q.options) {
      const texts = q.options.map((o) => normalizeAnswerText(o.text));
      if (new Set(texts).size < texts.length) weakDistractors.push(q.id);
    }
    if (q.acceptedAnswers && q.acceptedAnswers.length > 0) {
      multiAnswers.push(q.id);
    }
  }

  rows.push({
    id: 'val-answers',
    checkName: 'Đáp án bắt buộc',
    category: 'structural',
    required: 'Đầy đủ',
    actual: missingAnswers.length === 0 ? 'Đầy đủ' : `Thiếu ${missingAnswers.length} câu`,
    delta: String(missingAnswers.length),
    status: missingAnswers.length === 0 ? 'pass' : 'error',
    location: missingAnswers.join(', ') || 'Toàn đề',
    suggestionVi: missingAnswers.length === 0 ? 'Mọi câu chấm tự động đều có đáp án.' : 'Bổ sung đáp án chuẩn trước khi công bố.',
  });

  if (missingAudio.length > 0) {
    rows.push({
      id: 'val-audio',
      checkName: 'Audio & Script cho bài nghe',
      category: 'structural',
      required: 'Có audio hoặc transcript',
      actual: `Thiếu ${missingAudio.length} câu`,
      delta: String(missingAudio.length),
      status: 'warning',
      location: missingAudio.join(', '),
      suggestionVi: 'Tạo hoặc tải audio/script trong Listening Studio.',
    });
  }

  if (missingImages.length > 0) {
    rows.push({
      id: 'val-images',
      checkName: 'Hình ảnh minh họa câu hỏi',
      category: 'structural',
      required: 'Gắn ảnh phù hợp',
      actual: `Thiếu ${missingImages.length} câu`,
      delta: String(missingImages.length),
      status: 'warning',
      location: missingImages.join(', '),
      suggestionVi: 'Gắn ảnh từ Media Studio hoặc thay bằng dạng không cần ảnh.',
    });
  }

  if (weakDistractors.length > 0) {
    rows.push({
      id: 'val-distractors',
      checkName: 'Phương án nhiễu trùng lặp',
      category: 'structural',
      required: 'Không trùng đáp án',
      actual: `${weakDistractors.length} câu`,
      delta: String(weakDistractors.length),
      status: 'error',
      location: weakDistractors.join(', '),
      suggestionVi: 'Chỉnh sửa lại các phương án A/B/C/D bị giống nhau.',
    });
  }

  if (multiAnswers.length > 0) {
    rows.push({
      id: 'val-multi-answers',
      checkName: 'Đáp án tương đương nhiều cách viết',
      category: 'pedagogical_review',
      required: 'Giáo viên duyệt đáp án tương đương',
      actual: `${multiAnswers.length} câu có đáp án phụ`,
      delta: '0',
      status: 'warning',
      location: multiAnswers.join(', '),
      suggestionVi: 'Kiểm tra danh sách acceptedAnswers để tránh chấm sai câu tương đương.',
    });
  }

  // 6. Mandatory pedagogical review notice (never conflates structure with expertise)
  rows.push({
    id: 'val-pedagogical-review',
    checkName: 'Thẩm định chuyên môn sư phạm',
    category: 'pedagogical_review',
    required: 'Giáo viên xác nhận nội dung',
    actual: 'Khớp cấu trúc KHÔNG đồng nghĩa chính xác chuyên môn 100%',
    delta: '—',
    status: 'warning',
    location: 'Toàn đề',
    suggestionVi: 'Rà soát tính chính xác ngữ nghĩa, độ khó và ngữ cảnh văn hóa trước khi sử dụng chính thức.',
  });

  const structuralErrors = rows.filter((r) => r.category === 'structural' && r.status === 'error').length;
  const warnings = rows.filter((r) => r.status === 'warning').length;
  const pedagogicalReminders = rows.filter((r) => r.category === 'pedagogical_review').length;

  return {
    generatedAtMs: Date.now(),
    matrixVersionId: matrix.matrixVersionId,
    structuralErrors,
    warnings,
    pedagogicalReminders,
    canPublish: structuralErrors === 0,
    rows,
  };
}

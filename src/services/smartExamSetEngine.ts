import type {NormalizedMatrixDocument} from './matrixIntelligenceEngine';
import type {QuestionBankItemV2} from '../types/education';

export interface GeneratedExamVariant {
  variantCode: string;
  title: string;
  matrixVersionId: string;
  questions: QuestionBankItemV2[];
  totalPoints: number;
  isFullyDistinct: boolean;
  missingByCell: Array<{cellId: string; topic: string; needed: number; allocated: number}>;
}

export interface ExamSetGenerationResult {
  requestedCount: number;
  variants: GeneratedExamVariant[];
  shortageSummary: Array<{cellId: string; topic: string; neededPerExam: number; availableInBank: number; missingForAllSets: number}>;
}

/**
 * Generates 1, 3, 5, 10, or custom exam variants from a locked matrix.
 * Uses DISTINCT questions across variants whenever available — NEVER simply shuffles the same questions and calls it a new exam!
 * Honestly reports exact shortages per matrix cell.
 */
export function generateExamSetFromMatrix(
  matrix: NormalizedMatrixDocument,
  bank: QuestionBankItemV2[],
  requestedCount: number,
): ExamSetGenerationResult {
  const count = Math.max(1, Math.min(20, Math.round(requestedCount)));
  const shortageSummary: ExamSetGenerationResult['shortageSummary'] = [];

  // Pre-build pools per cell
  const poolsByCell = new Map<string, QuestionBankItemV2[]>();
  for (const cell of matrix.cells) {
    const exact = bank.filter((q) => q.typeId === cell.typeId && q.skill === cell.skill);
    const bySkill = bank.filter((q) => q.skill === cell.skill && q.typeId !== cell.typeId);
    const pool = [...exact, ...bySkill];
    poolsByCell.set(cell.matrixCellId, pool);

    const neededTotal = cell.questionCount * count;
    if (pool.length < neededTotal) {
      shortageSummary.push({
        cellId: cell.matrixCellId,
        topic: cell.topic,
        neededPerExam: cell.questionCount,
        availableInBank: pool.length,
        missingForAllSets: neededTotal - pool.length,
      });
    }
  }

  const globallyUsedIds = new Set<string>();
  const variants: GeneratedExamVariant[] = [];

  for (let vIdx = 0; vIdx < count; vIdx++) {
    const code = `M${String(vIdx + 1).padStart(2, '0')}`;
    const chosen: QuestionBankItemV2[] = [];
    const missingByCell: GeneratedExamVariant['missingByCell'] = [];
    let reusedAny = false;

    for (const cell of matrix.cells) {
      const pool = poolsByCell.get(cell.matrixCellId) || [];
      const unused = pool.filter((q) => !globallyUsedIds.has(q.id));
      const picked: QuestionBankItemV2[] = [];

      for (const q of unused) {
        if (picked.length >= cell.questionCount) break;
        picked.push({...q, matrixCellId: cell.matrixCellId});
        globallyUsedIds.add(q.id);
      }

      if (picked.length < cell.questionCount) {
        missingByCell.push({
          cellId: cell.matrixCellId,
          topic: cell.topic,
          needed: cell.questionCount,
          allocated: picked.length,
        });
        if (pool.length > 0 && picked.length < cell.questionCount) {
          reusedAny = true;
        }
      }

      chosen.push(...picked);
    }

    variants.push({
      variantCode: code,
      title: `${matrix.title} — Đề ${code}`,
      matrixVersionId: matrix.matrixVersionId,
      questions: chosen,
      totalPoints: Math.round(chosen.reduce((s, q) => s + q.points, 0) * 100) / 100,
      isFullyDistinct: !reusedAny && missingByCell.length === 0,
      missingByCell,
    });
  }

  return {requestedCount: count, variants, shortageSummary};
}

/**
 * Safely shuffles options while keeping the answer linked by stable option ID (never breaks answers!).
 */
export function shuffleOptionsSafely(question: QuestionBankItemV2): QuestionBankItemV2 {
  if (!question.options || question.options.length < 2) return question;
  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  const correctOpt = question.options.find(
    (o) =>
      o.id.toLowerCase() === question.correctAnswer.toLowerCase() ||
      o.label.toLowerCase() === question.correctAnswer.toLowerCase(),
  );
  const shuffled = [...question.options];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const relabeled = shuffled.map((o, i) => ({...o, label: labels[i] || o.label}));
  const newCorrectLabel = correctOpt
    ? relabeled.find((o) => o.id === correctOpt.id)?.label || question.correctAnswer
    : question.correctAnswer;

  return {
    ...question,
    options: relabeled,
    correctAnswer: newCorrectLabel,
  };
}

import type {
  NormalizedMatrixDocument,
} from './matrixIntelligenceEngine';
import type {QuestionBankItemV2, QuestionType30Id} from '../types/education';
import type {CognitiveLevel, Grade, SkillCategory} from '../types/lesson';

export type MatrixLockMode = 'revision_scope_lock' | 'strict_exam_lock';

export interface MatrixLockLayers {
  gradeLock: boolean;
  curriculumLock: boolean;
  unitLock: boolean;
  topicLock: boolean;
  vocabularyLock: boolean;
  grammarLock: boolean;
  skillLock: boolean;
  questionTypeLock: boolean;
  cognitiveLevelLock: boolean;
  questionCountLock: boolean;
  scoreLock: boolean;
  sourceLock: boolean;
}

export interface MatrixLockState {
  id: string;
  matrixId: string;
  matrixVersionId: string;
  versionNumber: number;
  mode: MatrixLockMode;
  active: boolean;
  lockedAtMs: number;
  layers: MatrixLockLayers;
  allowedGrade: Grade;
  allowedCurriculum: string;
  allowedUnits: string[];
  allowedTopics: string[];
  allowedVocabulary: string[];
  allowedGrammar: string[];
  allowedSkills: SkillCategory[];
  allowedQuestionTypes: QuestionType30Id[];
  allowedCognitiveLevels: CognitiveLevel[];
  requiredQuestionCount: number;
  requiredTotalScore: number;
  allowedSources: string[];
}

export const DEFAULT_LOCK_LAYERS: MatrixLockLayers = {
  gradeLock: true,
  curriculumLock: true,
  unitLock: true,
  topicLock: true,
  vocabularyLock: true,
  grammarLock: true,
  skillLock: true,
  questionTypeLock: true,
  cognitiveLevelLock: true,
  questionCountLock: true,
  scoreLock: true,
  sourceLock: true,
};

/**
 * Common English function/carrier words that must NEVER be flagged as out-of-scope vocabulary
 * when forming natural question stems.
 */
export const ENGLISH_CARRIER_STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'in', 'on', 'at', 'to', 'of', 'for', 'with', 'by', 'from', 'as', 'into',
  'and', 'or', 'but', 'if', 'so', 'that', 'this', 'these', 'those', 'it',
  'they', 'we', 'you', 'he', 'she', 'his', 'her', 'their', 'our', 'your',
  'do', 'does', 'did', 'have', 'has', 'had', 'will', 'would', 'can', 'could',
  'should', 'must', 'may', 'might', 'not', 'no', 'yes', 'very', 'more', 'most',
  'choose', 'correct', 'answer', 'best', 'sentence', 'following', 'question',
  'read', 'listen', 'write', 'complete', 'word', 'blank', 'part', 'which', 'what',
  'who', 'where', 'when', 'why', 'how', 'true', 'false', 'mark', 'letter',
]);

/**
 * Activates a Matrix Lock ONLY when the teacher has explicitly confirmed the matrix.
 */
export function buildMatrixLockState(
  matrix: NormalizedMatrixDocument,
  mode: MatrixLockMode,
  layers: MatrixLockLayers = DEFAULT_LOCK_LAYERS,
): MatrixLockState {
  if (!matrix.confirmedByTeacher) {
    throw new Error('Chỉ kích hoạt Matrix Lock sau khi giáo viên xác nhận ma trận.');
  }

  return {
    id: `lock-${matrix.matrixVersionId}-${mode}`,
    matrixId: docIdOf(matrix),
    matrixVersionId: matrix.matrixVersionId,
    versionNumber: matrix.versionNumber,
    mode,
    active: true,
    lockedAtMs: Date.now(),
    layers,
    allowedGrade: matrix.grade,
    allowedCurriculum: matrix.curriculum,
    allowedUnits: Array.from(new Set(matrix.cells.flatMap((c) => [...c.unitIds, c.unitLabel]).filter(Boolean))),
    allowedTopics: Array.from(new Set(matrix.cells.map((c) => c.topic).filter(Boolean))),
    allowedVocabulary: Array.from(new Set(matrix.cells.flatMap((c) => c.targetVocabulary).filter(Boolean))),
    allowedGrammar: Array.from(new Set(matrix.cells.flatMap((c) => c.targetGrammar).filter(Boolean))),
    allowedSkills: Array.from(new Set(matrix.cells.map((c) => c.skill))),
    allowedQuestionTypes: Array.from(new Set(matrix.cells.map((c) => c.typeId))),
    allowedCognitiveLevels: Array.from(new Set(matrix.cells.map((c) => c.cognitiveLevel))),
    requiredQuestionCount: matrix.cells.reduce((s, c) => s + c.questionCount, 0),
    requiredTotalScore: Math.round(matrix.cells.reduce((s, c) => s + c.totalPoints, 0) * 100) / 100,
    allowedSources: Array.from(new Set([matrix.sourceFileName, ...matrix.cells.map((c) => c.sourceReference)].filter(Boolean))),
  };
}

function docIdOf(matrix: NormalizedMatrixDocument): string {
  return matrix.id || matrix.matrixVersionId;
}

export interface LockViolation {
  layer: keyof MatrixLockLayers;
  severity: 'error' | 'warning';
  messageVi: string;
  questionId?: string;
}

/**
 * Checks a set of questions/items against the active Matrix Lock.
 * Respects Revision Scope Lock (allows extra items) vs Strict Exam Lock (exact counts & scores).
 */
export function checkQuestionsAgainstLock(
  lock: MatrixLockState,
  questions: QuestionBankItemV2[],
): {passed: boolean; violations: LockViolation[]} {
  const violations: LockViolation[] = [];
  if (!lock.active) return {passed: true, violations: []};

  for (const q of questions) {
    if (lock.layers.gradeLock && q.grade !== lock.allowedGrade) {
      violations.push({
        layer: 'gradeLock',
        severity: lock.mode === 'strict_exam_lock' ? 'error' : 'warning',
        questionId: q.id,
        messageVi: `Câu "${q.id}" thuộc Lớp ${q.grade}, khác khối đã khóa (Lớp ${lock.allowedGrade}).`,
      });
    }
    if (lock.layers.skillLock && !lock.allowedSkills.includes(q.skill)) {
      violations.push({
        layer: 'skillLock',
        severity: 'error',
        questionId: q.id,
        messageVi: `Câu "${q.id}" có kỹ năng "${q.skill}" nằm ngoài ma trận đã khóa.`,
      });
    }
    if (lock.layers.questionTypeLock && !lock.allowedQuestionTypes.includes(q.typeId)) {
      violations.push({
        layer: 'questionTypeLock',
        severity: lock.mode === 'strict_exam_lock' ? 'error' : 'warning',
        questionId: q.id,
        messageVi: `Câu "${q.id}" dùng dạng "${q.typeId}" chưa có trong ma trận đã khóa.`,
      });
    }
    if (lock.layers.cognitiveLevelLock && !lock.allowedCognitiveLevels.includes(q.cognitiveLevel)) {
      violations.push({
        layer: 'cognitiveLevelLock',
        severity: 'warning',
        questionId: q.id,
        messageVi: `Câu "${q.id}" có mức độ "${q.cognitiveLevel}" chưa khai báo trong ma trận.`,
      });
    }
    if (
      lock.layers.unitLock &&
      lock.allowedUnits.length > 0 &&
      q.unitLabel &&
      !/^Mẫu\s/i.test(q.unitLabel)
    ) {
      const qUnitLower = q.unitLabel.toLowerCase();
      const matched = lock.allowedUnits.some(
        (u) => qUnitLower.includes(u.toLowerCase()) || u.toLowerCase().includes(qUnitLower),
      );
      if (!matched) {
        violations.push({
          layer: 'unitLock',
          severity: 'error',
          questionId: q.id,
          messageVi: `Câu "${q.id}" thuộc "${q.unitLabel}", vượt ngoài phạm vi Unit đã khóa.`,
        });
      }
    }
  }

  // Count & Score locks apply strictly in Strict Exam Lock mode
  if (lock.mode === 'strict_exam_lock') {
    if (lock.layers.questionCountLock && questions.length !== lock.requiredQuestionCount) {
      violations.push({
        layer: 'questionCountLock',
        severity: 'error',
        messageVi: `Strict Exam Lock: Số câu (${questions.length}) chưa khớp ma trận (${lock.requiredQuestionCount}).`,
      });
    }
    const actualScore = Math.round(questions.reduce((s, q) => s + q.points, 0) * 100) / 100;
    if (lock.layers.scoreLock && Math.abs(actualScore - lock.requiredTotalScore) > 0.01) {
      violations.push({
        layer: 'scoreLock',
        severity: 'error',
        messageVi: `Strict Exam Lock: Tổng điểm (${actualScore}) chưa khớp ma trận (${lock.requiredTotalScore}).`,
      });
    }
  }

  const hasError = violations.some((v) => v.severity === 'error');
  return {passed: !hasError, violations};
}

/**
 * Immutable Matrix Versioning: editing a locked matrix ALWAYS creates a new version
 * and reports impacted linked question IDs without overwriting assigned exams.
 */
export function createNextMatrixVersion(
  previous: NormalizedMatrixDocument,
  updatedCells: NormalizedMatrixDocument['cells'],
): {nextMatrix: NormalizedMatrixDocument; impactedCellIds: string[]} {
  const now = Date.now();
  const nextVersionNum = previous.versionNumber + 1;
  const nextVersionId = `mv-${now}-v${nextVersionNum}`;

  const impactedCellIds: string[] = [];
  for (const nextCell of updatedCells) {
    const prevCell = previous.cells.find((c) => c.matrixCellId === nextCell.matrixCellId);
    if (
      !prevCell ||
      prevCell.skill !== nextCell.skill ||
      prevCell.typeId !== nextCell.typeId ||
      prevCell.questionCount !== nextCell.questionCount ||
      prevCell.totalPoints !== nextCell.totalPoints ||
      prevCell.unitLabel !== nextCell.unitLabel
    ) {
      impactedCellIds.push(nextCell.matrixCellId);
    }
  }

  const nextMatrix: NormalizedMatrixDocument = {
    ...previous,
    matrixVersionId: nextVersionId,
    versionNumber: nextVersionNum,
    confirmedByTeacher: false, // Requires re-confirmation before re-locking
    updatedAtMs: now,
    cells: updatedCells.map((c) => ({...c, matrixVersionId: nextVersionId})),
  };

  return {nextMatrix, impactedCellIds};
}

/**
 * Checks whether a sentence uses target vocabulary vs common function carrier words.
 */
export function extractContentKeywords(sentence: string): string[] {
  return Array.from(
    new Set(
      sentence
        .toLowerCase()
        .replace(/[^a-z\s'-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !ENGLISH_CARRIER_STOP_WORDS.has(w)),
    ),
  );
}

import {GLOBAL_SUCCESS_UNITS} from './examCurriculum';
import type {CurriculumUnitRecord, SourceDocumentRecord} from '../types/education';
import {getEducationLevelFromGrade, type Grade, type HighSchoolGrade} from '../types/lesson';

export const GLOBAL_SUCCESS_SERIES = 'Global Success (GDPT 2018)';

/**
 * Builds the transparent Grade 1–12 curriculum index:
 * - Grades 10–12 reuse the verified Table of Contents from examCurriculum.ts.
 * - Grades 1–9 are transparent curriculum scaffolds tagged `pending_verification`
 *   so we NEVER fabricate official textbook Unit names or vocabulary.
 */
export function buildInitialCurriculum1to12(): CurriculumUnitRecord[] {
  const now = Date.now();
  const units: CurriculumUnitRecord[] = [];

  // Verified High School Units (Grades 10–12)
  ([10, 11, 12] as HighSchoolGrade[]).forEach((grade) => {
    const list = GLOBAL_SUCCESS_UNITS[grade] || [];
    list.forEach((u) => {
      units.push({
        id: u.id,
        grade,
        level: 'high_school',
        bookSeries: GLOBAL_SUCCESS_SERIES,
        edition: 'GDPT 2018',
        unitNumber: u.number,
        semester: u.semester,
        titleEn: u.title,
        titleVi: u.titleVi,
        theme: u.theme,
        lessons: u.topics,
        vocabularyFocus: u.knowledgeUnits.filter((k) => k.toLowerCase().includes('vocab')),
        grammarFocus: u.knowledgeUnits.filter((k) => k.toLowerCase().includes('grammar')),
        pronunciationFocus: u.knowledgeUnits.filter(
          (k) =>
            k.toLowerCase().includes('stress') ||
            k.toLowerCase().includes('consonant') ||
            k.toLowerCase().includes('vowel') ||
            k.toLowerCase().includes('intonation') ||
            k.toLowerCase().includes('elision') ||
            k.toLowerCase().includes('linking'),
        ),
        skillsFocus: ['listening', 'speaking', 'reading', 'writing', 'vocabulary', 'grammar', 'pronunciation'],
        learningOutcomes: u.learningOutcomes,
        verificationStatus: 'verified_toc',
        updatedAtMs: now,
      });
    });
  });

  // Transparent Grade 1–9 slots (no fabricated titles)
  // Primary 1–2 commonly use Starter/Unit scaffolds; 3–9 typically use 20 or 12 units depending on edition.
  const scaffoldCountByGrade: Record<number, number> = {
    1: 16,
    2: 16,
    3: 20,
    4: 20,
    5: 20,
    6: 12,
    7: 12,
    8: 12,
    9: 12,
  };

  ([1, 2, 3, 4, 5, 6, 7, 8, 9] as Grade[]).forEach((grade) => {
    const count = scaffoldCountByGrade[grade] || 12;
    const half = Math.ceil(count / 2);
    for (let i = 1; i <= count; i++) {
      units.push({
        id: `gs${grade}-u${i}`,
        grade,
        level: getEducationLevelFromGrade(grade),
        bookSeries: GLOBAL_SUCCESS_SERIES,
        edition: 'Cần đối chiếu bản in SGK',
        unitNumber: i,
        semester: i <= half ? 'hk1' : 'hk2',
        titleEn: `Unit ${i} (Chưa nhập tên SGK)`,
        titleVi: `Bài ${i} — Chờ giáo viên đối chiếu mục lục SGK`,
        theme: '',
        lessons: [],
        vocabularyFocus: [],
        grammarFocus: [],
        pronunciationFocus: [],
        skillsFocus:
          grade <= 2
            ? ['listening', 'speaking', 'vocabulary']
            : ['listening', 'speaking', 'reading', 'writing', 'vocabulary', 'grammar', 'pronunciation'],
        learningOutcomes: [],
        verificationStatus: 'pending_verification',
        updatedAtMs: now,
      });
    }
  });

  return units;
}

export const INITIAL_CURRICULUM_1_12: CurriculumUnitRecord[] = buildInitialCurriculum1to12();

export function getGradeGroupLabel(grade: Grade): string {
  if (grade <= 5) return 'Tiểu học (Lớp 1–5)';
  if (grade <= 9) return 'THCS (Lớp 6–9)';
  return 'THPT (Lớp 10–12)';
}

export function getVerificationBadge(status: CurriculumUnitRecord['verificationStatus']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'verified_toc':
      return {label: 'Đã đối chiếu mục lục', className: 'bg-emerald-50 text-emerald-800 border-emerald-200'};
    case 'teacher_verified':
      return {label: 'Giáo viên đã xác minh', className: 'bg-blue-50 text-blue-800 border-blue-200'};
    case 'pending_verification':
      return {label: 'Chưa xác minh SGK', className: 'bg-amber-50 text-amber-800 border-amber-200'};
    default:
      return {label: 'Bản nháp', className: 'bg-slate-100 text-slate-700 border-slate-200'};
  }
}

export const INITIAL_SOURCE_DOCUMENTS: SourceDocumentRecord[] = [
  {
    id: 'src-gs-10-12-toc',
    title: 'Mục lục Global Success 10, 11, 12 (GDPT 2018)',
    bookSeries: GLOBAL_SUCCESS_SERIES,
    grade: 10,
    level: 'high_school',
    edition: 'NXB Giáo dục Việt Nam — GDPT 2018',
    pageRange: 'Mục lục',
    fileType: 'text',
    extractedPreview: 'Đã tích hợp tên 30 Unit (10 Unit/khối) cho Tiếng Anh lớp 10, 11, 12 cùng chủ đề và yêu cầu cần đạt tham khảo.',
    linkedUnitIds: INITIAL_CURRICULUM_1_12.filter((u) => u.grade >= 10).map((u) => u.id),
    verificationStatus: 'verified',
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  },
];

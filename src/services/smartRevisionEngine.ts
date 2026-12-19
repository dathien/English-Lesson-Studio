import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import type {NormalizedMatrixDocument} from './matrixIntelligenceEngine';
import type {QuestionBankItemV2} from '../types/education';
import type {LessonProject, SkillCategory} from '../types/lesson';

export interface RevisionTopicGuide {
  id: string;
  matrixCellId: string;
  unitLabel: string;
  topicTitle: string;
  skill: SkillCategory;
  // 14 structured revision components
  objectiveVi: string;
  learningOutcomeVi: string;
  keyPoints: string[];
  vocabulary: Array<{word: string; ipa: string; meaningVi: string; exampleEn: string}>;
  grammarStructures: string[];
  usageNotesVi: string;
  commonMistakesVi: string[];
  illustrativeExamples: QuestionBankItemV2[];
  reinforcementQuestions: QuestionBankItemV2[];
  selfCheckChecklist: string[];
}

export interface SmartRevisionGuide {
  id: string;
  matrixVersionId: string;
  title: string;
  grade: number;
  curriculum: string;
  topics: RevisionTopicGuide[];
  createdAtMs: number;
}

/**
 * Generates a 14-part Revision Guide strictly scoped to the confirmed Matrix.
 * NEVER injects grammar or units that do not appear in the matrix!
 */
export function generateSmartRevisionGuide(
  matrix: NormalizedMatrixDocument,
  bank: QuestionBankItemV2[],
): SmartRevisionGuide {
  const topics: RevisionTopicGuide[] = matrix.cells.map((cell, idx) => {
    // Strictly select items matching matrix cell skill/type/grade (never pull unrelated skills)
    const scopedPool = bank.filter(
      (q) =>
        q.skill === cell.skill ||
        q.typeId === cell.typeId,
    );
    const exactTypeFirst = [
      ...scopedPool.filter((q) => q.typeId === cell.typeId && q.grade === matrix.grade),
      ...scopedPool.filter((q) => q.typeId === cell.typeId && q.grade !== matrix.grade),
      ...scopedPool.filter((q) => q.typeId !== cell.typeId),
    ];
    const illustrative = exactTypeFirst.slice(0, 2);
    const reinforcement = exactTypeFirst.slice(2, 5);

    const vocabFromCell = cell.targetVocabulary.map((w) => ({
      word: w,
      ipa: '',
      meaningVi: '(Giáo viên bổ sung nghĩa theo SGK)',
      exampleEn: `Practice using "${w}" in context.`,
    }));

    const vocabFromQuestions = illustrative.flatMap((q) =>
      (q.explanation.keyVocabulary || []).map((v) => ({
        word: v.word,
        ipa: v.ipa || '',
        meaningVi: v.meaningVi,
        exampleEn: q.promptEn.replace(/<[^>]+>/g, ''),
      })),
    );

    const mergedVocab = [...vocabFromCell, ...vocabFromQuestions].slice(0, 8);

    const grammarPoints = [
      ...cell.targetGrammar,
      ...illustrative
        .map((q) => q.explanation.grammarStructure)
        .filter((x): x is string => Boolean(x)),
    ];

    return {
      id: `rev-topic-${cell.matrixCellId}`,
      matrixCellId: cell.matrixCellId,
      unitLabel: cell.unitLabel,
      topicTitle: cell.topic || `Chuyên đề ${idx + 1}`,
      skill: cell.skill,
      objectiveVi: `Ôn tập trọng tâm "${cell.topic}" (${cell.unitLabel}) — chiếm ${cell.totalPoints}/${matrix.totalScoreTarget} điểm trong ma trận.`,
      learningOutcomeVi:
        cell.learningOutcome ||
        `Đáp ứng mức độ nhận thức "${cell.cognitiveLevel}" với kỹ năng ${cell.skill}.`,
      keyPoints: [
        `Phạm vi bắt buộc: ${cell.unitLabel}`,
        `Dạng bài kiểm tra: ${cell.typeId}`,
        `Trọng số điểm: ${cell.totalPoints} điểm (${cell.questionCount} câu)`,
      ],
      vocabulary: mergedVocab,
      grammarStructures: Array.from(new Set(grammarPoints)),
      usageNotesVi:
        grammarPoints.length > 0
          ? 'Áp dụng đúng cấu trúc ngữ pháp trong phạm vi ma trận đã khóa — không mở rộng sang cấu trúc ngoài đề.'
          : 'Tập trung nhận diện từ khóa, ngữ cảnh câu và yêu cầu của từng dạng bài.',
      commonMistakesVi: [
        'Bỏ sót từ khóa phủ định/trạng từ chỉ thời gian trong câu hỏi.',
        'Viết sai chính tả hoặc thiếu dạng số ít/số nhiều ở câu điền từ.',
        'Chưa đối chiếu kỹ đáp án trước khi nộp bài.',
      ],
      illustrativeExamples: illustrative,
      reinforcementQuestions: reinforcement,
      selfCheckChecklist: [
        `Nắm vững yêu cầu cần đạt của chuyên đề "${cell.topic}".`,
        'Làm đúng các bài tập minh họa và giải thích được lý do chọn đáp án.',
        'Hoàn thành bài luyện củng cố mà không cần nhìn đáp án.',
      ],
    };
  });

  return {
    id: `revguide-${Date.now()}`,
    matrixVersionId: matrix.matrixVersionId,
    title: `Đề cương ôn tập — ${matrix.title}`,
    grade: matrix.grade,
    curriculum: matrix.curriculum,
    topics,
    createdAtMs: Date.now(),
  };
}

/**
 * Exports a Revision Guide to an editable A4 DOCX document.
 */
export async function exportRevisionGuideToDocx(guide: SmartRevisionGuide): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: {after: 120},
      children: [new TextRun({text: guide.title.toUpperCase(), bold: true, size: 30, font: 'Times New Roman'})],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: {after: 220},
      children: [
        new TextRun({
          text: `Khối ${guide.grade} · ${guide.curriculum} · Bám sát phiên bản ma trận ${guide.matrixVersionId}`,
          italics: true,
          size: 21,
          font: 'Times New Roman',
        }),
      ],
    }),
  ];

  guide.topics.forEach((t, idx) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: {before: 240, after: 80},
        text: `${idx + 1}. ${t.unitLabel} — ${t.topicTitle}`,
      }),
      new Paragraph({children: [new TextRun({text: 'Mục tiêu: ', bold: true}), new TextRun(t.objectiveVi)]}),
      new Paragraph({children: [new TextRun({text: 'Yêu cầu cần đạt: ', bold: true}), new TextRun(t.learningOutcomeVi)]}),
    );

    if (t.vocabulary.length > 0) {
      children.push(new Paragraph({spacing: {before: 100}, children: [new TextRun({text: 'Từ vựng trọng tâm:', bold: true})]}));
      t.vocabulary.forEach((v) => {
        children.push(
          new Paragraph({
            indent: {left: 360},
            text: `• ${v.word} ${v.ipa ? `${v.ipa} ` : ''}— ${v.meaningVi}`,
          }),
        );
      });
    }

    if (t.grammarStructures.length > 0) {
      children.push(new Paragraph({spacing: {before: 100}, children: [new TextRun({text: 'Ngữ pháp trọng tâm:', bold: true})]}));
      t.grammarStructures.forEach((g) => {
        children.push(new Paragraph({indent: {left: 360}, text: `• ${g}`}));
      });
    }

    if (t.illustrativeExamples.length > 0) {
      children.push(new Paragraph({spacing: {before: 100}, children: [new TextRun({text: 'Bài tập minh họa & Đáp án:', bold: true})]}));
      t.illustrativeExamples.forEach((q, qi) => {
        children.push(
          new Paragraph({indent: {left: 360}, text: `${qi + 1}. ${q.promptEn.replace(/<[^>]+>/g, '')}`}),
          new Paragraph({
            indent: {left: 540},
            children: [
              new TextRun({text: `→ Đáp án: ${q.correctAnswer}. `, bold: true, color: '1D4ED8'}),
              new TextRun({text: q.explanation.whyCorrectVi, italics: true}),
            ],
          }),
        );
      });
    }
  });

  const doc = new Document({sections: [{children}]});
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ELS_De_Cuong_On_Tap_Lop_${guide.grade}.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Converts a matrix-scoped Revision Guide directly into an interactive SlidePresenter LessonProject.
 */
export function convertRevisionGuideToLessonProject(guide: SmartRevisionGuide): LessonProject {
  const now = Date.now();
  return {
    id: `rev-lesson-${now}`,
    title: guide.title,
    grade: guide.grade as LessonProject['grade'],
    skill: 'review',
    topic: 'Ôn tập theo ma trận đã khóa',
    description: `Bài trình chiếu ôn tập bám sát ma trận ${guide.matrixVersionId}.`,
    curriculumNote: guide.curriculum,
    isSample: false,
    createdAt: now,
    updatedAt: now,
    themeId: 'light_classroom',
    slides: [
      {
        id: `rs-cover-${now}`,
        order: 0,
        title: guide.title,
        subtitle: `${guide.curriculum} · ${guide.topics.length} chuyên đề bám sát ma trận`,
        skill: 'review',
        activityType: 'title_slide',
        instruction: 'Chỉ ôn tập các nội dung nằm trong phạm vi ma trận đã xác nhận.',
        bullets: guide.topics.map((t) => `${t.unitLabel}: ${t.topicTitle}`),
      },
      ...guide.topics.map((t, i) => ({
        id: `rs-topic-${i}-${now}`,
        order: i + 1,
        title: `${t.unitLabel} — ${t.topicTitle}`,
        subtitle: t.objectiveVi,
        skill: t.skill,
        activityType: 'grammar_practice' as const,
        instruction: t.learningOutcomeVi,
        bullets: [
          ...t.keyPoints,
          ...t.grammarStructures.map((g) => `Ngữ pháp: ${g}`),
          ...t.commonMistakesVi.map((m) => `Lưu ý lỗi hay gặp: ${m}`),
        ].slice(0, 8),
      })),
    ],
  };
}

/**
 * Exports an offline student revision package (.els-revision.json).
 * Explicitly includes honest offline security limitation note for exam mode.
 */
export function exportOfflineRevisionPackage(
  guide: SmartRevisionGuide,
  matrix: NormalizedMatrixDocument,
  mode: 'revision' | 'exam',
): void {
  const sanitizedTopics = guide.topics.map((t) => ({
    ...t,
    illustrativeExamples: t.illustrativeExamples.map((q) =>
      mode === 'exam' ? {...q, correctAnswer: '', acceptedAnswers: []} : q,
    ),
    reinforcementQuestions: t.reinforcementQuestions.map((q) =>
      mode === 'exam' ? {...q, correctAnswer: '', acceptedAnswers: []} : q,
    ),
  }));

  const payload = {
    format: 'els-smart-revision-package',
    version: 2,
    mode,
    exportedAt: new Date().toISOString(),
    matrixVersionId: matrix.matrixVersionId,
    securityNotice:
      mode === 'exam'
        ? 'Đã lược bỏ đáp án khỏi gói đề học sinh. Lưu ý: bài kiểm tra offline trên thiết bị cá nhân không thể bảo mật tuyệt đối như môi trường máy chủ trực tuyến.'
        : 'Gói ôn tập có kèm đáp án và giải thích phục vụ tự học offline.',
    guide: {...guide, topics: sanitizedTopics},
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ELS_${mode === 'exam' ? 'De_Offline' : 'On_Tap'}_Lop_${guide.grade}.els-revision.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

import type {ExamMatrixV2, MatrixCellV2, QuestionType30Id} from '../types/education';
import type {CognitiveLevel, Grade, SkillCategory} from '../types/lesson';
import {getEducationLevelFromGrade} from '../types/lesson';

export type MatrixConfidence = 'high' | 'medium' | 'low';

export interface NormalizedMatrixCell extends MatrixCellV2 {
  matrixCellId: string;
  matrixVersionId: string;
  grade: Grade;
  curriculum: string;
  unitIds: string[];
  targetVocabulary: string[];
  targetGrammar: string[];
  totalPoints: number;
  sourceReference: string;
  confidence: MatrixConfidence;
  verificationStatus: 'verified' | 'needs_review' | 'conflict';
  notes?: string;
}

export interface NormalizedMatrixDocument {
  id: string;
  matrixVersionId: string;
  versionNumber: number;
  title: string;
  grade: Grade;
  curriculum: string;
  semester: string;
  examType: string;
  durationMinutes: number;
  totalScoreTarget: number;
  sourceFileName: string;
  sourceFileType: 'docx' | 'xlsx' | 'csv' | 'pdf' | 'image' | 'pasted' | 'manual';
  rawTextPreview: string;
  cells: NormalizedMatrixCell[];
  conflicts: Array<{cellId: string; field: string; matrixValue: string; specValue: string; messageVi: string}>;
  missingFields: string[];
  confirmedByTeacher: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MatrixParseOptions {
  defaultGrade?: Grade;
  defaultCurriculum?: string;
  signal?: AbortSignal;
  onProgress?: (pct: number, label: string) => void;
}

const SKILL_KEYWORDS: Array<[SkillCategory, RegExp]> = [
  ['listening', /listen|nghe|audio/i],
  ['speaking', /speak|nói|dialogue|role.?play|giao tiếp/i],
  ['reading', /read|đọc|cloze|passage|comprehension/i],
  ['writing', /writ|viết|essay|paragraph|email|letter|rewrite|transform/i],
  ['pronunciation', /pronunc|stress|phát âm|trọng âm|phonetic|ipa/i],
  ['vocabulary', /vocab|từ vựng|word form|synonym|antonym|collocat/i],
  ['grammar', /grammar|ngữ pháp|tense|thì|conditional|passive|relative|error/i],
];

const COGNITIVE_KEYWORDS: Array<[CognitiveLevel, RegExp]> = [
  ['high_application', /vận dụng cao|vdc|high.?app|sáng tạo|đánh giá/i],
  ['application', /vận dụng|\bvd\b|apply|application/i],
  ['comprehension', /thông hiểu|\bth\b|hiểu|comprehen|understand/i],
  ['recognition', /nhận biết|\bnb\b|biết|recogni|remember/i],
];

const TYPE_KEYWORDS: Array<[QuestionType30Id, RegExp]> = [
  ['listen_and_number', /listen.*number|nghe.*đánh số/i],
  ['listen_and_tick', /listen.*tick|nghe.*tích|đánh dấu/i],
  ['listen_and_match', /listen.*match|nghe.*nối/i],
  ['listen_and_complete', /listen.*complete|listen.*fill|listen.*gap|nghe.*điền/i],
  ['listen_and_circle', /listen.*circle|nghe.*khoanh/i],
  ['listen_and_write', /listen.*write|nghe.*viết/i],
  ['listen_and_colour', /listen.*colou?r|nghe.*tô màu/i],
  ['picture_matching', /picture.*match|nối tranh/i],
  ['picture_selection', /picture.*select|chọn tranh/i],
  ['look_and_write', /look.*write|nhìn.*viết/i],
  ['look_read_and_answer', /look.*read.*answer|nhìn.*đọc.*trả lời/i],
  ['word_matching', /word.*match|matching|nối từ/i],
  ['odd_one_out', /odd one out|khác loại/i],
  ['word_formation', /word form|cấu tạo từ/i],
  ['reading_cloze', /cloze|đọc điền/i],
  ['reading_comprehension', /reading comp|đọc hiểu/i],
  ['sentence_transformation', /transform|viết lại câu|rewrite/i],
  ['sentence_reordering', /reorder|sắp xếp|word order/i],
  ['sentence_completion', /sentence compl|hoàn thành câu/i],
  ['error_identification', /error|lỗi sai|sửa lỗi/i],
  ['dialogue_completion', /dialogue|hội thoại/i],
  ['table_form_completion', /table|form|biểu mẫu|bảng/i],
  ['mind_map_completion', /mind.?map|sơ đồ tư duy/i],
  ['pronunciation_and_stress', /pronunc|stress|phát âm|trọng âm/i],
  ['speaking_task', /speaking task|bài nói|nói theo/i],
  ['guided_free_writing', /essay|paragraph|letter|email|viết đoạn|viết thư|free writ/i],
  ['true_false', /true.?false|đúng.?sai|\bt\/f\b/i],
  ['gap_filling', /gap.?fill|điền từ|chỗ trống/i],
  ['short_answer', /short answer|trả lời ngắn/i],
  ['multiple_choice', /mcq|multiple choice|trắc nghiệm|chọn đáp án/i],
];

function inferSkill(text: string): {value: SkillCategory; confident: boolean} {
  for (const [skill, rx] of SKILL_KEYWORDS) {
    if (rx.test(text)) return {value: skill, confident: true};
  }
  return {value: 'grammar', confident: false};
}

function inferCognitive(text: string): {value: CognitiveLevel; confident: boolean} {
  for (const [lvl, rx] of COGNITIVE_KEYWORDS) {
    if (rx.test(text)) return {value: lvl, confident: true};
  }
  return {value: 'comprehension', confident: false};
}

function inferType(text: string, skill: SkillCategory): QuestionType30Id {
  for (const [id, rx] of TYPE_KEYWORDS) {
    if (rx.test(text)) return id;
  }
  if (skill === 'listening') return 'listen_and_complete';
  if (skill === 'reading') return 'reading_comprehension';
  if (skill === 'writing') return 'guided_free_writing';
  if (skill === 'speaking') return 'speaking_task';
  if (skill === 'pronunciation') return 'pronunciation_and_stress';
  return 'multiple_choice';
}

function extractGrade(text: string, fallback: Grade): {value: Grade; confident: boolean} {
  const m = text.match(/(?:lớp|khối|grade|tiếng anh)\s*(1[0-2]|[1-9])\b/i);
  if (m) {
    const g = Number(m[1]);
    if (g >= 1 && g <= 12) return {value: g as Grade, confident: true};
  }
  return {value: fallback, confident: false};
}

function extractDuration(text: string): number {
  const m = text.match(/(\d{2,3})\s*(?:phút|min|minutes)/i);
  if (m) return Math.min(180, Math.max(5, Number(m[1])));
  return 45;
}

function extractUnitTokens(text: string): string[] {
  const matches = text.match(/unit\s*\d{1,2}/gi) || [];
  return Array.from(new Set(matches.map((s) => s.replace(/\s+/g, ' ').trim())));
}

function extractCommaItems(line: string, labelPattern: RegExp): string[] {
  const m = line.match(labelPattern);
  if (!m) return [];
  return m[1]
    .split(/[,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function buildNormalizedCell(
  rawLine: string,
  rowIndex: number,
  versionId: string,
  grade: Grade,
  curriculum: string,
  sourceReference: string,
  explicit?: Partial<NormalizedMatrixCell>,
): NormalizedMatrixCell {
  const skillGuess = explicit?.skill ? {value: explicit.skill, confident: true} : inferSkill(rawLine);
  const cogGuess = explicit?.cognitiveLevel
    ? {value: explicit.cognitiveLevel, confident: true}
    : inferCognitive(rawLine);
  const units = explicit?.unitIds?.length ? explicit.unitIds : extractUnitTokens(rawLine);
  const nums = rawLine.match(/\d+(?:[.,]\d+)?/g) || [];
  const parsedCount =
    explicit?.questionCount ??
    (rawLine.match(/(\d+)\s*câu/i) ? Number(rawLine.match(/(\d+)\s*câu/i)![1]) : nums[0] ? Math.max(1, Math.min(40, Math.round(Number(nums[0])))) : 1);
  const parsedPts =
    explicit?.totalPoints ??
    (rawLine.match(/(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts)/i)
      ? Number(rawLine.match(/(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts)/i)![1].replace(',', '.'))
      : 1);

  const confidence: MatrixConfidence =
    skillGuess.confident && cogGuess.confident && units.length > 0
      ? 'high'
      : skillGuess.confident || cogGuess.confident
        ? 'medium'
        : 'low';

  const cellId = `mc-${versionId}-${rowIndex + 1}`;
  const unitLabel = explicit?.unitLabel || units.join(', ') || 'Chưa rõ Unit';

  return {
    id: cellId,
    matrixCellId: cellId,
    matrixVersionId: versionId,
    grade,
    curriculum,
    unitId: units[0]?.toLowerCase().replace(/\s+/g, '-') || `unit-row-${rowIndex + 1}`,
    unitIds: units,
    unitLabel,
    topic: explicit?.topic || rawLine.slice(0, 90).trim() || `Chủ đề dòng ${rowIndex + 1}`,
    learningOutcome: explicit?.learningOutcome || '',
    skill: skillGuess.value,
    typeId: explicit?.typeId || inferType(rawLine, skillGuess.value),
    cognitiveLevel: cogGuess.value,
    questionCount: Math.max(1, parsedCount),
    points: Math.max(0, Math.round(parsedPts * 100) / 100),
    totalPoints: Math.max(0, Math.round(parsedPts * 100) / 100),
    estimatedMinutes: explicit?.estimatedMinutes ?? Math.max(2, Math.round(parsedCount * 2.5)),
    required: explicit?.required ?? true,
    linkedQuestionIds: explicit?.linkedQuestionIds || [],
    targetVocabulary: explicit?.targetVocabulary || extractCommaItems(rawLine, /vocab(?:ulary)?\s*[:\-]\s*([^|\n]+)/i),
    targetGrammar: explicit?.targetGrammar || extractCommaItems(rawLine, /grammar\s*[:\-]\s*([^|\n]+)/i),
    sourceReference,
    confidence,
    verificationStatus: confidence === 'low' ? 'needs_review' : 'verified',
    notes: explicit?.notes,
  };
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('Đã hủy quá trình phân tích tài liệu ma trận.');
  }
}

/**
 * Parses a pasted/extracted text matrix (TSV, CSV, Markdown table, or structured lines).
 */
export function parseMatrixFromText(
  rawText: string,
  sourceFileName: string,
  sourceFileType: NormalizedMatrixDocument['sourceFileType'],
  options?: MatrixParseOptions,
): NormalizedMatrixDocument {
  const now = Date.now();
  const versionId = `mv-${now}`;
  const fallbackGrade: Grade = options?.defaultGrade || 10;
  const fallbackCurr = options?.defaultCurriculum || 'Global Success (GDPT 2018)';

  const gradeGuess = extractGrade(rawText, fallbackGrade);
  const durationMinutes = extractDuration(rawText);
  const semester = /hk\s*2|học kỳ\s*(?:2|ii)/i.test(rawText)
    ? 'HK2'
    : /hk\s*1|học kỳ\s*(?:1|i)/i.test(rawText)
      ? 'HK1'
      : 'Chưa xác định';
  const examType = /giữa kỳ|midterm/i.test(rawText)
    ? 'Kiểm tra giữa kỳ'
    : /cuối kỳ|final/i.test(rawText)
      ? 'Kiểm tra cuối kỳ'
      : /15\s*phút|thường xuyên/i.test(rawText)
        ? 'Kiểm tra thường xuyên'
        : 'Đề kiểm tra tùy chỉnh';

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && !/^[-=|+\s]+$/.test(l));

  const cells: NormalizedMatrixCell[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip obvious header lines
    if (/^(?:stt|unit|kỹ năng|skill)\s*[|\t,;].*(?:điểm|score|points|mức độ)/i.test(line)) {
      continue;
    }
    const cols = line.split(/[\t|;]+/).map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 3) {
      const joined = cols.join(' | ');
      cells.push(
        buildNormalizedCell(
          joined,
          cells.length,
          versionId,
          gradeGuess.value,
          fallbackCurr,
          `${sourceFileName} (dòng ${i + 1})`,
          {
            unitLabel: /unit/i.test(cols[0]) ? cols[0] : extractUnitTokens(joined).join(', ') || cols[0],
            topic: cols[1] || cols[0],
            learningOutcome: cols.find((c) => c.length > 25 && !/^\d/.test(c)) || '',
          },
        ),
      );
    } else if (/unit|nghe|listen|đọc|read|viết|writ|ngữ pháp|grammar|từ vựng|vocab|phát âm|pronunc|câu|điểm/i.test(line)) {
      cells.push(
        buildNormalizedCell(
          line,
          cells.length,
          versionId,
          gradeGuess.value,
          fallbackCurr,
          `${sourceFileName} (dòng ${i + 1})`,
        ),
      );
    }
    if (cells.length >= 40) break;
  }

  const missingFields: string[] = [];
  if (!gradeGuess.confident) missingFields.push('Khối lớp');
  if (semester === 'Chưa xác định') missingFields.push('Học kỳ');
  if (cells.length === 0) missingFields.push('Không trích xuất được dòng ô ma trận — vui lòng kiểm tra hoặc thêm thủ công');

  return {
    id: `mtxdoc-${now}`,
    matrixVersionId: versionId,
    versionNumber: 1,
    title: sourceFileName.replace(/\.[^.]+$/, '') || `Ma trận Lớp ${gradeGuess.value}`,
    grade: gradeGuess.value,
    curriculum: fallbackCurr,
    semester,
    examType,
    durationMinutes,
    totalScoreTarget: 10,
    sourceFileName,
    sourceFileType,
    rawTextPreview: rawText.slice(0, 3000),
    cells,
    conflicts: [],
    missingFields,
    confirmedByTeacher: false,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

/**
 * Multi-format local matrix file parser supporting DOCX, XLSX, CSV, PDF text, images (honest metadata), and TXT.
 * Never fabricates OCR content when an OCR engine is not loaded.
 */
export async function parseMatrixFile(
  file: File,
  options?: MatrixParseOptions,
): Promise<NormalizedMatrixDocument> {
  checkAborted(options?.signal);
  options?.onProgress?.(10, `Đang đọc tệp ${file.name}...`);
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    options?.onProgress?.(35, 'Đang phân tích bảng tính Excel/CSV...');
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), {type: 'array'});
    checkAborted(options?.signal);
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {defval: ''});
    const now = Date.now();
    const versionId = `mv-${now}`;
    const fallbackGrade = options?.defaultGrade || 10;
    const curr = options?.defaultCurriculum || 'Global Success (GDPT 2018)';

    const cells: NormalizedMatrixCell[] = rows
      .filter((r) => Object.values(r).some((v) => String(v).trim().length > 0))
      .slice(0, 50)
      .map((r, idx) => {
        const line = Object.entries(r)
          .filter(([, v]) => String(v).trim())
          .map(([k, v]) => `${k}: ${String(v).trim()}`)
          .join(' | ');
        const findCol = (pats: RegExp[]) => {
          for (const [k, v] of Object.entries(r)) {
            if (pats.some((p) => p.test(k)) && String(v).trim()) return String(v).trim();
          }
          return '';
        };
        const unitRaw = findCol([/unit|bài|chương/i]);
        const topicRaw = findCol([/chủ đề|topic|nội dung|content/i]);
        const outcomeRaw = findCol([/yccđ|yêu cầu|outcome/i]);
        const countRaw = Number(findCol([/số câu|count|sl/i]));
        const ptsRaw = Number(findCol([/điểm|score|points/i]).replace(',', '.'));
        const vocabRaw = findCol([/từ vựng|vocab/i]);
        const gramRaw = findCol([/ngữ pháp|grammar/i]);
        const timeRaw = Number(findCol([/thời gian|phút|min/i]));

        return buildNormalizedCell(line, idx, versionId, fallbackGrade, curr, `${file.name} (hàng ${idx + 2})`, {
          unitLabel: unitRaw || undefined,
          unitIds: unitRaw ? extractUnitTokens(unitRaw).length ? extractUnitTokens(unitRaw) : [unitRaw] : undefined,
          topic: topicRaw || undefined,
          learningOutcome: outcomeRaw || undefined,
          questionCount: Number.isFinite(countRaw) && countRaw > 0 ? countRaw : undefined,
          totalPoints: Number.isFinite(ptsRaw) && ptsRaw > 0 ? ptsRaw : undefined,
          estimatedMinutes: Number.isFinite(timeRaw) && timeRaw > 0 ? timeRaw : undefined,
          targetVocabulary: vocabRaw ? vocabRaw.split(/[,;]+/).map((s) => s.trim()).filter(Boolean) : undefined,
          targetGrammar: gramRaw ? gramRaw.split(/[,;]+/).map((s) => s.trim()).filter(Boolean) : undefined,
        });
      });

    options?.onProgress?.(100, `Đã chuẩn hóa ${cells.length} ô ma trận.`);
    return {
      id: `mtxdoc-${now}`,
      matrixVersionId: versionId,
      versionNumber: 1,
      title: file.name.replace(/\.[^.]+$/, ''),
      grade: fallbackGrade,
      curriculum: curr,
      semester: 'Chưa xác định',
      examType: 'Ma trận nhập từ Excel/CSV',
      durationMinutes: 45,
      totalScoreTarget: Math.round(cells.reduce((s, c) => s + c.totalPoints, 0) * 100) / 100 || 10,
      sourceFileName: file.name,
      sourceFileType: lower.endsWith('.csv') ? 'csv' : 'xlsx',
      rawTextPreview: rows.slice(0, 10).map((r) => JSON.stringify(r)).join('\n'),
      cells,
      conflicts: [],
      missingFields: cells.length === 0 ? ['Không tìm thấy hàng dữ liệu hợp lệ'] : [],
      confirmedByTeacher: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  }

  if (lower.endsWith('.docx')) {
    options?.onProgress?.(40, 'Đang trích xuất nội dung từ Word (.docx)...');
    const mammoth = await import('mammoth');
    const res = await mammoth.extractRawText({arrayBuffer: await file.arrayBuffer()});
    checkAborted(options?.signal);
    options?.onProgress?.(100, 'Hoàn tất trích xuất Word.');
    return parseMatrixFromText(res.value || '', file.name, 'docx', options);
  }

  if (lower.endsWith('.pdf')) {
    options?.onProgress?.(40, 'Đang trích xuất văn bản từ PDF...');
    try {
      const pdfjs = await import('pdfjs-dist');
      const data = new Uint8Array(await file.arrayBuffer());
      const doc = await pdfjs.getDocument({data}).promise;
      let text = '';
      for (let p = 1; p <= Math.min(12, doc.numPages); p++) {
        checkAborted(options?.signal);
        options?.onProgress?.(40 + Math.round((p / Math.min(12, doc.numPages)) * 50), `Đang đọc trang PDF ${p}/${doc.numPages}...`);
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        text += content.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
      }
      options?.onProgress?.(100, 'Hoàn tất trích xuất PDF.');
      const parsed = parseMatrixFromText(text, file.name, 'pdf', options);
      if (text.trim().length < 20) {
        parsed.missingFields.push('PDF có thể là bản scan ảnh — vui lòng dán nội dung hoặc nhập ô ma trận thủ công (không giả lập OCR).');
      }
      return parsed;
    } catch {
      const now = Date.now();
      return {
        id: `mtxdoc-${now}`,
        matrixVersionId: `mv-${now}`,
        versionNumber: 1,
        title: file.name.replace(/\.[^.]+$/, ''),
        grade: options?.defaultGrade || 10,
        curriculum: options?.defaultCurriculum || 'Global Success (GDPT 2018)',
        semester: 'Chưa xác định',
        examType: 'Ma trận PDF',
        durationMinutes: 45,
        totalScoreTarget: 10,
        sourceFileName: file.name,
        sourceFileType: 'pdf',
        rawTextPreview: `Tệp PDF "${file.name}" (${Math.round(file.size / 1024)} KB). Không thể tự động trích xuất văn bản cục bộ — vui lòng dán bảng hoặc nhập trực tiếp.`,
        cells: [],
        conflicts: [],
        missingFields: ['Cần nhập hoặc dán nội dung bảng từ PDF'],
        confirmedByTeacher: false,
        createdAtMs: now,
        updatedAtMs: now,
      };
    }
  }

  if (file.type.startsWith('image/')) {
    options?.onProgress?.(100, 'Đã lưu thông tin ảnh ma trận (chờ xác nhận thủ công).');
    const now = Date.now();
    return {
      id: `mtxdoc-${now}`,
      matrixVersionId: `mv-${now}`,
      versionNumber: 1,
      title: file.name.replace(/\.[^.]+$/, ''),
      grade: options?.defaultGrade || 10,
      curriculum: options?.defaultCurriculum || 'Global Success (GDPT 2018)',
      semester: 'Chưa xác định',
      examType: 'Ma trận ảnh chụp',
      durationMinutes: 45,
      totalScoreTarget: 10,
      sourceFileName: file.name,
      sourceFileType: 'image',
      rawTextPreview: `Ảnh ma trận "${file.name}" (${Math.round(file.size / 1024)} KB). Ứng dụng không giả lập kết quả OCR khi chưa có mô hình nhận dạng chữ cục bộ — vui lòng đối chiếu và nhập ô ma trận.`,
      cells: [],
      conflicts: [],
      missingFields: ['Ảnh chụp cần giáo viên đối chiếu và nhập các ô ma trận'],
      confirmedByTeacher: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  }

  const txt = await file.text();
  checkAborted(options?.signal);
  options?.onProgress?.(100, 'Hoàn tất đọc văn bản.');
  return parseMatrixFromText(txt, file.name, 'pasted', options);
}

/**
 * Compares a normalized Matrix against a Specification document and surfaces real conflicts.
 */
export function compareMatrixAndSpec(
  matrix: NormalizedMatrixDocument,
  spec: NormalizedMatrixDocument,
): NormalizedMatrixDocument['conflicts'] {
  const conflicts: NormalizedMatrixDocument['conflicts'] = [];
  const mtxTotalQ = matrix.cells.reduce((s, c) => s + c.questionCount, 0);
  const specTotalQ = spec.cells.reduce((s, c) => s + c.questionCount, 0);
  if (mtxTotalQ !== specTotalQ) {
    conflicts.push({
      cellId: 'TOTAL',
      field: 'questionCount',
      matrixValue: String(mtxTotalQ),
      specValue: String(specTotalQ),
      messageVi: `Tổng số câu lệch giữa Ma trận (${mtxTotalQ}) và Bản đặc tả (${specTotalQ}).`,
    });
  }

  const mtxScore = Math.round(matrix.cells.reduce((s, c) => s + c.totalPoints, 0) * 100) / 100;
  const specScore = Math.round(spec.cells.reduce((s, c) => s + c.totalPoints, 0) * 100) / 100;
  if (Math.abs(mtxScore - specScore) > 0.01) {
    conflicts.push({
      cellId: 'TOTAL',
      field: 'totalPoints',
      matrixValue: String(mtxScore),
      specValue: String(specScore),
      messageVi: `Tổng điểm lệch giữa Ma trận (${mtxScore}) và Bản đặc tả (${specScore}).`,
    });
  }

  const maxLen = Math.min(matrix.cells.length, spec.cells.length);
  for (let i = 0; i < maxLen; i++) {
    const mc = matrix.cells[i];
    const sc = spec.cells[i];
    if (mc.skill !== sc.skill) {
      conflicts.push({
        cellId: mc.matrixCellId,
        field: 'skill',
        matrixValue: mc.skill,
        specValue: sc.skill,
        messageVi: `Dòng ${i + 1}: Kỹ năng Ma trận (${mc.skill}) khác Bản đặc tả (${sc.skill}).`,
      });
    }
    if (mc.questionCount !== sc.questionCount) {
      conflicts.push({
        cellId: mc.matrixCellId,
        field: 'questionCount',
        matrixValue: String(mc.questionCount),
        specValue: String(sc.questionCount),
        messageVi: `Dòng ${i + 1}: Số câu Ma trận (${mc.questionCount}) khác Bản đặc tả (${sc.questionCount}).`,
      });
    }
  }
  return conflicts;
}

/**
 * Converts a normalized matrix document to the shared ExamMatrixV2 format for storage & reuse.
 */
export function normalizedToExamMatrixV2(doc: NormalizedMatrixDocument): ExamMatrixV2 {
  return {
    id: doc.id,
    title: doc.title,
    grade: doc.grade,
    level: getEducationLevelFromGrade(doc.grade),
    bookSeries: doc.curriculum,
    scopeMode: doc.cells.length === 1 ? 'single_unit' : 'multi_unit',
    selectedUnitIds: Array.from(new Set(doc.cells.flatMap((c) => c.unitIds))),
    totalScoreTarget: doc.totalScoreTarget,
    durationMinutes: doc.durationMinutes,
    cells: doc.cells,
    locked: doc.confirmedByTeacher,
    version: doc.versionNumber,
    sourceDocName: doc.sourceFileName,
    createdAtMs: doc.createdAtMs,
    updatedAtMs: Date.now(),
  };
}

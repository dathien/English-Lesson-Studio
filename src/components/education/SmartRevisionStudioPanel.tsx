import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileDown,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  XCircle,
} from 'lucide-react';
import type {QuestionBankItemV2, QuestionType30Id} from '../../types/education';
import type {CognitiveLevel, Grade, LessonProject, SkillCategory} from '../../types/lesson';
import {COGNITIVE_LABELS, SKILL_SHORT_LABELS} from '../../types/lesson';
import {QUESTION_TYPES_30} from '../../data/questionTypes30';
import {educationStore} from '../../services/educationStore';
import {
  compareMatrixAndSpec,
  normalizedToExamMatrixV2,
  parseMatrixFile,
  parseMatrixFromText,
  type NormalizedMatrixCell,
  type NormalizedMatrixDocument,
} from '../../services/matrixIntelligenceEngine';
import {
  DEFAULT_LOCK_LAYERS,
  buildMatrixLockState,
  checkQuestionsAgainstLock,
  createNextMatrixVersion,
  type MatrixLockLayers,
  type MatrixLockMode,
} from '../../services/matrixLockEngine';
import {runIndependentMatrixValidation} from '../../services/matrixValidationEngine';
import {
  convertRevisionGuideToLessonProject,
  exportOfflineRevisionPackage,
  exportRevisionGuideToDocx,
  generateSmartRevisionGuide,
  type SmartRevisionGuide,
} from '../../services/smartRevisionEngine';
import {generateExamSetFromMatrix, shuffleOptionsSafely} from '../../services/smartExamSetEngine';
import {buildExamDocxBlob} from '../../services/examPackageExporter';

interface SmartRevisionStudioPanelProps {
  initialGrade?: Grade;
  onPresentLesson?: (lesson: LessonProject) => void;
  onAssignQuestions?: (title: string, grade: Grade, questions: QuestionBankItemV2[]) => void;
}

type StudioStep = 'ingest' | 'lock' | 'validate' | 'revision' | 'exam_sets';

const SAMPLE_MATRIX_PASTE = `Unit 1 | Family Life — Hiện tại đơn & Công việc nhà | Vocab: chore, breadwinner, laundry | Grammar: Present simple vs continuous | 4 câu | 4 điểm | Nhận biết
Unit 2 | Humans and the Environment — Đọc hiểu lối sống xanh | Vocab: carbon footprint, recycle | 4 câu | 4 điểm | Thông hiểu
Unit 3 | Music — Viết lại câu & Từ nối | Grammar: Compound sentences | 2 câu | 2 điểm | Vận dụng`;

const LOCK_LAYER_LABELS: Array<[keyof MatrixLockLayers, string]> = [
  ['gradeLock', 'Grade Lock (Khối lớp)'],
  ['curriculumLock', 'Curriculum Lock (Bộ sách)'],
  ['unitLock', 'Unit Lock (Phạm vi Unit)'],
  ['topicLock', 'Topic Lock (Chủ đề)'],
  ['vocabularyLock', 'Vocabulary Lock (Từ vựng mục tiêu)'],
  ['grammarLock', 'Grammar Lock (Ngữ pháp mục tiêu)'],
  ['skillLock', 'Skill Lock (Kỹ năng)'],
  ['questionTypeLock', 'Question Type Lock (Dạng bài)'],
  ['cognitiveLevelLock', 'Cognitive Level Lock (Mức độ)'],
  ['questionCountLock', 'Question Count Lock (Số câu)'],
  ['scoreLock', 'Score Lock (Cơ cấu điểm)'],
  ['sourceLock', 'Source Lock (Nguồn xác nhận)'],
];

export const SmartRevisionStudioPanel: React.FC<SmartRevisionStudioPanelProps> = ({
  initialGrade = 10,
  onPresentLesson,
  onAssignQuestions,
}) => {
  const [step, setStep] = useState<StudioStep>('ingest');
  const [bank, setBank] = useState<QuestionBankItemV2[]>([]);
  const [pastedText, setPastedText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [matrixDoc, setMatrixDoc] = useState<NormalizedMatrixDocument>(() =>
    parseMatrixFromText(SAMPLE_MATRIX_PASTE, 'Mau_Ma_Tran_Tham_Khao.txt', 'pasted', {
      defaultGrade: initialGrade,
    }),
  );
  const [specDoc, setSpecDoc] = useState<NormalizedMatrixDocument | null>(null);
  const [lockMode, setLockMode] = useState<MatrixLockMode>('revision_scope_lock');
  const [lockLayers, setLockLayers] = useState<MatrixLockLayers>(DEFAULT_LOCK_LAYERS);
  const [revisionGuide, setRevisionGuide] = useState<SmartRevisionGuide | null>(null);
  const [variantCount, setVariantCount] = useState(5);
  const [examSetResult, setExamSetResult] = useState<ReturnType<typeof generateExamSetFromMatrix> | null>(null);

  useEffect(() => {
    void educationStore.listQuestions().then(setBank);
  }, []);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3500);
  };

  const handleUploadMatrix = async (file: File | null, isSpec = false) => {
    if (!file) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setParsing(true);
    setProgress(5);
    setProgressLabel(`Đang chuẩn bị đọc ${file.name}...`);
    try {
      const parsed = await parseMatrixFile(file, {
        defaultGrade: matrixDoc.grade,
        defaultCurriculum: matrixDoc.curriculum,
        signal: ctrl.signal,
        onProgress: (pct, lbl) => {
          setProgress(pct);
          setProgressLabel(lbl);
        },
      });
      if (isSpec) {
        setSpecDoc(parsed);
        const conflicts = compareMatrixAndSpec(matrixDoc, parsed);
        setMatrixDoc((prev) => ({...prev, conflicts}));
        showToast(
          conflicts.length > 0
            ? `Phát hiện ${conflicts.length} điểm mâu thuẫn giữa Ma trận và Bản đặc tả.`
            : 'Bản đặc tả khớp cấu trúc cơ bản với Ma trận.',
        );
      } else {
        setMatrixDoc(parsed);
        setRevisionGuide(null);
        setExamSetResult(null);
        showToast(`Đã chuẩn hóa ${parsed.cells.length} ô ma trận từ "${file.name}".`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc tệp ma trận.');
    } finally {
      setParsing(false);
      abortRef.current = null;
    }
  };

  const handleParsePaste = () => {
    if (!pastedText.trim()) return;
    const parsed = parseMatrixFromText(pastedText, 'Bang_Ma_Tran_Dan_Vao.txt', 'pasted', {
      defaultGrade: matrixDoc.grade,
    });
    setMatrixDoc(parsed);
    setRevisionGuide(null);
    setExamSetResult(null);
    showToast(`Đã phân tích ${parsed.cells.length} ô ma trận từ văn bản dán.`);
  };

  const updateCell = (cellId: string, patch: Partial<NormalizedMatrixCell>) => {
    if (matrixDoc.confirmedByTeacher) {
      const updated = matrixDoc.cells.map((c) => (c.matrixCellId === cellId ? {...c, ...patch} : c));
      const {nextMatrix, impactedCellIds} = createNextMatrixVersion(matrixDoc, updated);
      setMatrixDoc(nextMatrix);
      showToast(
        `Đã tạo phiên bản ma trận mới v${nextMatrix.versionNumber} (ảnh hưởng ${impactedCellIds.length} ô — đề đã giao cũ không bị ghi đè).`,
      );
      return;
    }
    setMatrixDoc((prev) => ({
      ...prev,
      cells: prev.cells.map((c) => (c.matrixCellId === cellId ? {...c, ...patch} : c)),
      updatedAtMs: Date.now(),
    }));
  };

  const addCell = () => {
    const idx = matrixDoc.cells.length + 1;
    const cid = `mc-${matrixDoc.matrixVersionId}-${Date.now()}`;
    const nextCell: NormalizedMatrixCell = {
      id: cid,
      matrixCellId: cid,
      matrixVersionId: matrixDoc.matrixVersionId,
      grade: matrixDoc.grade,
      curriculum: matrixDoc.curriculum,
      unitId: `u-${idx}`,
      unitIds: [`Unit ${idx}`],
      unitLabel: `Unit ${idx}`,
      topic: 'Chủ đề mới',
      learningOutcome: '',
      skill: 'grammar',
      typeId: 'multiple_choice',
      cognitiveLevel: 'comprehension',
      questionCount: 2,
      points: 2,
      totalPoints: 2,
      estimatedMinutes: 5,
      required: true,
      linkedQuestionIds: [],
      targetVocabulary: [],
      targetGrammar: [],
      sourceReference: 'Giáo viên thêm thủ công',
      confidence: 'high',
      verificationStatus: 'verified',
    };
    setMatrixDoc((prev) => ({...prev, cells: [...prev.cells, nextCell]}));
  };

  const autoLinkQuestions = () => {
    const used = new Set<string>();
    const nextCells = matrixDoc.cells.map((cell) => {
      const exact = bank.filter((q) => !used.has(q.id) && q.typeId === cell.typeId && q.skill === cell.skill);
      const bySkill = bank.filter((q) => !used.has(q.id) && q.skill === cell.skill && q.typeId !== cell.typeId);
      const picked = [...exact, ...bySkill].slice(0, cell.questionCount).map((q) => {
        used.add(q.id);
        return q.id;
      });
      return {...cell, linkedQuestionIds: picked};
    });
    setMatrixDoc((prev) => ({...prev, cells: nextCells}));
    showToast('Đã tự động gắn câu hỏi phù hợp vào từng ô ma trận.');
  };

  const linkedQuestions = useMemo(() => {
    const ids = matrixDoc.cells.flatMap((c) => c.linkedQuestionIds);
    return ids
      .map((id) => bank.find((q) => q.id === id))
      .filter((q): q is QuestionBankItemV2 => Boolean(q));
  }, [matrixDoc, bank]);

  const lockState = useMemo(() => {
    if (!matrixDoc.confirmedByTeacher) return null;
    try {
      return buildMatrixLockState(matrixDoc, lockMode, lockLayers);
    } catch {
      return null;
    }
  }, [matrixDoc, lockMode, lockLayers]);

  const lockCheck = useMemo(() => {
    if (!lockState) return null;
    return checkQuestionsAgainstLock(lockState, linkedQuestions);
  }, [lockState, linkedQuestions]);

  const validationReport = useMemo(
    () => runIndependentMatrixValidation(matrixDoc, linkedQuestions),
    [matrixDoc, linkedQuestions],
  );

  const handleConfirmMatrix = async () => {
    const confirmed: NormalizedMatrixDocument = {
      ...matrixDoc,
      confirmedByTeacher: true,
      updatedAtMs: Date.now(),
    };
    setMatrixDoc(confirmed);
    await educationStore.saveMatrix(normalizedToExamMatrixV2(confirmed));
    showToast(`Đã xác nhận và kích hoạt Matrix Lock (v${confirmed.versionNumber}).`);
  };

  const handleBuildRevisionGuide = () => {
    const guide = generateSmartRevisionGuide(matrixDoc, bank);
    setRevisionGuide(guide);
    setStep('revision');
    showToast(`Đã tạo đề cương ôn tập ${guide.topics.length} chuyên đề bám sát ma trận.`);
  };

  const handleGenerateExamSet = () => {
    const res = generateExamSetFromMatrix(matrixDoc, bank, variantCount);
    setExamSetResult(res);
    setStep('exam_sets');
  };

  return (
    <div className="space-y-5">
      {/* Header & Stepper */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-[#2563EB]" />
              Smart Revision Studio &amp; Matrix Lock Engine V2.0
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Phân tích ma trận đa định dạng → Khóa 12 lớp phạm vi → Kiểm định độc lập → Sinh đề cương 14 phần, Slide, bộ đề tự luyện &amp; gói offline.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700">
              v{matrixDoc.versionNumber}
            </span>
            {matrixDoc.confirmedByTeacher ? (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                <Lock className="w-3.5 h-3.5" />
                Matrix Lock: BẬT
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                <Unlock className="w-3.5 h-3.5" />
                Chờ xác nhận
              </span>
            )}
          </div>
        </div>

        {/* Step Navigation */}
        <div className="flex overflow-x-auto gap-2 pb-1">
          {(
            [
              ['ingest', '1. Nhập & Chuẩn hóa'],
              ['lock', '2. Khóa 12 lớp'],
              ['validate', `3. Kiểm định (${validationReport.structuralErrors} lỗi)`],
              ['revision', '4. Đề cương ôn tập'],
              ['exam_sets', '5. Bộ đề tự luyện'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStep(id)}
              className={`px-4 py-2 rounded-xl text-[14px] font-bold whitespace-nowrap border shrink-0 transition-colors ${
                step === id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {notice && (
          <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5 text-[14px] text-blue-900 font-medium">
            {notice}
          </div>
        )}
      </div>

      {/* STEP 1: INGEST & NORMALIZE */}
      {step === 'ingest' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold cursor-pointer hover:bg-blue-700">
                <Upload className="w-4 h-4" />
                Tải Ma trận (DOCX / XLSX / CSV / PDF / Ảnh)
                <input
                  type="file"
                  accept=".docx,.xlsx,.xls,.csv,.pdf,.txt,image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadMatrix(e.target.files?.[0] || null, false)}
                />
              </label>
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-[14px] font-semibold cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4 text-blue-600" />
                Tải Bản đặc tả để đối chiếu
                <input
                  type="file"
                  accept=".docx,.xlsx,.xls,.csv,.pdf,.txt,image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadMatrix(e.target.files?.[0] || null, true)}
                />
              </label>
              {specDoc && (
                <span className="text-[13.5px] font-semibold text-emerald-700">
                  Đã nạp đặc tả: {specDoc.sourceFileName}
                </span>
              )}
            </div>

            {parsing && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 flex items-center gap-3">
                <div className="flex-1 space-y-1">
                  <div className="text-[13.5px] font-semibold text-blue-900">{progressLabel}</div>
                  <div className="h-2 rounded-full bg-blue-200 overflow-hidden">
                    <div className="h-full bg-blue-600 transition-all" style={{width: `${progress}%`}} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-700 text-[13px] font-semibold"
                >
                  Hủy
                </button>
              </div>
            )}

            <div className="space-y-2">
              <textarea
                rows={3}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Hoặc dán bảng ma trận tại đây (phân cách cột bằng dấu | hoặc Tab)..."
                className="w-full rounded-xl border border-slate-300 p-3 text-[14.5px]"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 text-[14px] font-semibold hover:bg-slate-100"
              >
                Phân tích bảng đã dán
              </button>
            </div>

            {matrixDoc.missingFields.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[14px] text-amber-900">
                <strong>Cần bổ sung / đối chiếu:</strong> {matrixDoc.missingFields.join(' · ')}
              </div>
            )}

            {matrixDoc.conflicts.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1 text-[14px] text-rose-900">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  Mâu thuẫn giữa Ma trận và Bản đặc tả ({matrixDoc.conflicts.length}):
                </div>
                {matrixDoc.conflicts.map((cf, i) => (
                  <div key={i}>• {cf.messageVi}</div>
                ))}
              </div>
            )}
          </div>

          {/* Normalized Editable Matrix Table */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full min-w-[980px] text-[14px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="p-2.5 text-left">Độ tin cậy</th>
                  <th className="p-2.5 text-left">Unit</th>
                  <th className="p-2.5 text-left">Chủ đề / Từ vựng &amp; Ngữ pháp</th>
                  <th className="p-2.5 text-left">Kỹ năng</th>
                  <th className="p-2.5 text-left">Dạng câu hỏi</th>
                  <th className="p-2.5 text-left">Mức độ</th>
                  <th className="p-2.5 text-center">Câu</th>
                  <th className="p-2.5 text-center">Điểm</th>
                  <th className="p-2.5 text-right">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixDoc.cells.map((cell) => (
                  <tr key={cell.matrixCellId}>
                    <td className="p-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${
                          cell.confidence === 'high'
                            ? 'bg-emerald-100 text-emerald-800'
                            : cell.confidence === 'medium'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {cell.confidence === 'high' ? 'Cao' : cell.confidence === 'medium' ? 'TB' : 'Thấp'}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <input
                        value={cell.unitLabel}
                        onChange={(e) => updateCell(cell.matrixCellId, {unitLabel: e.target.value, unitIds: [e.target.value]})}
                        className="w-24 rounded-lg border border-slate-200 px-2 py-1"
                      />
                    </td>
                    <td className="p-2.5 space-y-1">
                      <input
                        value={cell.topic}
                        onChange={(e) => updateCell(cell.matrixCellId, {topic: e.target.value})}
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 font-medium"
                      />
                      <div className="flex gap-1.5 text-[12.5px]">
                        <input
                          value={cell.targetVocabulary.join(', ')}
                          onChange={(e) =>
                            updateCell(cell.matrixCellId, {
                              targetVocabulary: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            })
                          }
                          placeholder="Từ vựng mục tiêu..."
                          className="w-1/2 rounded border border-slate-100 bg-slate-50 px-2 py-0.5"
                        />
                        <input
                          value={cell.targetGrammar.join(', ')}
                          onChange={(e) =>
                            updateCell(cell.matrixCellId, {
                              targetGrammar: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            })
                          }
                          placeholder="Ngữ pháp mục tiêu..."
                          className="w-1/2 rounded border border-slate-100 bg-slate-50 px-2 py-0.5"
                        />
                      </div>
                    </td>
                    <td className="p-2.5">
                      <select
                        value={cell.skill}
                        onChange={(e) => updateCell(cell.matrixCellId, {skill: e.target.value as SkillCategory})}
                        className="rounded-lg border border-slate-200 px-2 py-1"
                      >
                        {Object.entries(SKILL_SHORT_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2.5">
                      <select
                        value={cell.typeId}
                        onChange={(e) => updateCell(cell.matrixCellId, {typeId: e.target.value as QuestionType30Id})}
                        className="rounded-lg border border-slate-200 px-2 py-1 max-w-[165px]"
                      >
                        {QUESTION_TYPES_30.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.number}. {t.nameEn}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2.5">
                      <select
                        value={cell.cognitiveLevel}
                        onChange={(e) => updateCell(cell.matrixCellId, {cognitiveLevel: e.target.value as CognitiveLevel})}
                        className="rounded-lg border border-slate-200 px-2 py-1"
                      >
                        {Object.entries(COGNITIVE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="number"
                        min={1}
                        value={cell.questionCount}
                        onChange={(e) => updateCell(cell.matrixCellId, {questionCount: Math.max(1, Number(e.target.value) || 1)})}
                        className="w-14 rounded-lg border border-slate-200 px-1.5 py-1 text-center"
                      />
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        step={0.25}
                        value={cell.totalPoints}
                        onChange={(e) => {
                          const pts = Math.max(0, Number(e.target.value) || 0);
                          updateCell(cell.matrixCellId, {points: pts, totalPoints: pts});
                        }}
                        className="w-14 rounded-lg border border-slate-200 px-1.5 py-1 text-center"
                      />
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setMatrixDoc((prev) => ({
                            ...prev,
                            cells: prev.cells.filter((c) => c.matrixCellId !== cell.matrixCellId),
                          }))
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={addCell}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-[14px] font-semibold"
              >
                <Plus className="w-4 h-4" />
                Thêm ô ma trận
              </button>
              <button
                type="button"
                onClick={autoLinkQuestions}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-[14px] font-semibold"
              >
                <RefreshCw className="w-4 h-4" />
                Gắn câu hỏi ngân hàng
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleConfirmMatrix()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-[14.5px] font-bold hover:bg-emerald-700"
            >
              <ShieldCheck className="w-5 h-5" />
              Xác nhận ma trận &amp; Bật Matrix Lock
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: 12-LAYER MATRIX LOCK */}
      {step === 'lock' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setLockMode('revision_scope_lock')}
                className={`text-left rounded-2xl border-2 p-4 transition-colors ${
                  lockMode === 'revision_scope_lock'
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-[#0F172A] text-[16px]">A. Revision Scope Lock</div>
                <p className="text-[14px] text-slate-600 mt-1">
                  Dành cho đề cương, Flashcard, Games và bài luyện chuyên đề. Không vượt phạm vi kiến thức, nhưng được tạo nhiều câu luyện bổ sung.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setLockMode('strict_exam_lock')}
                className={`text-left rounded-2xl border-2 p-4 transition-colors ${
                  lockMode === 'strict_exam_lock'
                    ? 'border-emerald-600 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-[#0F172A] text-[16px]">B. Strict Exam Lock</div>
                <p className="text-[14px] text-slate-600 mt-1">
                  Dành cho đề kiểm tra và bộ đề mô phỏng. Bắt buộc khớp đúng số câu, tổng điểm, kỹ năng, dạng bài, mức độ và phạm vi Unit.
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {LOCK_LAYER_LABELS.map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[14px] font-medium cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={lockLayers[key]}
                    onChange={(e) => setLockLayers((prev) => ({...prev, [key]: e.target.checked}))}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {!matrixDoc.confirmedByTeacher && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[14px] text-amber-900">
                Vui lòng nhấn &quot;Xác nhận ma trận &amp; Bật Matrix Lock&quot; ở Bước 1 để khóa chính thức.
              </div>
            )}

            {lockCheck && (
              <div
                className={`rounded-xl border p-4 text-[14px] space-y-1.5 ${
                  lockCheck.passed ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <div className="font-bold">
                  {lockCheck.passed
                    ? 'Đạt điều kiện kiểm soát Matrix Lock hiện hành.'
                    : `Phát hiện ${lockCheck.violations.filter((v) => v.severity === 'error').length} vi phạm Matrix Lock:`}
                </div>
                {lockCheck.violations.map((v, i) => (
                  <div key={i}>• [{v.layer}] {v.messageVi}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: INDEPENDENT VALIDATION REPORT */}
      {step === 'validate' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[#0F172A]">Báo cáo Kiểm định Ma trận độc lập</h3>
              <p className="text-[14px] text-slate-600">
                Phân biệt rõ lỗi cấu trúc bằng thuật toán với nhắc nhở thẩm định chuyên môn của giáo viên.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={autoLinkQuestions}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold"
              >
                Gắn lại câu thiếu
              </button>
              <button
                type="button"
                disabled={!validationReport.canPublish}
                onClick={handleBuildRevisionGuide}
                className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold disabled:opacity-50"
              >
                Tạo đề cương ôn tập →
              </button>
            </div>
          </div>

          <table className="w-full min-w-[760px] text-[14px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="p-2.5 text-left">Hạng mục kiểm tra</th>
                <th className="p-2.5 text-left">Loại</th>
                <th className="p-2.5 text-left">Yêu cầu</th>
                <th className="p-2.5 text-left">Thực tế</th>
                <th className="p-2.5 text-center">Lệch</th>
                <th className="p-2.5 text-left">Đề xuất xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {validationReport.rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5 font-semibold flex items-center gap-1.5">
                    {r.status === 'pass' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : r.status === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    {r.checkName}
                  </td>
                  <td className="p-2.5 text-[12.5px] font-semibold text-slate-600">
                    {r.category === 'structural' ? 'Cấu trúc' : 'Thẩm định GV'}
                  </td>
                  <td className="p-2.5">{r.required}</td>
                  <td className="p-2.5">{r.actual}</td>
                  <td className="p-2.5 text-center font-mono">{r.delta}</td>
                  <td className="p-2.5 text-slate-600">{r.suggestionVi}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* STEP 4: SMART REVISION GUIDE (14 PARTS) */}
      {step === 'revision' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleBuildRevisionGuide}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold"
            >
              <BookOpen className="w-4 h-4" />
              {revisionGuide ? 'Cập nhật lại đề cương theo ma trận' : 'Tạo đề cương ôn tập bám sát ma trận'}
            </button>
            {revisionGuide && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void exportRevisionGuideToDocx(revisionGuide)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold"
                >
                  <FileDown className="w-4 h-4" />
                  Xuất Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => exportOfflineRevisionPackage(revisionGuide, matrixDoc, 'revision')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Gói ôn offline
                </button>
                {onPresentLesson && (
                  <button
                    type="button"
                    onClick={() => onPresentLesson(convertRevisionGuideToLessonProject(revisionGuide))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-[14px] font-semibold"
                  >
                    <Play className="w-4 h-4" />
                    Chuyển thành Slide
                  </button>
                )}
                {onAssignQuestions && (
                  <button
                    type="button"
                    onClick={() =>
                      onAssignQuestions(
                        revisionGuide.title,
                        revisionGuide.grade as Grade,
                        revisionGuide.topics.flatMap((t) => [...t.illustrativeExamples, ...t.reinforcementQuestions]),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-[14px] font-semibold"
                  >
                    <Send className="w-4 h-4" />
                    Giao lớp học
                  </button>
                )}
              </div>
            )}
          </div>

          {revisionGuide && (
            <div className="space-y-4">
              {revisionGuide.topics.map((t, idx) => (
                <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                  <div className="text-[13px] font-bold text-blue-700">Chuyên đề {idx + 1} · {t.unitLabel} · {t.skill}</div>
                  <h3 className="text-lg font-extrabold text-[#0F172A]">{t.topicTitle}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[14px]">
                    <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                      <strong>Mục tiêu:</strong> {t.objectiveVi}
                    </div>
                    <div className="rounded-xl bg-blue-50/50 p-3 border border-blue-100">
                      <strong>Yêu cầu cần đạt:</strong> {t.learningOutcomeVi}
                    </div>
                  </div>
                  {t.vocabulary.length > 0 && (
                    <div className="text-[14px]">
                      <strong>Từ vựng:</strong> {t.vocabulary.map((v) => `${v.word}${v.ipa ? ` ${v.ipa}` : ''} (${v.meaningVi})`).join(' · ')}
                    </div>
                  )}
                  {t.grammarStructures.length > 0 && (
                    <div className="text-[14px]">
                      <strong>Ngữ pháp:</strong> {t.grammarStructures.join(' | ')}
                    </div>
                  )}
                  <div className="text-[14px] text-amber-900 bg-amber-50/70 rounded-xl p-3 border border-amber-100">
                    <strong>Lỗi sai thường gặp:</strong> {t.commonMistakesVi.join(' · ')}
                  </div>
                  <div className="space-y-1.5 text-[14px]">
                    <strong>Bài tập minh họa ({t.illustrativeExamples.length}) &amp; Luyện củng cố ({t.reinforcementQuestions.length}):</strong>
                    {t.illustrativeExamples.map((q) => (
                      <div key={q.id} className="rounded-lg border border-slate-200 px-3 py-2 bg-slate-50">
                        <div>{q.promptEn.replace(/<[^>]+>/g, '')}</div>
                        <div className="text-[13px] text-blue-700 font-semibold mt-0.5">
                          Đáp án: {q.correctAnswer} — {q.explanation.whyCorrectVi}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 5: MULTI-EXAM SET GENERATOR */}
      {step === 'exam_sets' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-slate-700">Số lượng đề tự luyện:</span>
              {[1, 3, 5, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setVariantCount(n)}
                  className={`px-3.5 py-1.5 rounded-xl text-[14px] font-bold border ${
                    variantCount === n ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {n} đề
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleGenerateExamSet}
              className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700"
            >
              Sinh bộ {variantCount} đề khác nhau
            </button>
          </div>

          {examSetResult && (
            <div className="space-y-4">
              {examSetResult.shortageSummary.length > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-[14px] text-amber-900 space-y-1">
                  <div className="font-bold">Ngân hàng hiện tại chưa đủ câu hỏi riêng biệt cho toàn bộ {examSetResult.requestedCount} đề:</div>
                  {examSetResult.shortageSummary.map((sh) => (
                    <div key={sh.cellId}>
                      • Ô &quot;{sh.topic}&quot;: cần {sh.neededPerExam} câu/đề, kho có {sh.availableInBank} câu (thiếu {sh.missingForAllSets} câu để không trùng).
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {examSetResult.variants.map((v) => (
                  <div key={v.variantCode} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-[#0F172A]">{v.title}</h4>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${
                          v.isFullyDistinct ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {v.isFullyDistinct ? 'Riêng biệt' : 'Thiếu câu'}
                      </span>
                    </div>
                    <div className="text-[14px] text-slate-600">
                      {v.questions.length} câu · {v.totalPoints} điểm
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const blob = await buildExamDocxBlob({
                            title: v.title,
                            subtitle: `Phiên bản ma trận: ${v.matrixVersionId}`,
                            questions: v.questions.map(shuffleOptionsSafely),
                            includeAnswerKey: false,
                            includeScript: false,
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `ELS_${v.variantCode}.docx`;
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(url), 1500);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-[13px] font-semibold"
                      >
                        Xuất DOCX (đã trộn)
                      </button>
                      {onAssignQuestions && v.questions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onAssignQuestions(v.title, matrixDoc.grade, v.questions)}
                          className="px-3 py-1.5 rounded-lg bg-[#2563EB] text-white text-[13px] font-semibold"
                        >
                          Giao đề
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="text-[13px] text-slate-500">
                Lưu ý bảo mật: Gói bài kiểm tra offline trên thiết bị cá nhân không có khả năng chống gian lận tuyệt đối như môi trường máy chủ trực tuyến.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

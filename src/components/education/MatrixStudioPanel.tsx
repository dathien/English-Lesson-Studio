import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type {
  ExamMatrixV2,
  MatrixCellV2,
  QuestionBankItemV2,
  QuestionType30Id,
} from '../../types/education';
import type {CognitiveLevel, Grade, SkillCategory} from '../../types/lesson';
import {COGNITIVE_LABELS, SKILL_SHORT_LABELS, getEducationLevelFromGrade} from '../../types/lesson';
import {QUESTION_TYPES_30, getQuestionTypesForLevel} from '../../data/questionTypes30';
import {educationStore} from '../../services/educationStore';

interface MatrixStudioPanelProps {
  initialGrade?: Grade;
  initialUnitIds?: string[];
  initialUnitLabels?: string[];
  onPublishQuestions?: (title: string, grade: Grade, questions: QuestionBankItemV2[], matrix: ExamMatrixV2) => void;
}

export const MatrixStudioPanel: React.FC<MatrixStudioPanelProps> = ({
  initialGrade = 10,
  initialUnitIds = [],
  initialUnitLabels = [],
  onPublishQuestions,
}) => {
  const [matrices, setMatrices] = useState<ExamMatrixV2[]>([]);
  const [bank, setBank] = useState<QuestionBankItemV2[]>([]);
  const [active, setActive] = useState<ExamMatrixV2>(() => ({
    id: `mtx-${Date.now()}`,
    title: `Ma trận kiểm tra Tiếng Anh Lớp ${initialGrade}`,
    grade: initialGrade,
    level: getEducationLevelFromGrade(initialGrade),
    bookSeries: 'Global Success (GDPT 2018)',
    scopeMode: initialUnitIds.length === 1 ? 'single_unit' : 'multi_unit',
    selectedUnitIds: initialUnitIds,
    totalScoreTarget: 10,
    durationMinutes: 45,
    locked: false,
    version: 1,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
    cells: [
      {
        id: 'cell-1',
        unitId: initialUnitIds[0] || 'u1',
        unitLabel: initialUnitLabels[0] || 'Unit 1',
        topic: 'Nghe hiểu thông tin chi tiết',
        learningOutcome: 'Nghe và xác định thông tin cụ thể',
        skill: 'listening',
        typeId: initialGrade <= 5 ? 'listen_and_tick' : 'listen_and_complete',
        cognitiveLevel: 'recognition',
        questionCount: 2,
        points: 2,
        estimatedMinutes: 10,
        required: true,
        linkedQuestionIds: [],
      },
      {
        id: 'cell-2',
        unitId: initialUnitIds[0] || 'u1',
        unitLabel: initialUnitLabels[0] || 'Unit 1',
        topic: 'Từ vựng & Ngữ pháp',
        learningOutcome: 'Vận dụng cấu trúc câu trọng tâm',
        skill: 'grammar',
        typeId: 'multiple_choice',
        cognitiveLevel: 'comprehension',
        questionCount: 4,
        points: 4,
        estimatedMinutes: 15,
        required: true,
        linkedQuestionIds: [],
      },
      {
        id: 'cell-3',
        unitId: initialUnitIds[0] || 'u1',
        unitLabel: initialUnitLabels[0] || 'Unit 1',
        topic: 'Đọc hiểu / Viết ngắn',
        learningOutcome: 'Hoàn thành nhiệm vụ đọc/viết theo cấp học',
        skill: 'reading',
        typeId: 'reading_comprehension',
        cognitiveLevel: 'application',
        questionCount: 4,
        points: 4,
        estimatedMinutes: 20,
        required: true,
        linkedQuestionIds: [],
      },
    ],
  }));
  const [notice, setNotice] = useState<string | null>(null);

  const reload = async () => {
    const [m, q] = await Promise.all([
      educationStore.listMatrices(),
      educationStore.listQuestions(),
    ]);
    setMatrices(m);
    setBank(q);
  };

  useEffect(() => {
    void reload();
  }, []);

  const levelTypes = useMemo(() => getQuestionTypesForLevel(active.level), [active.level]);

  // Automated Matrix Audit (blocks publish if errors exist)
  const audit = useMemo(() => {
    const totalCount = active.cells.reduce((s, c) => s + Number(c.questionCount || 0), 0);
    const totalPoints = Math.round(active.cells.reduce((s, c) => s + Number(c.points || 0), 0) * 100) / 100;
    const totalMin = active.cells.reduce((s, c) => s + Number(c.estimatedMinutes || 0), 0);
    const linkedIds = active.cells.flatMap((c) => c.linkedQuestionIds);
    const uniqueLinked = new Set(linkedIds);
    const errors: string[] = [];
    const warnings: string[] = [];

    if (Math.abs(totalPoints - active.totalScoreTarget) > 0.01) {
      errors.push(`Tổng điểm ma trận (${totalPoints}) chưa khớp mục tiêu (${active.totalScoreTarget}).`);
    }
    if (linkedIds.length !== uniqueLinked.size) {
      errors.push('Có câu hỏi bị gắn trùng lặp ở nhiều ô ma trận.');
    }
    for (const c of active.cells) {
      if (c.linkedQuestionIds.length < c.questionCount) {
        errors.push(`Ô "${c.topic}" cần ${c.questionCount} câu nhưng mới gắn ${c.linkedQuestionIds.length} câu.`);
      }
      for (const qId of c.linkedQuestionIds) {
        const q = bank.find((x) => x.id === qId);
        if (!q) {
          errors.push(`Mã câu hỏi "${qId}" không tồn tại trong ngân hàng.`);
        } else if (!q.correctAnswer?.trim() && q.typeId !== 'speaking_task' && q.typeId !== 'guided_free_writing') {
          errors.push(`Câu "${qId}" thiếu đáp án.`);
        }
      }
    }
    if (totalMin > active.durationMinutes + 5) {
      warnings.push(`Thời gian ước tính (${totalMin} phút) vượt thời lượng đề (${active.durationMinutes} phút).`);
    }
    const sampleUsed = linkedIds.some((id) => bank.find((q) => q.id === id)?.isSampleTemplate);
    if (sampleUsed) {
      warnings.push('Đề có sử dụng học liệu mẫu chưa được giáo viên thẩm định.');
    }

    return {totalCount, totalPoints, totalMin, errors, warnings};
  }, [active, bank]);

  const updateCell = (cellId: string, patch: Partial<MatrixCellV2>) => {
    if (active.locked) return;
    setActive((prev) => ({
      ...prev,
      cells: prev.cells.map((c) => (c.id === cellId ? {...c, ...patch} : c)),
    }));
  };

  const addCell = () => {
    if (active.locked) return;
    setActive((prev) => ({
      ...prev,
      cells: [
        ...prev.cells,
        {
          id: `cell-${Date.now()}`,
          unitId: 'u-custom',
          unitLabel: 'Unit mới',
          topic: 'Chủ đề mới',
          learningOutcome: 'Nhập yêu cầu cần đạt',
          skill: 'vocabulary',
          typeId: levelTypes[0]?.id || 'multiple_choice',
          cognitiveLevel: 'recognition',
          questionCount: 1,
          points: 1,
          estimatedMinutes: 5,
          required: false,
          linkedQuestionIds: [],
        },
      ],
    }));
  };

  const removeCell = (cellId: string) => {
    if (active.locked) return;
    setActive((prev) => ({
      ...prev,
      cells: prev.cells.filter((c) => c.id !== cellId),
    }));
  };

  const autoLinkCell = (cell: MatrixCellV2) => {
    const usedElsewhere = new Set(
      active.cells.filter((c) => c.id !== cell.id).flatMap((c) => c.linkedQuestionIds),
    );
    const candidates = bank.filter(
      (q) =>
        !usedElsewhere.has(q.id) &&
        (q.typeId === cell.typeId || q.skill === cell.skill),
    );
    const picked = candidates.slice(0, cell.questionCount).map((q) => q.id);
    setActive((prev) => ({
      ...prev,
      cells: prev.cells.map((c) => (c.id === cell.id ? {...c, linkedQuestionIds: picked} : c)),
    }));
  };

  const autoLinkAllCells = () => {
    const used = new Set<string>();
    const nextCells = active.cells.map((cell) => {
      const candidates = bank.filter(
        (q) =>
          !used.has(q.id) &&
          (q.typeId === cell.typeId || q.skill === cell.skill),
      );
      const exactFirst = [
        ...candidates.filter((q) => q.typeId === cell.typeId),
        ...candidates.filter((q) => q.typeId !== cell.typeId),
      ];
      const picked = exactFirst.slice(0, cell.questionCount).map((q) => {
        used.add(q.id);
        return q.id;
      });
      return {...cell, linkedQuestionIds: picked};
    });
    setActive((prev) => ({...prev, cells: nextCells}));
    setNotice('Đã tự động gắn câu hỏi phù hợp vào từng ô ma trận.');
    setTimeout(() => setNotice(null), 2500);
  };

  const handleImportMatrixFile = async (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer(), {type: 'array'});
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], {defval: ''});
        const imported: MatrixCellV2[] = rows.slice(0, 30).map((r, i) => ({
          id: `imp-${Date.now()}-${i}`,
          unitId: `u-${i + 1}`,
          unitLabel: String(r.Unit || r.unit || `Unit ${i + 1}`),
          topic: String(r['Chủ đề'] || r.topic || 'Nội dung nhập'),
          learningOutcome: String(r['YCCĐ'] || r['Yêu cầu cần đạt'] || ''),
          skill: (String(r['Kỹ năng'] || 'reading').toLowerCase().includes('listen')
            ? 'listening'
            : String(r['Kỹ năng'] || '').toLowerCase().includes('writ')
              ? 'writing'
              : String(r['Kỹ năng'] || '').toLowerCase().includes('speak')
                ? 'speaking'
                : 'reading') as SkillCategory,
          typeId: 'multiple_choice',
          cognitiveLevel: 'comprehension',
          questionCount: Math.max(1, Number(r['Số câu'] || r.count || 1)),
          points: Math.max(0.25, Number(r['Điểm'] || r.points || 1)),
          estimatedMinutes: Math.max(2, Number(r['Thời gian'] || 5)),
          required: true,
          linkedQuestionIds: [],
        }));
        if (imported.length > 0) {
          setActive((prev) => ({
            ...prev,
            title: file.name.replace(/\.[^.]+$/, ''),
            sourceDocName: file.name,
            locked: false,
            cells: imported,
          }));
          setNotice(`Đã nhập ${imported.length} dòng ma trận từ tệp ${file.name}.`);
        }
      } else {
        setActive((prev) => ({...prev, sourceDocName: file.name}));
        setNotice(`Đã ghi nhận tệp ma trận nguồn "${file.name}". Giáo viên có thể rà soát và chỉnh sửa từng ô trực tiếp bên dưới.`);
      }
    } catch {
      setNotice('Không đọc được cấu trúc tệp này. Vui lòng dùng tệp XLSX mẫu hoặc nhập trực tiếp.');
    }
  };

  const handleSaveMatrix = async () => {
    await educationStore.saveMatrix(active);
    await reload();
    setNotice('Đã lưu ma trận vào bộ nhớ cục bộ.');
    setTimeout(() => setNotice(null), 2500);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A]">
              Matrix Studio — Tạo ma trận &amp; Đối chiếu đề
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Hỗ trợ cả tạo mới từ phạm vi và nhập ma trận sẵn có (XLSX/DOCX/PDF/ảnh). Không áp đặt tỷ lệ nhận thức cố định; chặn công bố nếu còn sai lệch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-[14px] font-semibold cursor-pointer hover:bg-slate-50">
              <Upload className="w-4 h-4 text-blue-600" />
              Nhập ma trận
              <input
                type="file"
                accept=".xlsx,.xls,.docx,.pdf,image/*,.txt"
                className="hidden"
                onChange={(e) => void handleImportMatrixFile(e.target.files?.[0] || null)}
              />
            </label>
            <button
              type="button"
              onClick={() =>
                setActive((prev) => ({
                  ...prev,
                  locked: !prev.locked,
                  version: !prev.locked ? prev.version + 1 : prev.version,
                }))
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[14px] font-semibold border ${
                active.locked
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-white text-slate-800 border-slate-300'
              }`}
            >
              {active.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              {active.locked ? `Đã khóa v${active.version}` : 'Khóa duyệt ma trận'}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveMatrix()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-[14px] font-semibold"
            >
              <Save className="w-4 h-4" />
              Lưu ma trận
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-2 text-[14px] text-blue-900">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            value={active.title}
            disabled={active.locked}
            onChange={(e) => setActive({...active, title: e.target.value})}
            className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-[15px] disabled:bg-slate-50"
            placeholder="Tên ma trận đề..."
          />
          <select
            value={active.grade}
            disabled={active.locked}
            onChange={(e) => {
              const g = Number(e.target.value) as Grade;
              setActive({...active, grade: g, level: getEducationLevelFromGrade(g)});
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-[15px] disabled:bg-slate-50"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => (
              <option key={g} value={g}>
                Lớp {g}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={100}
              disabled={active.locked}
              value={active.totalScoreTarget}
              onChange={(e) => setActive({...active, totalScoreTarget: Number(e.target.value) || 10})}
              className="w-20 rounded-xl border border-slate-300 px-2.5 py-2 text-[15px]"
            />
            <span className="text-[14px] text-slate-600 whitespace-nowrap">điểm ·</span>
            <input
              type="number"
              min={5}
              max={180}
              disabled={active.locked}
              value={active.durationMinutes}
              onChange={(e) => setActive({...active, durationMinutes: Number(e.target.value) || 45})}
              className="w-20 rounded-xl border border-slate-300 px-2.5 py-2 text-[15px]"
            />
            <span className="text-[14px] text-slate-600 whitespace-nowrap">phút</span>
          </div>
        </div>
      </div>

      {/* Editable Matrix Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
        <table className="w-full min-w-[960px] text-[14px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
            <tr>
              <th className="p-3 text-left">Unit</th>
              <th className="p-3 text-left">Chủ đề / YCCĐ</th>
              <th className="p-3 text-left">Kỹ năng</th>
              <th className="p-3 text-left">Dạng câu hỏi</th>
              <th className="p-3 text-left">Mức độ</th>
              <th className="p-3 text-center">Số câu</th>
              <th className="p-3 text-center">Điểm</th>
              <th className="p-3 text-center">Tỷ lệ</th>
              <th className="p-3 text-center">Đã gắn</th>
              <th className="p-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {active.cells.map((cell) => {
              const pct =
                active.totalScoreTarget > 0
                  ? Math.round((cell.points / active.totalScoreTarget) * 1000) / 10
                  : 0;
              return (
                <tr key={cell.id}>
                  <td className="p-2.5">
                    <input
                      disabled={active.locked}
                      value={cell.unitLabel}
                      onChange={(e) => updateCell(cell.id, {unitLabel: e.target.value})}
                      className="w-24 rounded-lg border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="p-2.5 space-y-1">
                    <input
                      disabled={active.locked}
                      value={cell.topic}
                      onChange={(e) => updateCell(cell.id, {topic: e.target.value})}
                      className="w-full rounded-lg border border-slate-200 px-2 py-1 font-medium"
                    />
                    <input
                      disabled={active.locked}
                      value={cell.learningOutcome}
                      onChange={(e) => updateCell(cell.id, {learningOutcome: e.target.value})}
                      placeholder="Yêu cầu cần đạt..."
                      className="w-full rounded-lg border border-slate-100 bg-slate-50 px-2 py-1 text-[13px]"
                    />
                  </td>
                  <td className="p-2.5">
                    <select
                      disabled={active.locked}
                      value={cell.skill}
                      onChange={(e) => updateCell(cell.id, {skill: e.target.value as SkillCategory})}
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
                      disabled={active.locked}
                      value={cell.typeId}
                      onChange={(e) => updateCell(cell.id, {typeId: e.target.value as QuestionType30Id})}
                      className="rounded-lg border border-slate-200 px-2 py-1 max-w-[180px]"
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
                      disabled={active.locked}
                      value={cell.cognitiveLevel}
                      onChange={(e) => updateCell(cell.id, {cognitiveLevel: e.target.value as CognitiveLevel})}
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
                      disabled={active.locked}
                      value={cell.questionCount}
                      onChange={(e) => updateCell(cell.id, {questionCount: Math.max(1, Number(e.target.value) || 1)})}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center"
                    />
                  </td>
                  <td className="p-2.5 text-center">
                    <input
                      type="number"
                      min={0}
                      step={0.25}
                      disabled={active.locked}
                      value={cell.points}
                      onChange={(e) => updateCell(cell.id, {points: Math.max(0, Number(e.target.value) || 0)})}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center"
                    />
                  </td>
                  <td className="p-2.5 text-center font-semibold text-slate-600">{pct}%</td>
                  <td className="p-2.5 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${
                        cell.linkedQuestionIds.length === cell.questionCount
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {cell.linkedQuestionIds.length}/{cell.questionCount}
                    </span>
                  </td>
                  <td className="p-2.5 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => autoLinkCell(cell)}
                      title="Gắn lại câu hỏi cho ô này"
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-700"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    {!active.locked && (
                      <button
                        type="button"
                        onClick={() => removeCell(cell.id)}
                        title="Xóa dòng"
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Controls & Automated Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {!active.locked && (
              <button
                type="button"
                onClick={addCell}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold hover:bg-slate-50"
              >
                <Plus className="w-4 h-4" />
                Thêm ô ma trận
              </button>
            )}
            <button
              type="button"
              onClick={autoLinkAllCells}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-[14px] font-semibold hover:bg-blue-100"
            >
              <RefreshCw className="w-4 h-4" />
              Gắn câu hỏi từ ngân hàng
            </button>
            <button
              type="button"
              disabled={audit.errors.length > 0 || !onPublishQuestions}
              onClick={() => {
                const picked = active.cells.flatMap((c) =>
                  c.linkedQuestionIds
                    .map((id) => bank.find((q) => q.id === id))
                    .filter((q): q is QuestionBankItemV2 => Boolean(q)),
                );
                onPublishQuestions?.(active.title, active.grade, picked, active);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              Công bố / Giao đề
            </button>
          </div>
          {matrices.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[13px] font-semibold text-slate-600 mb-1.5">Ma trận đã lưu:</div>
              <div className="flex flex-wrap gap-2">
                {matrices.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActive(structuredClone(m))}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[13px] hover:border-blue-400"
                  >
                    {m.title} (v{m.version})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 text-[14px]">
          <div className="font-bold text-[#0F172A]">
            Đối chiếu tự động: {audit.totalCount} câu · {audit.totalPoints}/{active.totalScoreTarget} điểm · ~{audit.totalMin} phút
          </div>
          {audit.errors.length === 0 ? (
            <div className="flex items-center gap-2 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Không có lỗi đối chiếu cấu trúc. Vẫn cần giáo viên thẩm định chuyên môn trước khi sử dụng chính thức.
            </div>
          ) : (
            <ul className="space-y-1 text-rose-700">
              {audit.errors.map((err, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{err}</span>
                </li>
              ))}
            </ul>
          )}
          {audit.warnings.map((w, i) => (
            <div key={i} className="text-amber-800 text-[13px]">
              Lưu ý: {w}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

import React, {useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  FileText,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {CurriculumUnitRecord, SourceDocumentRecord} from '../../types/education';
import {
  ALL_GRADES,
  EDUCATION_LEVEL_LABELS,
  GRADES_BY_LEVEL,
  getEducationLevelFromGrade,
  type EducationLevel,
  type Grade,
} from '../../types/lesson';
import {
  GLOBAL_SUCCESS_SERIES,
  getVerificationBadge,
} from '../../data/curriculum1to12';
import {educationStore} from '../../services/educationStore';

interface GlobalSuccess1to12ViewProps {
  initialGrade?: Grade;
  onSelectScopeForExam?: (grade: Grade, unitIds: string[], unitLabels: string[]) => void;
  onAssignUnit?: (grade: Grade, unit: CurriculumUnitRecord) => void;
}

export const GlobalSuccess1to12View: React.FC<GlobalSuccess1to12ViewProps> = ({
  initialGrade = 10,
  onSelectScopeForExam,
  onAssignUnit,
}) => {
  const [units, setUnits] = useState<CurriculumUnitRecord[]>([]);
  const [docs, setDocs] = useState<SourceDocumentRecord[]>([]);
  const [level, setLevel] = useState<EducationLevel>(getEducationLevelFromGrade(initialGrade));
  const [grade, setGrade] = useState<Grade>(initialGrade);
  const [scopeMode, setScopeMode] = useState<'single' | 'multi' | 'midterm' | 'final' | 'custom'>('multi');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'units' | 'sources'>('units');

  const [editingUnit, setEditingUnit] = useState<CurriculumUnitRecord | null>(null);
  const [docFormOpen, setDocFormOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docEdition, setDocEdition] = useState('Global Success — GDPT 2018');
  const [docPages, setDocPages] = useState('');
  const [docPreview, setDocPreview] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [docFileType, setDocFileType] = useState<SourceDocumentRecord['fileType']>('text');
  const [notice, setNotice] = useState<string | null>(null);

  const reload = async () => {
    const [u, d] = await Promise.all([
      educationStore.listCurriculumUnits(),
      educationStore.listSourceDocuments(),
    ]);
    setUnits(u);
    setDocs(d);
  };

  useEffect(() => {
    void reload();
  }, []);

  const gradeUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (u.grade !== grade) return false;
      if (
        q &&
        !`${u.unitNumber} ${u.titleEn} ${u.titleVi} ${u.theme || ''} ${u.lessons.join(' ')}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [units, grade, search]);

  const handleLevelChange = (nextLevel: EducationLevel) => {
    setLevel(nextLevel);
    setGrade(GRADES_BY_LEVEL[nextLevel][0]);
    setSelectedIds([]);
  };

  const applyScopePreset = (mode: typeof scopeMode) => {
    setScopeMode(mode);
    const list = units.filter((u) => u.grade === grade);
    if (mode === 'single') {
      setSelectedIds(list.slice(0, 1).map((u) => u.id));
    } else if (mode === 'midterm') {
      setSelectedIds(list.filter((u) => u.semester === 'hk1').slice(0, 3).map((u) => u.id));
    } else if (mode === 'final') {
      setSelectedIds(list.filter((u) => u.semester === 'hk1').map((u) => u.id));
    } else if (mode === 'multi') {
      setSelectedIds(list.slice(0, Math.min(5, list.length)).map((u) => u.id));
    }
  };

  const toggleUnitSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    await educationStore.saveCurriculumUnit(editingUnit);
    setEditingUnit(null);
    await reload();
    setNotice('Đã lưu thông tin Unit vào kho dữ liệu cục bộ.');
    setTimeout(() => setNotice(null), 2500);
  };

  const handleDocFileChange = async (file: File | null) => {
    if (!file) return;
    setDocFileName(file.name);
    if (!docTitle.trim()) setDocTitle(file.name.replace(/\.[^.]+$/, ''));
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.docx')) {
      setDocFileType('docx');
      try {
        const mammoth = await import('mammoth');
        const res = await mammoth.extractRawText({arrayBuffer: await file.arrayBuffer()});
        setDocPreview(res.value.slice(0, 2000));
      } catch {
        setDocPreview(`Đã đính kèm tệp Word: ${file.name}`);
      }
    } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      setDocFileType('xlsx');
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer(), {type: 'array'});
        const first = wb.Sheets[wb.SheetNames[0]];
        setDocPreview(XLSX.utils.sheet_to_csv(first).slice(0, 2000));
      } catch {
        setDocPreview(`Đã đính kèm tệp Excel: ${file.name}`);
      }
    } else if (lower.endsWith('.pdf')) {
      setDocFileType('pdf');
      setDocPreview(`Tài liệu PDF nguồn: ${file.name} (${Math.round(file.size / 1024)} KB) — chờ đối chiếu.`);
    } else if (file.type.startsWith('image/')) {
      setDocFileType('image');
      setDocPreview(`Ảnh chụp trang SGK/tài liệu: ${file.name}`);
    } else {
      setDocFileType('text');
      const txt = await file.text();
      setDocPreview(txt.slice(0, 2000));
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;
    const now = Date.now();
    await educationStore.saveSourceDocument({
      id: `src-${now}`,
      title: docTitle.trim(),
      bookSeries: GLOBAL_SUCCESS_SERIES,
      grade,
      level: getEducationLevelFromGrade(grade),
      edition: docEdition.trim() || 'Chưa ghi phiên bản',
      pageRange: docPages.trim() || 'Chưa ghi trang',
      fileName: docFileName || undefined,
      fileType: docFileType,
      extractedPreview: docPreview.trim() || 'Tài liệu do giáo viên nhập thủ công.',
      linkedUnitIds: selectedIds,
      verificationStatus: 'pending_review',
      createdAtMs: now,
      updatedAtMs: now,
    });
    setDocFormOpen(false);
    setDocTitle('');
    setDocPages('');
    setDocPreview('');
    setDocFileName('');
    await reload();
    setNotice('Đã lưu tài liệu nguồn SGK và gắn với khối lớp hiện tại.');
    setTimeout(() => setNotice(null), 2500);
  };

  const verifiedCount = gradeUnits.filter(
    (u) => u.verificationStatus === 'verified_toc' || u.verificationStatus === 'teacher_verified',
  ).length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-[#2563EB]" />
              Global Success 1–12 &amp; Nguồn học liệu SGK
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Lớp 10–12 đã đối chiếu mục lục chính thức. Lớp 1–9 mở khung sẵn để giáo viên nhập/đối chiếu bản in SGK — tuyệt đối không tự bịa tên Unit hay từ vựng chưa xác minh.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('units')}
              className={`px-3.5 py-2 rounded-xl text-[15px] font-semibold border transition-colors ${
                activeTab === 'units'
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Danh mục Unit ({gradeUnits.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sources')}
              className={`px-3.5 py-2 rounded-xl text-[15px] font-semibold border transition-colors ${
                activeTab === 'sources'
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Tài liệu nguồn ({docs.length})
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[15px] text-emerald-900 font-medium">
            {notice}
          </div>
        )}

        {/* Education level tabs */}
        <div className="flex flex-wrap gap-2">
          {(['primary', 'secondary', 'high_school'] as EducationLevel[]).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => handleLevelChange(lv)}
              className={`px-4 py-2 rounded-xl text-[15px] font-bold border transition-colors ${
                level === lv
                  ? 'bg-blue-50 text-[#1D4ED8] border-blue-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {EDUCATION_LEVEL_LABELS[lv]}
            </button>
          ))}
        </div>

        {/* Grade picker */}
        <div className="flex flex-wrap items-center gap-2">
          {GRADES_BY_LEVEL[level].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGrade(g);
                setSelectedIds([]);
              }}
              className={`min-w-[84px] px-3.5 py-2 rounded-xl text-[15px] font-semibold border transition-colors ${
                grade === g
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
              }`}
            >
              Lớp {g}
            </button>
          ))}
          <span className="ml-auto text-[14px] font-medium text-slate-600">
            Đã đối chiếu: <strong className="text-emerald-700">{verifiedCount}/{gradeUnits.length}</strong> Unit
          </span>
        </div>
      </div>

      {activeTab === 'units' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['single', '1 Unit'],
                  ['multi', 'Nhiều Unit'],
                  ['midterm', 'Giữa kỳ'],
                  ['final', 'Cuối kỳ'],
                  ['custom', 'Tùy chỉnh'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => applyScopePreset(m)}
                  className={`px-3 py-1.5 rounded-lg text-[14px] font-semibold border ${
                    scopeMode === m
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm Unit hoặc chủ đề..."
                  className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-[15px] w-56 focus:outline-none focus:border-blue-500"
                />
              </div>
              {selectedIds.length > 0 && onSelectScopeForExam && (
                <button
                  type="button"
                  onClick={() => {
                    const chosen = units.filter((u) => selectedIds.includes(u.id));
                    onSelectScopeForExam(
                      grade,
                      chosen.map((u) => u.id),
                      chosen.map((u) => `Unit ${u.unitNumber}: ${u.titleEn}`),
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[15px] font-semibold hover:bg-blue-700"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Tạo ma trận ({selectedIds.length} Unit)
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setEditingUnit({
                    id: `gs${grade}-custom-${Date.now()}`,
                    grade,
                    level: getEducationLevelFromGrade(grade),
                    bookSeries: GLOBAL_SUCCESS_SERIES,
                    edition: 'Giáo viên nhập',
                    unitNumber: gradeUnits.length + 1,
                    semester: 'hk2',
                    titleEn: '',
                    titleVi: '',
                    lessons: [],
                    vocabularyFocus: [],
                    grammarFocus: [],
                    pronunciationFocus: [],
                    skillsFocus: ['listening', 'speaking', 'reading', 'writing'],
                    learningOutcomes: [],
                    verificationStatus: 'teacher_verified',
                    updatedAtMs: Date.now(),
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-[15px] font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Plus className="w-4 h-4" />
                Thêm Unit
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {gradeUnits.map((u) => {
              const badge = getVerificationBadge(u.verificationStatus);
              const checked = selectedIds.includes(u.id);
              return (
                <div
                  key={u.id}
                  className={`rounded-2xl border p-4 bg-white transition-all flex flex-col justify-between gap-3 ${
                    checked ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleUnitSelection(u.id)}
                          className="w-4 h-4 accent-blue-600 rounded"
                        />
                        <span className="text-[14px] font-bold text-[#1D4ED8]">
                          Unit {u.unitNumber} · {u.semester.toUpperCase()}
                        </span>
                      </label>
                      <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold border whitespace-nowrap ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="text-[17px] font-bold text-[#0F172A] leading-snug">{u.titleEn}</h3>
                    <p className="text-[15px] text-slate-600">{u.titleVi}</p>
                    {u.vocabularyFocus.length > 0 && (
                      <div className="text-[14px] text-slate-700 bg-slate-50 rounded-xl p-2.5">
                        <strong>Từ vựng:</strong> {u.vocabularyFocus.join('; ')}
                      </div>
                    )}
                    {u.grammarFocus.length > 0 && (
                      <div className="text-[14px] text-slate-700 bg-blue-50/60 rounded-xl p-2.5">
                        <strong>Ngữ pháp:</strong> {u.grammarFocus.join('; ')}
                      </div>
                    )}
                    {u.learningOutcomes.length > 0 && (
                      <p className="text-[14px] text-slate-600 line-clamp-2">
                        <strong>YCCĐ:</strong> {u.learningOutcomes[0]}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setEditingUnit(structuredClone(u))}
                      className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-slate-700 hover:text-blue-700"
                    >
                      <Edit3 className="w-4 h-4" />
                      Cập nhật / Xác minh
                    </button>
                    {onAssignUnit && (
                      <button
                        type="button"
                        onClick={() => onAssignUnit(grade, u)}
                        className="inline-flex items-center gap-1 text-[14px] font-semibold text-blue-700 hover:underline"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Giao ôn
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'sources' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] text-slate-600">
              Lưu tài liệu SGK gốc, tài liệu bổ sung và ma trận từ Word, PDF, Excel, ảnh hoặc văn bản.
            </p>
            <button
              type="button"
              onClick={() => setDocFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[15px] font-semibold hover:bg-blue-700"
            >
              <Upload className="w-4 h-4" />
              Nhập tài liệu nguồn
            </button>
          </div>

          {docFormOpen && (
            <form onSubmit={handleSaveDoc} className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Tên tài liệu nguồn</label>
                  <input
                    required
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="VD: SGK Tiếng Anh 6 Tập 1"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Phiên bản / Bộ sách</label>
                  <input
                    value={docEdition}
                    onChange={(e) => setDocEdition(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Trang tài liệu</label>
                  <input
                    value={docPages}
                    onChange={(e) => setDocPages(e.target.value)}
                    placeholder="VD: Tr. 6–15"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-[15px] font-semibold cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-blue-600" />
                  Chọn tệp (DOCX / PDF / XLSX / Ảnh / TXT)
                  <input
                    type="file"
                    accept=".docx,.pdf,.xlsx,.xls,.txt,image/*"
                    className="hidden"
                    onChange={(e) => void handleDocFileChange(e.target.files?.[0] || null)}
                  />
                </label>
                {docFileName && <span className="text-[14px] text-slate-700 font-medium">{docFileName}</span>}
              </div>
              <textarea
                rows={4}
                value={docPreview}
                onChange={(e) => setDocPreview(e.target.value)}
                placeholder="Dán nội dung mục lục, từ vựng, yêu cầu cần đạt hoặc ghi chú đối chiếu..."
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[15px]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDocFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-[15px] font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[15px] font-semibold hover:bg-blue-700"
                >
                  Lưu nguồn tài liệu
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {docs.map((doc) => (
              <div key={doc.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#0F172A] text-[16px]">
                    <FileText className="w-5 h-5 text-blue-600 shrink-0" />
                    <span>{doc.title}</span>
                  </div>
                  {doc.id !== 'src-gs-10-12-toc' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await educationStore.deleteSourceDocument(doc.id);
                        await reload();
                      }}
                      className="text-slate-400 hover:text-rose-600"
                      aria-label="Xóa tài liệu nguồn"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="text-[14px] text-slate-600">
                  Lớp {doc.grade} · {doc.edition} · Trang: {doc.pageRange} · Loại: {doc.fileType.toUpperCase()}
                </div>
                <p className="text-[14px] text-slate-700 bg-slate-50 rounded-xl p-3 line-clamp-3">
                  {doc.extractedPreview}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit/Verify Unit Modal */}
      {editingUnit && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUnit}
            className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0F172A]">
                Cập nhật &amp; Xác minh Unit {editingUnit.unitNumber} — Lớp {editingUnit.grade}
              </h3>
              <button type="button" onClick={() => setEditingUnit(null)} className="text-slate-500 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[14px] font-semibold text-slate-700 mb-1">Khối lớp</label>
                <select
                  value={editingUnit.grade}
                  onChange={(e) =>
                    setEditingUnit({...editingUnit, grade: Number(e.target.value) as Grade})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                >
                  {ALL_GRADES.map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[14px] font-semibold text-slate-700 mb-1">Trạng thái đối chiếu</label>
                <select
                  value={editingUnit.verificationStatus}
                  onChange={(e) =>
                    setEditingUnit({
                      ...editingUnit,
                      verificationStatus: e.target.value as CurriculumUnitRecord['verificationStatus'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                >
                  <option value="teacher_verified">Giáo viên đã xác minh</option>
                  <option value="pending_verification">Chưa xác minh SGK</option>
                  <option value="draft">Bản nháp</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[14px] font-semibold text-slate-700 mb-1">Tên Unit (Tiếng Anh)</label>
              <input
                required
                value={editingUnit.titleEn}
                onChange={(e) => setEditingUnit({...editingUnit, titleEn: e.target.value})}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-semibold text-slate-700 mb-1">Tên tiếng Việt</label>
              <input
                value={editingUnit.titleVi}
                onChange={(e) => setEditingUnit({...editingUnit, titleVi: e.target.value})}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-semibold text-slate-700 mb-1">Từ vựng trọng tâm (mỗi mục 1 dòng)</label>
              <textarea
                rows={3}
                value={editingUnit.vocabularyFocus.join('\n')}
                onChange={(e) =>
                  setEditingUnit({
                    ...editingUnit,
                    vocabularyFocus: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-semibold text-slate-700 mb-1">Ngữ pháp trọng tâm (mỗi mục 1 dòng)</label>
              <textarea
                rows={2}
                value={editingUnit.grammarFocus.join('\n')}
                onChange={(e) =>
                  setEditingUnit({
                    ...editingUnit,
                    grammarFocus: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-semibold text-slate-700 mb-1">Yêu cầu cần đạt (mỗi mục 1 dòng)</label>
              <textarea
                rows={2}
                value={editingUnit.learningOutcomes.join('\n')}
                onChange={(e) =>
                  setEditingUnit({
                    ...editingUnit,
                    learningOutcomes: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-[15px] font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[15px] font-semibold hover:bg-blue-700"
              >
                Lưu cập nhật
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

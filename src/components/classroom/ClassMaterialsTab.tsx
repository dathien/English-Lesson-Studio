import React, {useMemo, useRef, useState} from 'react';
import {
  BookOpen,
  Box,
  Download,
  FileUp,
  Package,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClassMaterialLink,
  Classroom,
  ClassroomProgram,
  LessonAssignmentSource,
} from '../../types/classroom';
import {PROGRAM_LABELS} from '../../types/classroom';
import type {LessonProject, SkillCategory} from '../../types/lesson';
import {SKILL_SHORT_LABELS} from '../../types/lesson';
import {UNIT_LAB_BUNDLES} from '../../data/interactiveLab/SIMULATION_MANIFEST';
import {
  deleteClassMaterial,
  loadSubmissionBinaryBlob,
  saveClassMaterial,
  saveSubmissionBinaryFile,
} from '../../services/classroomStore';
import {exportLessonAsScormZip} from '../../services/scormExporter';
import {loadServicePreferences} from '../../providers/ServiceConnectionsProvider';

interface ClassMaterialsTabProps {
  classroom: Classroom;
  allLessons: LessonProject[];
  materials: ClassMaterialLink[];
  onRefresh: () => Promise<void>;
  onPresentLesson: (lesson: LessonProject) => void;
  onAssignSource: (source: LessonAssignmentSource) => void;
}

const KIND_LABELS: Record<ClassMaterialLink['kind'], string> = {
  lesson: 'Bài giảng',
  lab_2d_3d: 'Mô phỏng 2D/3D',
  game: 'Trò chơi học tập',
  document: 'Tài liệu đính kèm',
};

export const ClassMaterialsTab: React.FC<ClassMaterialsTabProps> = ({
  classroom,
  allLessons,
  materials,
  onRefresh,
  onPresentLesson,
  onAssignSource,
}) => {
  const classProgram: ClassroomProgram = classroom.program || 'global_success';

  const [search, setSearch] = useState('');
  const [skillFilter, setSkillFilter] = useState<SkillCategory | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<ClassMaterialLink['kind'] | 'all'>('all');
  const [showAdd, setShowAdd] = useState(false);

  // Add Material Form
  const [kind, setKind] = useState<ClassMaterialLink['kind']>('lesson');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [selectedLabUnitId, setSelectedLabUnitId] = useState('');
  const [unitName, setUnitName] = useState('Unit 1');
  const [title, setTitle] = useState('');
  const [skill, setSkill] = useState<SkillCategory>('reading');
  const [sessionDate, setSessionDate] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Filter lessons matching this class grade so programs are cleanly aligned
  const gradeLessons = useMemo(() => {
    const exact = allLessons.filter((l) => l.grade === classroom.grade);
    return exact.length > 0 ? exact : allLessons;
  }, [allLessons, classroom.grade]);

  const gradeLabBundles = useMemo(
    () => UNIT_LAB_BUNDLES.filter((u) => u.grade === classroom.grade),
    [classroom.grade],
  );

  // Keep materials strictly scoped to the class's configured program (never mix programs)
  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (m.program && m.program !== classProgram) return false;
      if (skillFilter !== 'all' && m.skill !== skillFilter) return false;
      if (kindFilter !== 'all' && m.kind !== kindFilter) return false;
      if (
        q &&
        !`${m.title} ${m.unitName} ${m.note || ''}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [materials, classProgram, skillFilter, kindFilter, search]);

  const hasFilters = Boolean(search.trim() || skillFilter !== 'all' || kindFilter !== 'all');

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let finalTitle = title.trim();
      let finalSourceId: string | undefined;
      let finalSkill = skill;
      let finalUnit = unitName.trim() || 'Chung';

      if (kind === 'lesson') {
        const lesson = allLessons.find((l) => l.id === selectedLessonId);
        if (!lesson) return;
        finalTitle = finalTitle || lesson.title;
        finalSourceId = lesson.id;
        finalSkill = lesson.skill;
      } else if (kind === 'lab_2d_3d' || kind === 'game') {
        const bundle = UNIT_LAB_BUNDLES.find((b) => b.unitId === selectedLabUnitId);
        if (bundle) {
          finalTitle = finalTitle || `Unit ${bundle.unitNumber}: ${bundle.titleEn} (${bundle.titleVi})`;
          finalSourceId = bundle.unitId;
          finalUnit = `Unit ${bundle.unitNumber}`;
        }
      }

      if (!finalTitle) return;

      let attachment = undefined;
      if (pendingFile) {
        attachment = await saveSubmissionBinaryFile(pendingFile, pendingFile.name);
      }

      await saveClassMaterial({
        classId: classroom.id,
        program: classProgram,
        grade: classroom.grade,
        unitName: finalUnit,
        skill: finalSkill,
        kind,
        title: finalTitle,
        sourceId: finalSourceId,
        sessionDate: sessionDate || undefined,
        note: note.trim() || undefined,
        attachment,
      });

      setTitle('');
      setNote('');
      setPendingFile(null);
      setShowAdd(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAttachment = async (item: ClassMaterialLink) => {
    if (!item.attachment?.blobId) return;
    const blob = await loadSubmissionBinaryBlob(item.attachment.blobId);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.attachment.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAssignMaterial = (item: ClassMaterialLink) => {
    if (item.kind === 'lesson' && item.sourceId) {
      const lesson = allLessons.find((l) => l.id === item.sourceId);
      if (lesson) {
        onAssignSource({
          sourceType: 'lesson',
          sourceId: lesson.id,
          title: lesson.title,
          grade: lesson.grade,
          skill: lesson.skill,
          lesson,
        });
        return;
      }
    }
    if ((item.kind === 'lab_2d_3d' || item.kind === 'game') && item.sourceId) {
      const bundle = UNIT_LAB_BUNDLES.find((b) => b.unitId === item.sourceId);
      if (bundle) {
        onAssignSource({
          sourceType: 'lab',
          sourceId: bundle.unitId,
          title: `${item.title}`,
          grade: bundle.grade,
          skill: item.skill,
          customSnapshot: {
            snapshotVersion: 1,
            createdAtMs: Date.now(),
            sourceTitle: item.title,
            grade: bundle.grade,
            skill: item.skill,
            instructions: `Hoàn thành hoạt động tương tác ${bundle.titleEn} (${bundle.titleVi}) và ghi nhận kết quả bài tập bên dưới.`,
            questions: bundle.vocab.slice(0, 6).map((v, i) => ({
              id: `lab-q-${bundle.unitId}-${i}`,
              number: i + 1,
              type: 'short_answer',
              prompt: `Viết từ tiếng Anh tương ứng với nghĩa: "${v.meaningVi}" (${v.partOfSpeech})`,
              correctAnswer: v.word,
              acceptedAnswers: [v.word],
              explanation: `Ví dụ: ${v.example}`,
              points: 1,
            })),
            pronunciationItems: bundle.vocab.slice(0, 5).map((v, i) => ({
              id: `lab-p-${bundle.unitId}-${i}`,
              mode: 'word',
              text: v.word,
              ipa: v.ipaUk,
              meaningVi: v.meaningVi,
              accent: 'en-GB',
            })),
          },
        });
        return;
      }
    }
    onAssignSource({
      sourceType: 'document',
      sourceId: item.id,
      title: item.title,
      grade: classroom.grade,
      skill: item.skill,
      customSnapshot: {
        snapshotVersion: 1,
        createdAtMs: Date.now(),
        sourceTitle: item.title,
        grade: classroom.grade,
        skill: item.skill,
        instructions: item.note || 'Xem tài liệu đính kèm và nộp bài làm trực tiếp hoặc tải tệp bài làm lên hệ thống.',
        questions: [],
        writingPrompt: {
          prompt: `Thực hiện yêu cầu của học liệu: ${item.title}`,
          minWords: 50,
          rubricCriteria: [],
        },
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Chương trình &amp; Học liệu — Lớp {classroom.name}
          </h3>
          <p className="text-[15px] text-slate-600">
            Chương trình áp dụng: <strong>{PROGRAM_LABELS[classProgram]}</strong> · Khối {classroom.grade}. Dùng chung kho học liệu hiện tại, không trộn nội dung giữa các chương trình.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-[15px] font-bold text-white hover:bg-[#1E40AF] whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Liên kết học liệu vào lớp
        </button>
      </div>

      {/* Add Material Link Drawer */}
      {showAdd && (
        <form
          onSubmit={handleSaveMaterial}
          className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-base text-[#1E40AF]">
              Gắn bài giảng, mô phỏng 2D/3D hoặc tài liệu vào lớp {classroom.name}
            </h4>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Loại học liệu</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as ClassMaterialLink['kind'])}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
              >
                <option value="lesson">Bài giảng từ kho (Bài mẫu / Bài của tôi)</option>
                <option value="lab_2d_3d">Mô phỏng tương tác 2D/3D</option>
                <option value="game">Trò chơi &amp; Từ vựng theo Unit</option>
                <option value="document">Tài liệu tải lên (Word, PDF, Ảnh, Audio, Video)</option>
              </select>
            </div>

            {kind === 'lesson' && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold text-slate-700 mb-1">Chọn bài giảng</label>
                <select
                  required
                  value={selectedLessonId}
                  onChange={(e) => setSelectedLessonId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
                >
                  <option value="">-- Chọn bài giảng trong kho --</option>
                  {gradeLessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      [Lớp {l.grade} · {SKILL_SHORT_LABELS[l.skill]}] {l.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(kind === 'lab_2d_3d' || kind === 'game') && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  Chọn Unit trong Thế giới 2D/3D
                </label>
                <select
                  required
                  value={selectedLabUnitId}
                  onChange={(e) => setSelectedLabUnitId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
                >
                  <option value="">-- Chọn Unit 2D/3D --</option>
                  {(gradeLabBundles.length > 0 ? gradeLabBundles : UNIT_LAB_BUNDLES).map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      Lớp {u.grade} · Unit {u.unitNumber}: {u.titleEn} ({u.titleVi})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kind === 'document' && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  Tên tài liệu &amp; Tệp đính kèm
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Phiếu bài tập Reading Unit 2"
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileUp className="w-4 h-4 text-[#2563EB]" />
                    {pendingFile ? pendingFile.name : 'Chọn tệp'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".doc,.docx,.pdf,.png,.jpg,.jpeg,.mp3,.wav,.mp4,.webm"
                    onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Unit / Chủ đề</label>
              <input
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="VD: Unit 1 – Family Life"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Kỹ năng trọng tâm</label>
              <select
                value={skill}
                onChange={(e) => setSkill(e.target.value as SkillCategory)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
              >
                {(Object.keys(SKILL_SHORT_LABELS) as SkillCategory[]).map((sk) => (
                  <option key={sk} value={sk}>
                    {SKILL_SHORT_LABELS[sk]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                Ngày dạy dự kiến (tùy chọn)
              </label>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-sm font-bold text-slate-700 mb-1">Ghi chú dạy học</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú nội dung cần nhấn mạnh hoặc nhiệm vụ giao về nhà..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-[15px]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
            >
              {saving ? 'Đang lưu...' : 'Gắn vào lớp học'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên học liệu, Unit, ghi chú..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-[15px]"
          />
        </div>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as ClassMaterialLink['kind'] | 'all')}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
        >
          <option value="all">Tất cả loại học liệu</option>
          <option value="lesson">Bài giảng</option>
          <option value="lab_2d_3d">Mô phỏng 2D/3D</option>
          <option value="game">Trò chơi học tập</option>
          <option value="document">Tài liệu đính kèm</option>
        </select>
        <select
          value={skillFilter}
          onChange={(e) => setSkillFilter(e.target.value as SkillCategory | 'all')}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
        >
          <option value="all">Tất cả kỹ năng</option>
          {(Object.keys(SKILL_SHORT_LABELS) as SkillCategory[]).map((sk) => (
            <option key={sk} value={sk}>
              {SKILL_SHORT_LABELS[sk]}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSkillFilter('all');
              setKindFilter('all');
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {/* Linked Class Materials */}
      {filteredMaterials.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <BookOpen className="w-9 h-9 text-slate-400 mx-auto" />
          <p className="font-bold text-lg text-[#0F172A]">
            Chưa có học liệu nào được gắn riêng cho lớp {classroom.name}
          </p>
          <p className="text-[15px] text-slate-600 max-w-xl mx-auto">
            Nhấn &ldquo;Liên kết học liệu vào lớp&rdquo; để gắn bài giảng, mô phỏng 2D/3D hoặc tài liệu theo từng Unit và buổi học.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMaterials.map((item) => {
            const linkedLesson =
              item.kind === 'lesson' && item.sourceId
                ? allLessons.find((l) => l.id === item.sourceId)
                : undefined;
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
                    <span className="font-semibold text-[#2563EB]">{KIND_LABELS[item.kind]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.unitName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{SKILL_SHORT_LABELS[item.skill]}</span>
                    {item.sessionDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Ngày {item.sessionDate}</span>
                      </>
                    )}
                  </div>
                  <h4 className="font-bold text-base text-[#0F172A]">{item.title}</h4>
                  {item.note && <p className="text-[15px] text-slate-600">{item.note}</p>}
                  {item.attachment && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadAttachment(item)}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
                    >
                      <Download className="w-4 h-4" />
                      Tải tệp: {item.attachment.name}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    {linkedLesson && (
                      <>
                        <button
                          type="button"
                          onClick={() => onPresentLesson(linkedLesson)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
                        >
                          <Play className="w-4 h-4" />
                          Trình chiếu
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const ver = loadServicePreferences().defaultScormVersion;
                            void exportLessonAsScormZip(linkedLesson, ver);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Package className="w-4 h-4 text-[#0284C7]" />
                          SCORM
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAssignMaterial(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <Send className="w-4 h-4" />
                      Giao bài
                    </button>
                  </div>

                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteClassMaterial(item.id);
                          setConfirmDeleteId(null);
                          await onRefresh();
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        Xác nhận xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="p-2 rounded-xl text-rose-600 hover:bg-rose-50"
                      title="Gỡ liên kết học liệu"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Browse Shared Library for This Grade (Zero Duplication) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
            <Box className="w-4 h-4 text-[#2563EB]" />
            Kho bài giảng sẵn có cho Khối {classroom.grade} ({gradeLessons.length} bài)
          </h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-72 overflow-y-auto pr-1">
          {gradeLessons.slice(0, 12).map((l) => (
            <div
              key={l.id}
              className="rounded-xl border border-slate-200 p-3 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  Lớp {l.grade} · {SKILL_SHORT_LABELS[l.skill]} · {l.slides.length} slide
                </div>
                <div className="text-[15px] font-bold text-[#0F172A] line-clamp-2 mt-0.5">
                  {l.title}
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onPresentLesson(l)}
                  className="text-sm font-semibold text-[#2563EB] hover:underline"
                >
                  Trình chiếu
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() =>
                    onAssignSource({
                      sourceType: 'lesson',
                      sourceId: l.id,
                      title: l.title,
                      grade: l.grade,
                      skill: l.skill,
                      lesson: l,
                    })
                  }
                  className="text-sm font-semibold text-emerald-700 hover:underline"
                >
                  Giao bài
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Paperclip,
  QrCode,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AnswerReleasePolicy,
  AssignmentCategory,
  AttachmentFileMeta,
  ClassAssignment,
  ClassMember,
  Classroom,
  GradingMode,
  LessonAssignmentSource,
} from '../../types/classroom';
import {ASSIGNMENT_CATEGORY_LABELS} from '../../types/classroom';
import {useAuth} from '../../contexts/AuthContext';
import {
  buildAssignmentSnapshotFromLesson,
  createClassAssignment,
  exportAssignmentPackageFile,
  listClassMembers,
  listTeacherClasses,
  saveSubmissionBinaryFile,
} from '../../services/classroomStore';
import {generateQRCodeDataUrl} from '../../utils/qrCode';

interface AssignLessonModalProps {
  source: LessonAssignmentSource;
  preselectedClassId?: string;
  onClose: () => void;
  onAssigned?: (assignment: ClassAssignment) => void;
  onOpenClassroom?: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const AssignLessonModal: React.FC<AssignLessonModalProps> = ({
  source,
  preselectedClassId,
  onClose,
  onAssigned,
  onOpenClassroom,
}) => {
  const {profile, isAdmin, isCloudSignedIn} = useAuth();
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [members, setMembers] = useState<ClassMember[]>([]);

  const [title, setTitle] = useState(source.title);
  const [unitName, setUnitName] = useState(source.lesson?.topic || '');
  const [category, setCategory] = useState<AssignmentCategory>(
    source.sourceType === 'exam' ? 'regular_test' : 'homework',
  );
  const [isOfficialGrade, setIsOfficialGrade] = useState<boolean>(true);
  const [description, setDescription] = useState('');
  const [targetScope, setTargetScope] = useState<'class' | 'group' | 'students'>('class');
  const [targetGroupName, setTargetGroupName] = useState('');
  const [targetStudentIds, setTargetStudentIds] = useState<string[]>([]);
  const [startDateStr, setStartDateStr] = useState(() => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [dueDateStr, setDueDateStr] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [timeLimitMin, setTimeLimitMin] = useState<number>(30);
  const [maxScore, setMaxScore] = useState<number>(10);
  const [maxAttempts, setMaxAttempts] = useState<number>(2);
  const [allowLate, setAllowLate] = useState(true);
  const [allowRetry, setAllowRetry] = useState(true);
  const [showHints, setShowHints] = useState(true);
  const [answerReleasePolicy, setAnswerReleasePolicy] =
    useState<AnswerReleasePolicy>('after_submit');
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [gradingMode, setGradingMode] = useState<GradingMode>('hybrid');
  const [listeningMaxPlays, setListeningMaxPlays] = useState<number>(2);
  const [attachments, setAttachments] = useState<AttachmentFileMeta[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdAssignments, setCreatedAssignments] = useState<ClassAssignment[]>([]);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!profile) {
      setLoadingClasses(false);
      return;
    }
    setLoadingClasses(true);
    listTeacherClasses(profile.uid, isAdmin)
      .then((list) => {
        const active = list.filter((c) => !c.archived);
        setClasses(active);
        if (preselectedClassId && active.some((c) => c.id === preselectedClassId)) {
          setSelectedClassIds([preselectedClassId]);
        } else if (active[0]) {
          setSelectedClassIds([active[0].id]);
        }
      })
      .catch(() => setErrorMsg('Không thể tải danh sách lớp học.'))
      .finally(() => setLoadingClasses(false));
  }, [profile, isAdmin, preselectedClassId]);

  const singleSelectedClassId = selectedClassIds.length === 1 ? selectedClassIds[0] : '';

  useEffect(() => {
    if (!singleSelectedClassId) {
      setMembers([]);
      if (targetScope !== 'class') setTargetScope('class');
      return;
    }
    listClassMembers(singleSelectedClassId)
      .then((list) => setMembers(list.filter((m) => m.status === 'active')))
      .catch(() => {});
  }, [singleSelectedClassId, targetScope]);

  const singleSelectedClass = useMemo(
    () => classes.find((c) => c.id === singleSelectedClassId) || null,
    [classes, singleSelectedClassId],
  );

  const previewSnapshot = useMemo(() => {
    if (source.customSnapshot) return source.customSnapshot;
    if (source.lesson) return buildAssignmentSnapshotFromLesson(source.lesson, listeningMaxPlays);
    return {
      snapshotVersion: 1 as const,
      createdAtMs: Date.now(),
      sourceTitle: source.title,
      grade: source.grade,
      skill: source.skill,
      questions: [],
    };
  }, [source, listeningMaxPlays]);

  const primaryCreated = createdAssignments[0] || null;

  const shareUrl = useMemo(() => {
    if (!primaryCreated || typeof window === 'undefined') return '';
    return `${window.location.origin}/?route=classroom&classId=${encodeURIComponent(primaryCreated.classId)}&assignmentId=${encodeURIComponent(primaryCreated.id)}`;
  }, [primaryCreated]);

  useEffect(() => {
    if (!shareUrl || !isCloudSignedIn) {
      setQrUrl(null);
      return;
    }
    generateQRCodeDataUrl(shareUrl, 220)
      .then(setQrUrl)
      .catch(() => setQrUrl(null));
  }, [shareUrl, isCloudSignedIn]);

  const handleCategoryChange = (next: AssignmentCategory) => {
    setCategory(next);
    if (next === 'practice') {
      setIsOfficialGrade(false);
    } else {
      setIsOfficialGrade(true);
    }
  };

  const toggleClassId = (id: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleAttachFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingFiles(true);
    setErrorMsg(null);
    try {
      const added: AttachmentFileMeta[] = [];
      for (const file of Array.from(fileList)) {
        if (file.size > 25 * 1024 * 1024) {
          setErrorMsg(`Tệp "${file.name}" vượt quá giới hạn 25 MB.`);
          continue;
        }
        const meta = await saveSubmissionBinaryFile(file, file.name);
        added.push(meta);
      }
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added]);
      }
    } catch {
      setErrorMsg('Không thể lưu tệp đính kèm. Vui lòng thử lại.');
    } finally {
      setUploadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreate = async (publishStatus: 'published' | 'draft') => {
    if (!profile || selectedClassIds.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const targetClasses = classes.filter((c) => selectedClassIds.includes(c.id));
      const results: ClassAssignment[] = [];

      for (const cls of targetClasses) {
        const isSingle = targetClasses.length === 1;
        const created = await createClassAssignment({
          classId: cls.id,
          className: cls.name,
          teacherId: profile.uid,
          teacherName: profile.displayName,
          title: title.trim() || source.title,
          description: description.trim(),
          unitName: unitName.trim() || undefined,
          category,
          isOfficialGrade: category === 'practice' ? false : isOfficialGrade,
          grade: source.grade,
          skill: source.skill,
          sourceType: source.sourceType,
          sourceId: source.sourceId,
          targetScope: isSingle ? targetScope : 'class',
          targetGroupName: isSingle && targetScope === 'group' ? targetGroupName : undefined,
          targetStudentIds: isSingle && targetScope === 'students' ? targetStudentIds : undefined,
          startAtMs: startDateStr ? new Date(startDateStr).getTime() : undefined,
          dueAtMs: dueDateStr ? new Date(dueDateStr).getTime() : undefined,
          timeLimitMin: timeLimitMin > 0 ? timeLimitMin : undefined,
          maxScore,
          maxAttempts,
          allowLate,
          allowRetry,
          showHints,
          answerReleasePolicy,
          shuffleQuestions,
          shuffleOptions,
          gradingMode,
          listeningMaxPlays: source.skill === 'listening' ? listeningMaxPlays : undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
          status: publishStatus,
          contentSnapshot: previewSnapshot,
        });
        results.push(created);
        onAssigned?.(created);
      }

      setCreatedAssignments(results);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể giao bài tập. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto studio-scroll rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
              Giao bài tập cho lớp học
            </h3>
            <p className="text-sm text-slate-600 mt-0.5">
              Hệ thống tự động lưu bản sao đóng băng nội dung đề tại thời điểm giao để bảo toàn kết quả chấm điểm.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdAssignments.length > 0 && primaryCreated ? (
          <div className="space-y-4 text-center">
            <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-emerald-800 font-bold">
              <Check className="w-5 h-5" />
              {primaryCreated.status === 'draft'
                ? `Đã lưu nháp bài tập cho ${createdAssignments.length} lớp học!`
                : `Đã giao bài tập thành công cho ${createdAssignments.map((a) => a.className).join(', ')}!`}
            </div>

            {isCloudSignedIn && createdAssignments.length === 1 && primaryCreated.status === 'published' ? (
              <>
                {qrUrl && (
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={qrUrl}
                      alt="Mã QR mở bài tập"
                      className="w-52 h-52 rounded-2xl border border-slate-200 p-2 bg-white shadow-xs"
                    />
                    <div className="text-sm text-slate-600 flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-[#2563EB]" />
                      Học sinh quét mã QR hoặc mở liên kết bên dưới để làm bài trực tuyến
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 bg-transparent text-sm font-mono-tabular outline-none truncate"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedLink ? 'Đã sao chép' : 'Sao chép link'}
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-slate-700 text-left space-y-1.5">
                <p className="font-bold text-[#1E40AF]">
                  Đã lưu bài tập an toàn trên thiết bị cục bộ
                </p>
                <p>
                  Học sinh có thể làm bài trực tiếp trong mục <strong>Lớp học</strong>, hoặc bạn có thể xuất gói bài tập (.els-task.json) để chia sẻ ngoại tuyến qua USB/nhóm lớp.
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => exportAssignmentPackageFile(primaryCreated)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
              >
                <Download className="w-4 h-4" />
                Xuất gói bài tập ngoại tuyến (.els-task.json)
              </button>
              {onOpenClassroom && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenClassroom();
                  }}
                  className="rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF]"
                >
                  Mở Quản lý lớp học
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>
          </div>
        ) : loadingClasses ? (
          <p className="text-center py-8 text-slate-600">Đang tải danh sách lớp học...</p>
        ) : classes.length === 0 ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center space-y-3">
            <p className="font-bold text-amber-950">Bạn chưa có lớp học nào đang hoạt động.</p>
            <p className="text-sm text-amber-900">
              Hãy vào mục Quản lý lớp học để tạo lớp đầu tiên (ví dụ: 10A1, 11A2, 12A1) rồi quay lại giao bài tập.
            </p>
            {onOpenClassroom && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenClassroom();
                }}
                className="rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF]"
              >
                Tạo lớp học ngay
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* View Mode Toggle: Form vs Preview */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2">
              <div className="text-sm text-slate-700 px-2">
                <span className="font-bold text-[#0F172A]">{previewSnapshot.questions.length}</span> câu hỏi
                {previewSnapshot.passage ? ' · Có bài đọc' : ''}
                {previewSnapshot.audio ? ' · Có bài nghe' : ''}
                {previewSnapshot.writingPrompt ? ' · Có phần viết' : ''}
                {previewSnapshot.speakingPrompt ? ' · Có phần nói' : ''}
              </div>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold transition ${
                  showPreview
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Eye className="w-4 h-4" />
                {showPreview ? 'Quay lại thiết lập' : 'Xem trước đề'}
              </button>
            </div>

            {showPreview ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 max-h-[55vh] overflow-y-auto studio-scroll">
                <div className="font-display text-lg font-extrabold text-[#0F172A]">
                  {title || source.title}
                </div>
                {description && <p className="text-sm text-slate-700">{description}</p>}
                {previewSnapshot.passage && (
                  <div className="rounded-xl bg-white border border-slate-200 p-3.5 text-sm space-y-1.5">
                    <div className="font-bold text-[#1E40AF]">{previewSnapshot.passage.title}</div>
                    {previewSnapshot.passage.paragraphs.slice(0, 3).map((p, i) => (
                      <p key={i} className="text-slate-700 line-clamp-3">
                        {p.replace(/<[^>]+>/g, '')}
                      </p>
                    ))}
                  </div>
                )}
                {previewSnapshot.questions.length > 0 ? (
                  <div className="space-y-2">
                    {previewSnapshot.questions.slice(0, 10).map((q, idx) => (
                      <div key={q.id} className="rounded-xl bg-white border border-slate-200 p-3 text-sm">
                        <div className="font-semibold text-slate-900">
                          Câu {idx + 1}: {q.prompt.replace(/<[^>]+>/g, '')}
                        </div>
                        {q.options && q.options.length > 0 && (
                          <div className="mt-1 grid grid-cols-2 gap-1 text-slate-600">
                            {q.options.map((opt) => (
                              <span key={opt.label}>
                                <strong>{opt.label}.</strong> {opt.text.replace(/<[^>]+>/g, '')}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    {previewSnapshot.questions.length > 10 && (
                      <div className="text-xs text-slate-500 text-center">
                        ...và {previewSnapshot.questions.length - 10} câu hỏi nữa
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl bg-white border border-slate-200 p-4 text-sm text-slate-600">
                    Bài tập thực hành / tự luận / đính kèm tệp ({attachments.length} tệp đính kèm).
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mb-1">Tên bài tập</label>
                    <input
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">
                      Đơn vị bài học / Chủ đề (Unit)
                    </label>
                    <input
                      value={unitName}
                      onChange={(e) => setUnitName(e.target.value)}
                      placeholder="VD: Unit 3 - Music"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">
                      Phân loại đầu điểm
                    </label>
                    <select
                      value={category}
                      onChange={(e) => handleCategoryChange(e.target.value as AssignmentCategory)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base bg-white outline-none focus:border-[#2563EB]"
                    >
                      {(Object.keys(ASSIGNMENT_CATEGORY_LABELS) as AssignmentCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {ASSIGNMENT_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Multi-class Selection */}
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-sm font-bold text-slate-700">
                        Chọn lớp nhận bài ({selectedClassIds.length}/{classes.length} lớp)
                      </label>
                      {classes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedClassIds((prev) =>
                              prev.length === classes.length ? [classes[0].id] : classes.map((c) => c.id),
                            )
                          }
                          className="text-xs font-bold text-[#2563EB] hover:underline"
                        >
                          {selectedClassIds.length === classes.length ? 'Chỉ chọn 1 lớp' : 'Chọn tất cả lớp'}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 max-h-36 overflow-y-auto studio-scroll">
                      {classes.map((cls) => {
                        const checked = selectedClassIds.includes(cls.id);
                        return (
                          <label
                            key={cls.id}
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer transition ${
                              checked
                                ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF] font-bold'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleClassId(cls.id)}
                              className="w-4 h-4 accent-[#2563EB]"
                            />
                            <span className="truncate">
                              {cls.name} (Lớp {cls.grade} · {cls.academicYear})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {selectedClassIds.length === 1 && (
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-bold text-slate-700 mb-1">
                        Phạm vi giao trong lớp {singleSelectedClass?.name}
                      </label>
                      <select
                        value={targetScope}
                        onChange={(e) =>
                          setTargetScope(e.target.value as 'class' | 'group' | 'students')
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base bg-white outline-none focus:border-[#2563EB]"
                      >
                        <option value="class">Cả lớp ({members.length} học sinh)</option>
                        <option value="group">Theo nhóm học tập</option>
                        <option value="students">Chọn từng học sinh</option>
                      </select>
                    </div>
                  )}

                  {selectedClassIds.length === 1 && targetScope === 'group' && singleSelectedClass && (
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-bold text-slate-700 mb-1">Nhóm nhận bài</label>
                      <select
                        value={targetGroupName}
                        onChange={(e) => setTargetGroupName(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base bg-white"
                      >
                        <option value="">-- Chọn nhóm --</option>
                        {singleSelectedClass.groups.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {selectedClassIds.length === 1 && targetScope === 'students' && (
                    <div className="sm:col-span-2 rounded-xl border border-slate-200 p-3 max-h-36 overflow-y-auto space-y-1.5">
                      <div className="text-sm font-semibold text-slate-600">
                        Chọn học sinh ({targetStudentIds.length} đã chọn):
                      </div>
                      {members.map((m) => {
                        const checked = targetStudentIds.includes(m.id);
                        return (
                          <label key={m.id} className="flex items-center gap-2 text-sm cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setTargetStudentIds((prev) =>
                                  checked ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                                )
                              }
                            />
                            <span>{m.fullName}</span>
                            {m.groupName && <span className="text-slate-500">({m.groupName})</span>}
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Thời điểm mở bài</label>
                    <input
                      type="datetime-local"
                      value={startDateStr}
                      onChange={(e) => setStartDateStr(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Hạn nộp bài</label>
                    <input
                      type="datetime-local"
                      value={dueDateStr}
                      onChange={(e) => setDueDateStr(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">
                      Thời lượng làm bài (phút, 0 = không giới hạn)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={timeLimitMin}
                      onChange={(e) => setTimeLimitMin(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1">Thang điểm</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={maxScore}
                        onChange={(e) => setMaxScore(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1">Số lần làm</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Chế độ chấm điểm</label>
                    <select
                      value={gradingMode}
                      onChange={(e) => setGradingMode(e.target.value as GradingMode)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base bg-white"
                    >
                      <option value="hybrid">Kết hợp (Tự động trắc nghiệm + GV chấm tự luận)</option>
                      <option value="auto">Tự động chấm hoàn toàn</option>
                      <option value="manual">Giáo viên chấm thủ công</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Thời điểm hiện đáp án</label>
                    <select
                      value={answerReleasePolicy}
                      onChange={(e) => setAnswerReleasePolicy(e.target.value as AnswerReleasePolicy)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base bg-white"
                    >
                      <option value="after_submit">Ngay sau khi nộp bài</option>
                      <option value="after_due">Sau khi hết hạn nộp</option>
                      <option value="teacher_manual">Chỉ hiện khi giáo viên trả bài</option>
                    </select>
                  </div>

                  {source.skill === 'listening' && (
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-bold text-slate-700 mb-1">
                        Giới hạn số lượt nghe bài Listening (0 = không giới hạn)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={listeningMaxPlays}
                        onChange={(e) => setListeningMaxPlays(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mb-1">
                      Hướng dẫn thêm cho học sinh
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ví dụ: Đọc kỹ đoạn văn trước khi trả lời câu 1–5; bài viết tối thiểu 120 từ..."
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                    />
                  </div>

                  {/* Attachments */}
                  <div className="sm:col-span-2 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-bold text-slate-700">
                        Tài liệu đính kèm (Word, PDF, Ảnh, Audio, Video)
                      </label>
                      <button
                        type="button"
                        disabled={uploadingFiles}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#1E40AF] hover:bg-blue-100"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        {uploadingFiles ? 'Đang lưu tệp...' : 'Đính kèm tệp'}
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,image/*,audio/*,video/*"
                        className="hidden"
                        onChange={(e) => void handleAttachFiles(e.target.files)}
                      />
                    </div>
                    {attachments.length > 0 && (
                      <div className="space-y-1.5">
                        {attachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-[#2563EB] shrink-0" />
                              <span className="truncate font-medium text-slate-800">{att.name}</span>
                              <span className="text-xs text-slate-500 shrink-0">
                                ({formatFileSize(att.sizeBytes)})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                              }
                              className="p-1 rounded-lg text-rose-600 hover:bg-rose-50"
                              aria-label="Gỡ tệp"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
                  {[
                    {
                      label: 'Tính vào điểm chính thức',
                      val: category === 'practice' ? false : isOfficialGrade,
                      set: setIsOfficialGrade,
                      disabled: category === 'practice',
                    },
                    {label: 'Cho phép nộp muộn', val: allowLate, set: setAllowLate},
                    {label: 'Cho phép làm lại', val: allowRetry, set: setAllowRetry},
                    {label: 'Hiện gợi ý học tập', val: showHints, set: setShowHints},
                    {label: 'Xáo trộn câu hỏi', val: shuffleQuestions, set: setShuffleQuestions},
                    {label: 'Xáo trộn đáp án', val: shuffleOptions, set: setShuffleOptions},
                  ].map((opt) => (
                    <label
                      key={opt.label}
                      className={`flex items-center gap-2 font-medium ${
                        opt.disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={opt.val}
                        disabled={opt.disabled}
                        onChange={(e) => opt.set(e.target.checked)}
                        className="w-4 h-4 accent-[#2563EB]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
                {category === 'practice' && (
                  <p className="text-xs text-slate-600">
                    Bài tập thuộc nhóm <strong>Luyện tập / Ôn tập</strong> được tách riêng khỏi cột điểm chính thức trong bảng điểm.
                  </p>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submitting || selectedClassIds.length === 0}
                onClick={() => void handleCreate('draft')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2563EB] bg-blue-50 px-4 py-2.5 text-sm font-bold text-[#1E40AF] hover:bg-blue-100 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                Lưu nháp
              </button>
              <button
                type="button"
                disabled={submitting || selectedClassIds.length === 0}
                onClick={() => void handleCreate('published')}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-5 py-2.5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submitting
                  ? 'Đang giao bài...'
                  : selectedClassIds.length > 1
                    ? `Giao bài cho ${selectedClassIds.length} lớp`
                    : 'Xác nhận giao bài tập'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

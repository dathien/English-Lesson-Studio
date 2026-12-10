import React, {useEffect, useMemo, useState} from 'react';
import {Check, Copy, QrCode, Send, X} from 'lucide-react';
import type {
  AnswerReleasePolicy,
  ClassAssignment,
  ClassMember,
  Classroom,
  GradingMode,
  LessonAssignmentSource,
} from '../../types/classroom';
import {useAuth} from '../../contexts/AuthContext';
import {
  buildAssignmentSnapshotFromLesson,
  createClassAssignment,
  listClassMembers,
  listTeacherClasses,
} from '../../services/classroomStore';
import {generateQRCodeDataUrl} from '../../utils/qrCode';

interface AssignLessonModalProps {
  source: LessonAssignmentSource;
  onClose: () => void;
  onAssigned?: (assignment: ClassAssignment) => void;
  onOpenClassroom?: () => void;
}

export const AssignLessonModal: React.FC<AssignLessonModalProps> = ({
  source,
  onClose,
  onAssigned,
  onOpenClassroom,
}) => {
  const {profile, isAdmin, isCloudSignedIn} = useAuth();
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [members, setMembers] = useState<ClassMember[]>([]);

  const [title, setTitle] = useState(source.title);
  const [description, setDescription] = useState('');
  const [targetScope, setTargetScope] = useState<'class' | 'group' | 'students'>('class');
  const [targetGroupName, setTargetGroupName] = useState('');
  const [targetStudentIds, setTargetStudentIds] = useState<string[]>([]);
  const [dueDateStr, setDueDateStr] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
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

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdAssignment, setCreatedAssignment] = useState<ClassAssignment | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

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
        if (active[0]) setSelectedClassId(active[0].id);
      })
      .catch(() => setErrorMsg('Không thể tải danh sách lớp học.'))
      .finally(() => setLoadingClasses(false));
  }, [profile, isAdmin]);

  useEffect(() => {
    if (!selectedClassId) {
      setMembers([]);
      return;
    }
    listClassMembers(selectedClassId)
      .then((list) => setMembers(list.filter((m) => m.status === 'active')))
      .catch(() => {});
  }, [selectedClassId]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId],
  );

  const shareUrl = useMemo(() => {
    if (!createdAssignment || typeof window === 'undefined') return '';
    return `${window.location.origin}/?route=classroom&classId=${encodeURIComponent(createdAssignment.classId)}&assignmentId=${encodeURIComponent(createdAssignment.id)}`;
  }, [createdAssignment]);

  useEffect(() => {
    if (!shareUrl || !isCloudSignedIn) {
      setQrUrl(null);
      return;
    }
    generateQRCodeDataUrl(shareUrl, 220)
      .then(setQrUrl)
      .catch(() => setQrUrl(null));
  }, [shareUrl, isCloudSignedIn]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedClass) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const snapshot =
        source.customSnapshot ||
        (source.lesson
          ? buildAssignmentSnapshotFromLesson(source.lesson, listeningMaxPlays)
          : {
              snapshotVersion: 1 as const,
              createdAtMs: Date.now(),
              sourceTitle: source.title,
              grade: source.grade,
              skill: source.skill,
              questions: [],
            });

      const created = await createClassAssignment({
        classId: selectedClass.id,
        className: selectedClass.name,
        teacherId: profile.uid,
        teacherName: profile.displayName,
        title: title.trim() || source.title,
        description: description.trim(),
        grade: source.grade,
        skill: source.skill,
        sourceType: source.sourceType,
        sourceId: source.sourceId,
        targetScope,
        targetGroupName: targetScope === 'group' ? targetGroupName : undefined,
        targetStudentIds: targetScope === 'students' ? targetStudentIds : undefined,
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
        status: 'published',
        contentSnapshot: snapshot,
      });

      setCreatedAssignment(created);
      onAssigned?.(created);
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
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto studio-scroll rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
              Giao bài tập cho lớp học
            </h3>
            <p className="text-sm text-slate-600 mt-0.5">
              Hệ thống tự động tạo bản sao đóng băng nội dung tại thời điểm giao để bảo toàn đề bài.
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

        {createdAssignment ? (
          <div className="space-y-4 text-center">
            <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-emerald-800 font-bold">
              <Check className="w-5 h-5" />
              Đã giao bài tập thành công cho lớp {createdAssignment.className}!
            </div>

            {isCloudSignedIn ? (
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
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-slate-700 text-left space-y-1">
                <p className="font-bold text-[#1E40AF]">
                  Đã lưu bài tập vào lớp cục bộ trên thiết bị
                </p>
                <p>
                  Bạn có thể mở mục <strong>Lớp học</strong> để cho học sinh làm bài trực tiếp, chấm điểm và xem thống kê ngay cả khi không có mạng. Để chia sẻ qua mã QR hoặc liên kết trực tuyến nhiều thiết bị, hãy bật kết nối đám mây trong <strong>Cài đặt → Kết nối dịch vụ</strong>.
                </p>
              </div>
            )}

            <div className="flex justify-center gap-2.5 pt-2">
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
          <form onSubmit={handleSubmit} className="space-y-4">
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
                <label className="block text-sm font-bold text-slate-700 mb-1">Chọn lớp học</label>
                <select
                  required
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base bg-white outline-none focus:border-[#2563EB]"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} (Lớp {cls.grade} · {cls.academicYear})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Đối tượng nhận bài</label>
                <select
                  value={targetScope}
                  onChange={(e) => setTargetScope(e.target.value as 'class' | 'group' | 'students')}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base bg-white outline-none focus:border-[#2563EB]"
                >
                  <option value="class">Cả lớp ({members.length} học sinh)</option>
                  <option value="group">Theo nhóm học tập</option>
                  <option value="students">Chọn từng học sinh</option>
                </select>
              </div>

              {targetScope === 'group' && selectedClass && (
                <div className="sm:col-span-2">
                  <label className="block text-sm font-bold text-slate-700 mb-1">Nhóm nhận bài</label>
                  <select
                    value={targetGroupName}
                    onChange={(e) => setTargetGroupName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base bg-white"
                  >
                    <option value="">-- Chọn nhóm --</option>
                    {selectedClass.groups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetScope === 'students' && (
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

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Thang điểm tối đa</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxScore}
                  onChange={(e) => setMaxScore(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Số lần làm tối đa</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                />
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
                <label className="block text-sm font-bold text-slate-700 mb-1">Hướng dẫn thêm cho học sinh</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ví dụ: Đọc kỹ đoạn văn trước khi trả lời câu 1–5; bài viết tối thiểu 120 từ..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
              {[
                {label: 'Cho phép nộp muộn', val: allowLate, set: setAllowLate},
                {label: 'Cho phép làm lại', val: allowRetry, set: setAllowRetry},
                {label: 'Hiện gợi ý học tập', val: showHints, set: setShowHints},
                {label: 'Xáo trộn câu hỏi', val: shuffleQuestions, set: setShuffleQuestions},
                {label: 'Xáo trộn đáp án', val: shuffleOptions, set: setShuffleOptions},
              ].map((opt) => (
                <label key={opt.label} className="flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={opt.val}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedClassId}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-5 py-2.5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Đang giao bài...' : 'Xác nhận giao bài tập'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

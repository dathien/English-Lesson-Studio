import React, {useMemo, useRef, useState} from 'react';
import {
  CheckSquare,
  FileUp,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AssignmentSubmission,
  ClassAssignment,
  Classroom,
  SubmissionStatus,
} from '../../types/classroom';
import {SUBMISSION_STATUS_META} from '../../types/classroom';
import {SKILL_LABELS, type SkillCategory} from '../../types/lesson';
import {
  importSubmissionPackageFile,
  returnSubmissionsBulk,
} from '../../services/classroomStore';

interface GradingCenterTabProps {
  classroom: Classroom;
  assignments: ClassAssignment[];
  submissions: AssignmentSubmission[];
  onOpenGrading: (assignment: ClassAssignment, list: AssignmentSubmission[], initialIdx: number) => void;
  onRefresh: () => Promise<void>;
}

export const GradingCenterTab: React.FC<GradingCenterTabProps> = ({
  classroom,
  assignments,
  submissions,
  onOpenGrading,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [assignmentIdFilter, setAssignmentIdFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [skillFilter, setSkillFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const assignmentMap = useMemo(
    () => new Map(assignments.map((a) => [a.id, a])),
    [assignments],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...submissions]
      .filter((s) => {
        if (assignmentIdFilter !== 'all' && s.assignmentId !== assignmentIdFilter) return false;
        if (skillFilter !== 'all' && s.skill !== skillFilter) return false;
        if (statusFilter === 'needs_grading') {
          if (
            s.status !== 'pending_grade' &&
            s.status !== 'submitted' &&
            s.status !== 'late' &&
            s.status !== 'resubmitted'
          ) {
            return false;
          }
        } else if (statusFilter !== 'all' && s.status !== statusFilter) {
          return false;
        }
        if (q) {
          const hitStudent = s.studentName.toLowerCase().includes(q);
          const hitAsg = (s.assignmentTitle || '').toLowerCase().includes(q);
          if (!hitStudent && !hitAsg) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ta = a.submittedAtMs || a.createdAtMs;
        const tb = b.submittedAtMs || b.createdAtMs;
        return sortOrder === 'newest' ? tb - ta : ta - tb;
      });
  }, [submissions, assignmentIdFilter, statusFilter, skillFilter, search, sortOrder]);

  const gradedReadyToReturn = useMemo(
    () => filtered.filter((s) => s.status === 'graded'),
    [filtered],
  );

  const stats = useMemo(() => {
    const waiting = submissions.filter(
      (s) =>
        s.status === 'pending_grade' ||
        s.status === 'submitted' ||
        s.status === 'late' ||
        s.status === 'resubmitted',
    ).length;
    const graded = submissions.filter((s) => s.status === 'graded').length;
    const returned = submissions.filter((s) => s.status === 'returned').length;
    const late = submissions.filter((s) => s.isLate).length;
    return {waiting, graded, returned, late};
  }, [submissions]);

  const hasActiveFilter =
    search.trim() !== '' ||
    assignmentIdFilter !== 'all' ||
    statusFilter !== 'all' ||
    skillFilter !== 'all';

  const handleBulkReturn = async () => {
    if (gradedReadyToReturn.length === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      await returnSubmissionsBulk(
        classroom.id,
        gradedReadyToReturn.map((s) => s.id),
      );
      await onRefresh();
      setNotice(`Đã trả ${gradedReadyToReturn.length} bài đã chấm cho học sinh.`);
    } finally {
      setBusy(false);
    }
  };

  const handleImportOfflineSubmissions = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setNotice(null);
    let ok = 0;
    let failed = 0;
    try {
      for (const file of Array.from(files)) {
        try {
          await importSubmissionPackageFile(file, classroom.id, classroom.teacherId);
          ok += 1;
        } catch {
          failed += 1;
        }
      }
      await onRefresh();
      setNotice(
        failed > 0
          ? `Đã nhập ${ok} bài làm ngoại tuyến (${failed} tệp không hợp lệ).`
          : `Đã nhập thành công ${ok} tệp bài làm ngoại tuyến vào lớp ${classroom.name}.`,
      );
    } finally {
      setBusy(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('needs_grading')}
          className="text-left rounded-2xl border border-amber-200 bg-amber-50/70 p-4 hover:border-amber-400 transition"
        >
          <div className="text-sm font-semibold text-amber-900">Chờ chấm</div>
          <div className="font-display text-2xl font-extrabold font-mono-tabular text-amber-800 mt-1">
            {stats.waiting}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('graded')}
          className="text-left rounded-2xl border border-blue-200 bg-blue-50/70 p-4 hover:border-blue-400 transition"
        >
          <div className="text-sm font-semibold text-[#1E40AF]">Đã chấm (chưa trả)</div>
          <div className="font-display text-2xl font-extrabold font-mono-tabular text-[#1E40AF] mt-1">
            {stats.graded}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('returned')}
          className="text-left rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 hover:border-emerald-400 transition"
        >
          <div className="text-sm font-semibold text-emerald-900">Đã trả bài</div>
          <div className="font-display text-2xl font-extrabold font-mono-tabular text-emerald-800 mt-1">
            {stats.returned}
          </div>
        </button>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
          <div className="text-sm font-semibold text-rose-900">Nộp muộn</div>
          <div className="font-display text-2xl font-extrabold font-mono-tabular text-rose-800 mt-1">
            {stats.late}
          </div>
        </div>
      </div>

      {/* Action & Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 font-bold text-[#0F172A]">
            <SlidersHorizontal className="w-4 h-4 text-[#2563EB]" />
            Trung tâm Thu bài & Chấm bài ({filtered.length} bài)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
            >
              <FileUp className="w-4 h-4" />
              Nhập bài làm ngoại tuyến (.els-sub.json)
            </button>
            <input
              ref={importInputRef}
              type="file"
              multiple
              accept=".json,.els-sub.json"
              className="hidden"
              onChange={(e) => void handleImportOfflineSubmissions(e.target.files)}
            />
            {gradedReadyToReturn.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkReturn()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
              >
                <Send className="w-4 h-4" />
                Trả hàng loạt ({gradedReadyToReturn.length})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm học sinh hoặc bài tập..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm outline-none focus:border-[#2563EB]"
            />
          </div>

          <select
            value={assignmentIdFilter}
            onChange={(e) => setAssignmentIdFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">Tất cả bài tập ({assignments.length})</option>
            {assignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="needs_grading">Chờ chấm / Mới nộp</option>
            {(Object.keys(SUBMISSION_STATUS_META) as SubmissionStatus[]).map((st) => (
              <option key={st} value={st}>
                {SUBMISSION_STATUS_META[st].label}
              </option>
            ))}
          </select>

          <select
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">Tất cả kỹ năng</option>
            {(Object.keys(SKILL_LABELS) as SkillCategory[]).map((sk) => (
              <option key={sk} value={sk}>
                {SKILL_LABELS[sk]}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="newest">Mới nộp nhất</option>
              <option value="oldest">Nộp sớm nhất</option>
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setAssignmentIdFilter('all');
                  setStatusFilter('all');
                  setSkillFilter('all');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                title="Xóa bộ lọc"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Xóa lọc
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800">
            {notice}
          </div>
        )}
      </div>

      {/* Submissions Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckSquare className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-bold text-slate-700">Chưa có bài nộp nào khớp điều kiện lọc.</p>
            <p className="text-sm text-slate-500">
              Khi học sinh nộp bài hoặc bạn nhập tệp kết quả ngoại tuyến (.els-sub.json), bài làm sẽ xuất hiện tại đây.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-bold">Học sinh</th>
                  <th className="py-3 px-4 font-bold">Bài tập</th>
                  <th className="py-3 px-4 font-bold">Thời gian nộp</th>
                  <th className="py-3 px-4 font-bold">Trạng thái</th>
                  <th className="py-3 px-4 font-bold text-right">Điểm</th>
                  <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((sub) => {
                  const asg = assignmentMap.get(sub.assignmentId);
                  const displayScore =
                    typeof sub.teacherScore === 'number'
                      ? `${sub.teacherScore}/${sub.maxScore}`
                      : typeof sub.autoScore === 'number'
                        ? `${sub.autoScore}/${sub.maxScore} (tự động)`
                        : 'Chờ chấm';

                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F172A]">{sub.studentName}</div>
                        <div className="text-xs text-slate-500">
                          Lần #{sub.attemptNumber}
                          {sub.attachments && sub.attachments.length > 0
                            ? ` · ${sub.attachments.length} tệp đính kèm`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{sub.assignmentTitle || 'Bài tập'}</div>
                        <div className="text-xs text-slate-500">
                          {sub.skill ? SKILL_LABELS[sub.skill] || sub.skill : 'Tổng hợp'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {new Date(sub.submittedAtMs || sub.createdAtMs).toLocaleString('vi-VN', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {sub.isLate && (
                          <span className="ml-1.5 text-xs font-bold text-rose-600">(Muộn)</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block rounded-lg border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${SUBMISSION_STATUS_META[sub.status].badgeClass}`}
                        >
                          {SUBMISSION_STATUS_META[sub.status].label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#1E40AF] whitespace-nowrap">
                        {displayScore}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {asg ? (
                          <button
                            type="button"
                            onClick={() => {
                              const sameAsgList = filtered.filter((s) => s.assignmentId === asg.id);
                              const startIdx = Math.max(
                                0,
                                sameAsgList.findIndex((s) => s.id === sub.id),
                              );
                              onOpenGrading(asg, sameAsgList, startIdx);
                            }}
                            className="rounded-xl bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E40AF]"
                          >
                            {sub.status === 'returned' ? 'Xem / Sửa điểm' : 'Chấm bài'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Không có đề gốc</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

import React, {useMemo, useState} from 'react';
import {Download, Edit3, History, Printer, Search, X} from 'lucide-react';
import type {
  AssignmentCategory,
  AssignmentSubmission,
  ClassAssignment,
  ClassMember,
  Classroom,
} from '../../types/classroom';
import {ASSIGNMENT_CATEGORY_LABELS} from '../../types/classroom';
import type {SkillCategory} from '../../types/lesson';
import {SKILL_SHORT_LABELS} from '../../types/lesson';
import {gradeSubmission} from '../../services/classroomStore';
import {exportGradebookExcel, printGradebookPDF} from '../../services/classroomExporters';

interface GradebookTabProps {
  classroom: Classroom;
  teacherName: string;
  members: ClassMember[];
  assignments: ClassAssignment[];
  submissions: AssignmentSubmission[];
  onRefresh: () => Promise<void>;
}

const PAGE_SIZE = 15;

export const GradebookTab: React.FC<GradebookTabProps> = ({
  classroom,
  teacherName,
  members,
  assignments,
  submissions,
  onRefresh,
}) => {
  const [scale, setScale] = useState<10 | 100>(10);
  const [search, setSearch] = useState('');
  const [skillFilter, setSkillFilter] = useState<SkillCategory | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'official' | AssignmentCategory>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [countMissingAsZero, setCountMissingAsZero] = useState(false);
  const [page, setPage] = useState(1);

  const [editingCell, setEditingCell] = useState<{
    member: ClassMember;
    assignment: ClassAssignment;
    submission: AssignmentSubmission;
    scoreInput: string;
    reason: string;
  } | null>(null);
  const [historySub, setHistorySub] = useState<AssignmentSubmission | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const activeMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => m.status === 'active')
      .filter((m) =>
        q
          ? `${m.fullName} ${m.studentCode || ''} ${m.groupName || ''}`
              .toLowerCase()
              .includes(q)
          : true,
      );
  }, [members, search]);

  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of assignments) {
      if (a.unitName) set.add(a.unitName);
    }
    return Array.from(set);
  }, [assignments]);

  const visibleAssignments = useMemo(() => {
    return assignments
      .filter((a) => a.status !== 'draft')
      .filter((a) => {
        if (skillFilter !== 'all' && a.skill !== skillFilter) return false;
        if (unitFilter !== 'all' && (a.unitName || '') !== unitFilter) return false;
        if (categoryFilter === 'official' && a.category === 'practice') return false;
        if (
          categoryFilter !== 'all' &&
          categoryFilter !== 'official' &&
          (a.category || 'homework') !== categoryFilter
        ) {
          return false;
        }
        return true;
      });
  }, [assignments, skillFilter, unitFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(activeMembers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedMembers = useMemo(
    () => activeMembers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [activeMembers, safePage],
  );

  // Latest submission lookup per (assignmentId, student)
  const findSubmission = (member: ClassMember, assignmentId: string): AssignmentSubmission | null => {
    const matches = submissions
      .filter(
        (s) =>
          s.assignmentId === assignmentId &&
          (s.studentUid === (member.studentUid || member.id) || s.studentName === member.fullName),
      )
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return matches[0] || null;
  };

  const hasFilters = Boolean(
    search.trim() || skillFilter !== 'all' || categoryFilter !== 'all' || unitFilter !== 'all',
  );

  const handleSaveScoreEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    const rawNum = Number(editingCell.scoreInput);
    if (Number.isNaN(rawNum) || rawNum < 0) return;
    setSavingEdit(true);
    try {
      const convertedToAssignmentMax = Number(
        ((rawNum / scale) * editingCell.submission.maxScore).toFixed(2),
      );
      const bounded = Math.max(
        0,
        Math.min(editingCell.submission.maxScore, convertedToAssignmentMax),
      );
      await gradeSubmission(classroom.id, editingCell.submission.id, {
        teacherScore: bounded,
        teacherFeedback: editingCell.submission.teacherFeedback || '',
        status:
          editingCell.submission.status === 'returned' ? 'returned' : 'graded',
        editedBy: teacherName,
        editReason: editingCell.reason || 'Chỉnh sửa trực tiếp trên Bảng điểm',
      });
      setEditingCell(null);
      await onRefresh();
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Scale Switch + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Bảng điểm tập trung — Lớp {classroom.name}
          </h3>
          <p className="text-[15px] text-slate-600">
            Phân biệt rõ bài chưa nộp, bài chờ chấm và điểm 0. Điểm luyện tập không tự động tính vào điểm trung bình chính thức.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {([10, 100] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScale(sc)}
                className={`px-3 py-1.5 rounded-lg text-sm font-bold whitespace-nowrap ${
                  scale === sc ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
                }`}
              >
                Thang {sc}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              exportGradebookExcel(classroom, activeMembers, visibleAssignments, submissions, scale)
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Xuất Excel
          </button>
          <button
            type="button"
            onClick={() =>
              printGradebookPDF(classroom, activeMembers, visibleAssignments, submissions, scale)
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-4 h-4 text-slate-700" />
            Xuất PDF / In
          </button>
        </div>
      </div>

      {/* Filters & Explicit Missing-Score Policy */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm học sinh theo tên, mã HS, nhóm..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-[15px]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | 'official' | AssignmentCategory)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
        >
          <option value="all">Tất cả loại điểm</option>
          <option value="official">Chỉ điểm chính thức</option>
          {(Object.keys(ASSIGNMENT_CATEGORY_LABELS) as AssignmentCategory[]).map((cat) => (
            <option key={cat} value={cat}>
              {ASSIGNMENT_CATEGORY_LABELS[cat]}
            </option>
          ))}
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

        {unitOptions.length > 0 && (
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
          >
            <option value="all">Tất cả Unit</option>
            {unitOptions.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        )}

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSkillFilter('all');
              setCategoryFilter('all');
              setUnitFilter('all');
              setPage(1);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Xóa bộ lọc
          </button>
        )}

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 ml-auto cursor-pointer">
          <input
            type="checkbox"
            checked={countMissingAsZero}
            onChange={(e) => setCountMissingAsZero(e.target.checked)}
            className="accent-[#2563EB]"
          />
          Quy định chưa nộp = 0 khi tính TB
        </label>
      </div>

      {/* Gradebook Table */}
      {activeMembers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-[15px] text-slate-600">
          Chưa có học sinh phù hợp bộ lọc trong lớp {classroom.name}.
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                <tr className="text-sm text-slate-700">
                  <th className="py-3 px-4 font-bold sticky left-0 z-20 bg-slate-50 min-w-[210px] border-r border-slate-200">
                    Học sinh ({activeMembers.length})
                  </th>
                  {visibleAssignments.map((asg) => (
                    <th
                      key={asg.id}
                      className="py-3 px-3 font-bold text-center min-w-[145px] border-r border-slate-100"
                    >
                      <div className="line-clamp-2 text-slate-900">{asg.title}</div>
                      <div className="text-xs font-normal text-slate-500 mt-0.5">
                        {SKILL_SHORT_LABELS[asg.skill]} ·{' '}
                        {asg.category === 'practice' ? 'Luyện tập' : 'Chính thức'}
                      </div>
                    </th>
                  ))}
                  <th className="py-3 px-4 font-bold text-center min-w-[130px] bg-blue-50/70 text-[#1E40AF]">
                    TB chính thức (/{scale})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[15px]">
                {pagedMembers.map((m) => {
                  const officialVals: number[] = [];
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 sticky left-0 bg-white border-r border-slate-200">
                        <div className="font-bold text-[#0F172A]">{m.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {m.studentCode || 'Chưa có mã'}
                          {m.groupName ? ` · ${m.groupName}` : ''}
                        </div>
                      </td>

                      {visibleAssignments.map((asg) => {
                        const sub = findSubmission(m, asg.id);
                        const isOfficial = asg.category !== 'practice';

                        if (!sub) {
                          if (isOfficial && countMissingAsZero) officialVals.push(0);
                          return (
                            <td
                              key={asg.id}
                              className="py-3 px-3 text-center text-slate-400 border-r border-slate-100 tabular-nums"
                              title="Học sinh chưa nộp bài này"
                            >
                              Chưa nộp
                            </td>
                          );
                        }

                        const raw =
                          typeof sub.teacherScore === 'number'
                            ? sub.teacherScore
                            : sub.autoScore;
                        if (typeof raw !== 'number') {
                          return (
                            <td
                              key={asg.id}
                              className="py-3 px-3 text-center text-amber-700 font-semibold border-r border-slate-100"
                            >
                              Chờ chấm
                            </td>
                          );
                        }

                        const scaled = Number(((raw / Math.max(1, sub.maxScore)) * scale).toFixed(2));
                        if (isOfficial) officialVals.push(scaled);
                        const hasHistory = Boolean(sub.gradeHistory && sub.gradeHistory.length > 0);

                        return (
                          <td
                            key={asg.id}
                            className="py-2.5 px-3 text-center border-r border-slate-100 tabular-nums"
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingCell({
                                    member: m,
                                    assignment: asg,
                                    submission: sub,
                                    scoreInput: String(scaled),
                                    reason: '',
                                  })
                                }
                                className={`font-bold px-2 py-0.5 rounded-lg hover:bg-blue-50 transition inline-flex items-center gap-1 ${
                                  scaled === 0
                                    ? 'text-rose-700'
                                    : scaled >= scale * 0.8
                                      ? 'text-emerald-700'
                                      : scaled >= scale * 0.5
                                        ? 'text-[#0F172A]'
                                        : 'text-amber-700'
                                }`}
                                title="Nhấn để chỉnh sửa điểm"
                              >
                                {scaled.toFixed(scale === 10 ? 1 : 0)}
                                <Edit3 className="w-3 h-3 text-slate-400" />
                              </button>
                              {hasHistory && (
                                <button
                                  type="button"
                                  onClick={() => setHistorySub(sub)}
                                  className="p-1 text-slate-400 hover:text-[#2563EB]"
                                  title="Xem lịch sử chỉnh sửa điểm"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {typeof sub.teacherScore === 'number' ? 'GV chấm' : 'Tự động'}
                            </div>
                          </td>
                        );
                      })}

                      <td className="py-3 px-4 text-center font-extrabold tabular-nums text-[#1E40AF] bg-blue-50/30">
                        {officialVals.length > 0
                          ? (
                              officialVals.reduce((a, b) => a + b, 0) / officialVals.length
                            ).toFixed(scale === 10 ? 2 : 1)
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between text-sm text-slate-600">
              <span>
                Trang {safePage}/{totalPages} · Tổng {activeMembers.length} học sinh
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40"
                >
                  Trang trước
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40"
                >
                  Trang sau
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Inline Grade Edit Modal with Audit Reason */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveScoreEdit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-lg text-[#0F172A]">Chỉnh sửa điểm học sinh</h4>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[15px] text-slate-700">
              <div>
                Học sinh: <strong>{editingCell.member.fullName}</strong>
              </div>
              <div>
                Bài tập: <strong>{editingCell.assignment.title}</strong>
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                Điểm mới (thang {scale})
              </label>
              <input
                type="number"
                required
                step={scale === 10 ? 0.25 : 1}
                min={0}
                max={scale}
                value={editingCell.scoreInput}
                onChange={(e) =>
                  setEditingCell({...editingCell, scoreInput: e.target.value})
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-lg font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                Lý do chỉnh sửa (lưu lịch sử)
              </label>
              <input
                value={editingCell.reason}
                onChange={(e) => setEditingCell({...editingCell, reason: e.target.value})}
                placeholder="VD: Chấm lại câu viết lại câu đồng nghĩa..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-[15px]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
              >
                {savingEdit ? 'Đang lưu...' : 'Lưu điểm & Ghi lịch sử'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Grade Edit History Modal */}
      {historySub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-lg text-[#0F172A]">
                Lịch sử chỉnh sửa điểm — {historySub.studentName}
              </h4>
              <button
                type="button"
                onClick={() => setHistorySub(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-[15px]">
              {(historySub.gradeHistory || []).map((entry, i) => (
                <div key={i} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0F172A] tabular-nums">
                      {entry.previousScore !== null ? entry.previousScore : 'Chưa chấm'} →{' '}
                      <span className="text-[#2563EB]">{entry.newScore}</span> / {historySub.maxScore}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {new Date(entry.editedAtMs).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <div className="text-sm text-slate-600">
                    Người sửa: {entry.editedBy}
                    {entry.reason ? ` · ${entry.reason}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

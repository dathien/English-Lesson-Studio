import React, {useMemo} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Users,
} from 'lucide-react';
import type {
  AssignmentSubmission,
  AttendanceSession,
  ClassAssignment,
  ClassMember,
  Classroom,
  TeachingScheduleItem,
} from '../../types/classroom';
import {PROGRAM_LABELS, SEMESTER_LABELS} from '../../types/classroom';

export type ClassroomDetailTab =
  | 'overview'
  | 'students'
  | 'materials'
  | 'assignments'
  | 'grading'
  | 'gradebook'
  | 'calendar'
  | 'attendance'
  | 'announcements'
  | 'parent_reports'
  | 'pronunciation'
  | 'admin';

interface ClassOverviewTabProps {
  classroom: Classroom;
  members: ClassMember[];
  assignments: ClassAssignment[];
  submissions: AssignmentSubmission[];
  attendanceSessions: AttendanceSession[];
  schedules: TeachingScheduleItem[];
  onNavigateTab: (tab: ClassroomDetailTab, filterHint?: string) => void;
}

function formatDateVi(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const ClassOverviewTab: React.FC<ClassOverviewTabProps> = ({
  classroom,
  members,
  assignments,
  submissions,
  attendanceSessions,
  schedules,
  onNavigateTab,
}) => {
  const stats = useMemo(() => {
    const activeMembers = members.filter((m) => m.status === 'active');
    const publishedAssignments = assignments.filter((a) => a.status !== 'draft');

    // Deduplicate latest submission per (student, assignment)
    const latestByPair = new Map<string, AssignmentSubmission>();
    for (const sub of submissions) {
      const key = `${sub.assignmentId}::${sub.studentUid || sub.studentName}`;
      const prev = latestByPair.get(key);
      if (!prev || sub.updatedAtMs > prev.updatedAtMs) {
        latestByPair.set(key, sub);
      }
    }
    const latestList = Array.from(latestByPair.values());

    const totalExpected = activeMembers.length * publishedAssignments.length;
    const submittedCount = latestList.length;
    const unsubmittedCount = Math.max(0, totalExpected - submittedCount);
    const lateCount = latestList.filter((s) => s.isLate || s.status === 'late').length;
    const pendingGradeCount = latestList.filter(
      (s) =>
        s.status === 'pending_grade' ||
        s.status === 'submitted' ||
        s.status === 'late' ||
        s.status === 'resubmitted',
    ).length;
    const gradedCount = latestList.filter(
      (s) => s.status === 'graded' || s.status === 'returned',
    ).length;

    // Average completion progress (%) = completed required activities / total required activities
    const avgProgressPct =
      totalExpected > 0 ? Math.min(100, Math.round((submittedCount / totalExpected) * 100)) : null;

    // Average official score (scale 10), strictly excluding practice-only assignments
    const officialAssignmentIds = new Set(
      publishedAssignments.filter((a) => a.category !== 'practice').map((a) => a.id),
    );
    const officialScores10 = latestList
      .filter((s) => officialAssignmentIds.has(s.assignmentId))
      .map((s) => {
        const raw = typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore;
        return typeof raw === 'number' && s.maxScore > 0 ? (raw / s.maxScore) * 10 : null;
      })
      .filter((v): v is number => v !== null);
    const avgScore10 =
      officialScores10.length > 0
        ? Number((officialScores10.reduce((a, b) => a + b, 0) / officialScores10.length).toFixed(2))
        : null;

    // Attendance rate across recorded sessions
    let attPresent = 0;
    let attRecorded = 0;
    for (const sess of attendanceSessions) {
      for (const m of activeMembers) {
        const entry = sess.records[m.studentUid || ''] || sess.records[m.id];
        if (entry) {
          attRecorded++;
          if (
            entry.status === 'present' ||
            entry.status === 'late' ||
            entry.status === 'left_early'
          ) {
            attPresent++;
          }
        }
      }
    }
    const attendanceRatePct =
      attRecorded > 0 ? Math.round((attPresent / attRecorded) * 100) : null;

    // Next upcoming schedule for this class
    const todayIso = new Date().toISOString().slice(0, 10);
    const upcomingSchedules = schedules
      .filter(
        (sc) =>
          sc.classId === classroom.id &&
          sc.status !== 'cancelled' &&
          sc.date >= todayIso,
      )
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    const nextSession = upcomingSchedules[0] || null;

    // Students needing support (low score < 5.5, missing >= 2 tasks, or attendance < 80%)
    const supportStudents: Array<{
      member: ClassMember;
      reasons: string[];
      avgScore: number | null;
      completionPct: number | null;
    }> = [];

    for (const m of activeMembers) {
      const mSubs = latestList.filter(
        (s) => s.studentUid === (m.studentUid || m.id) || s.studentName === m.fullName,
      );
      const mScores = mSubs
        .map((s) => {
          const raw = typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore;
          return typeof raw === 'number' && s.maxScore > 0 ? (raw / s.maxScore) * 10 : null;
        })
        .filter((v): v is number => v !== null);
      const mAvg =
        mScores.length > 0
          ? Number((mScores.reduce((a, b) => a + b, 0) / mScores.length).toFixed(1))
          : null;
      const missingCount = Math.max(0, publishedAssignments.length - mSubs.length);
      const completionPct =
        publishedAssignments.length > 0
          ? Math.round((mSubs.length / publishedAssignments.length) * 100)
          : null;

      let mAttPresent = 0;
      let mAttTotal = 0;
      for (const sess of attendanceSessions) {
        const entry = sess.records[m.studentUid || ''] || sess.records[m.id];
        if (entry) {
          mAttTotal++;
          if (
            entry.status === 'present' ||
            entry.status === 'late' ||
            entry.status === 'left_early'
          ) {
            mAttPresent++;
          }
        }
      }
      const mAttPct = mAttTotal > 0 ? Math.round((mAttPresent / mAttTotal) * 100) : null;

      const reasons: string[] = [];
      if (mAvg !== null && mAvg < 5.5) reasons.push(`Điểm TB ${mAvg}/10`);
      if (publishedAssignments.length > 0 && missingCount >= 2) {
        reasons.push(`Chưa nộp ${missingCount} bài`);
      }
      if (mAttPct !== null && mAttPct < 80) reasons.push(`Chuyên cần ${mAttPct}%`);

      if (reasons.length > 0) {
        supportStudents.push({member: m, reasons, avgScore: mAvg, completionPct});
      }
    }

    // Actionable to-do list derived strictly from real classroom data
    const todoItems: Array<{
      id: string;
      label: string;
      detail: string;
      tab: ClassroomDetailTab;
      filterHint?: string;
      priority: 'high' | 'normal';
    }> = [];

    if (pendingGradeCount > 0) {
      todoItems.push({
        id: 'pending-grade',
        label: `Chấm ${pendingGradeCount} bài nộp đang chờ`,
        detail: 'Mở Trung tâm chấm bài để chấm điểm và trả bài cho học sinh.',
        tab: 'grading',
        filterHint: 'pending',
        priority: 'high',
      });
    }
    const draftAssignments = assignments.filter((a) => a.status === 'draft');
    if (draftAssignments.length > 0) {
      todoItems.push({
        id: 'draft-asg',
        label: `${draftAssignments.length} bài tập đang lưu nháp`,
        detail: 'Kiểm tra và phát hành bài tập cho lớp khi sẵn sàng.',
        tab: 'assignments',
        filterHint: 'draft',
        priority: 'normal',
      });
    }
    const todayAttendanceDone = attendanceSessions.some((s) => s.date === todayIso);
    if (activeMembers.length > 0 && !todayAttendanceDone) {
      todoItems.push({
        id: 'att-today',
        label: `Chưa ghi nhận điểm danh ngày ${formatDateVi(todayIso)}`,
        detail: 'Tạo buổi điểm danh để theo dõi tỷ lệ chuyên cần của lớp.',
        tab: 'attendance',
        priority: 'normal',
      });
    }
    if (activeMembers.length === 0) {
      todoItems.push({
        id: 'add-students',
        label: 'Nhập danh sách học sinh vào lớp',
        detail: 'Thêm học sinh thủ công hoặc nhập nhanh từ tệp Excel/CSV.',
        tab: 'students',
        priority: 'high',
      });
    }

    return {
      totalMembers: members.length,
      activeCount: activeMembers.length,
      publishedCount: publishedAssignments.length,
      submittedCount,
      unsubmittedCount,
      lateCount,
      pendingGradeCount,
      gradedCount,
      avgProgressPct,
      avgScore10,
      attendanceRatePct,
      nextSession,
      supportStudents,
      todoItems,
    };
  }, [classroom.id, members, assignments, submissions, attendanceSessions, schedules]);

  const kpiCards: Array<{
    label: string;
    value: string;
    subtext: string;
    tab: ClassroomDetailTab;
    filterHint?: string;
    accentClass: string;
  }> = [
    {
      label: 'Học sinh đang học',
      value: `${stats.activeCount} / ${stats.totalMembers}`,
      subtext: 'Tổng danh sách lớp',
      tab: 'students',
      accentClass: 'text-[#0F172A]',
    },
    {
      label: 'Bài tập đã giao',
      value: String(stats.publishedCount),
      subtext: `Đã nộp: ${stats.submittedCount} · Chưa nộp: ${stats.unsubmittedCount}`,
      tab: 'assignments',
      accentClass: 'text-[#2563EB]',
    },
    {
      label: 'Chờ chấm / Đã chấm',
      value: `${stats.pendingGradeCount} / ${stats.gradedCount}`,
      subtext: stats.lateCount > 0 ? `Nộp muộn: ${stats.lateCount} bài` : 'Không có bài nộp muộn',
      tab: 'grading',
      filterHint: 'pending',
      accentClass: stats.pendingGradeCount > 0 ? 'text-[#EA580C]' : 'text-emerald-700',
    },
    {
      label: 'Tiến độ hoàn thành TB',
      value: stats.avgProgressPct !== null ? `${stats.avgProgressPct}%` : '—',
      subtext: 'Theo hoạt động bắt buộc',
      tab: 'parent_reports',
      accentClass: 'text-[#0284C7]',
    },
    {
      label: 'Điểm TB chính thức',
      value: stats.avgScore10 !== null ? `${stats.avgScore10}` : '—',
      subtext: 'Thang 10 (không tính luyện tập)',
      tab: 'gradebook',
      accentClass: 'text-[#1E40AF]',
    },
    {
      label: 'Tỷ lệ chuyên cần',
      value: stats.attendanceRatePct !== null ? `${stats.attendanceRatePct}%` : '—',
      subtext: `${attendanceSessions.length} buổi điểm danh`,
      tab: 'attendance',
      accentClass: 'text-emerald-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Class Summary Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A]">
            Tổng quan lớp {classroom.name}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-slate-600">
            <span>Khối {classroom.grade}</span>
            <span aria-hidden="true">·</span>
            <span>{PROGRAM_LABELS[classroom.program || 'global_success']}</span>
            <span aria-hidden="true">·</span>
            <span>
              Năm học {classroom.academicYear} ({SEMESTER_LABELS[classroom.semester]})
            </span>
            <span aria-hidden="true">·</span>
            <span>GV: {classroom.teacherName}</span>
            {classroom.startDate && classroom.endDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {formatDateVi(classroom.startDate)} – {formatDateVi(classroom.endDate)}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('assignments')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-[15px] font-bold text-white hover:bg-[#1E40AF] whitespace-nowrap"
          >
            <ClipboardCheck className="w-4 h-4" />
            Giao bài tập
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('attendance')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-[15px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Điểm danh
          </button>
        </div>
      </div>

      {/* Clickable Real-Data KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigateTab(card.tab, card.filterHint)}
            className="text-left rounded-2xl border border-slate-200 bg-white p-5 hover:border-blue-300 hover:shadow-sm transition-all flex flex-col justify-between gap-2 group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-semibold text-slate-600">{card.label}</span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#2563EB] transition-transform group-hover:translate-x-0.5 shrink-0" />
            </div>
            <div className={`text-3xl font-extrabold tabular-nums ${card.accentClass}`}>
              {card.value}
            </div>
            <div className="text-sm text-slate-500">{card.subtext}</div>
          </button>
        ))}
      </div>

      {/* Lower 3-Column Operational Strip: Next Session · To-Do · Students Needing Support */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Next Scheduled Session */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#2563EB]" />
                Lịch học tiếp theo
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('calendar')}
                className="text-sm font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
              >
                Mở lịch
              </button>
            </div>
            {stats.nextSession ? (
              <div className="space-y-1.5 pt-1">
                <div className="text-[15px] font-bold text-[#0F172A]">{stats.nextSession.title}</div>
                <div className="text-[15px] text-[#2563EB] font-semibold tabular-nums flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {formatDateVi(stats.nextSession.date)} · {stats.nextSession.startTime} –{' '}
                  {stats.nextSession.endTime}
                </div>
                {stats.nextSession.room && (
                  <div className="text-sm text-slate-600">Phòng: {stats.nextSession.room}</div>
                )}
                {stats.nextSession.notes && (
                  <div className="text-sm text-slate-600">{stats.nextSession.notes}</div>
                )}
              </div>
            ) : (
              <p className="text-[15px] text-slate-500 py-3">
                Chưa có buổi học sắp tới cho lớp {classroom.name}. Nhấn &ldquo;Mở lịch&rdquo; để lên lịch giảng dạy.
              </p>
            )}
          </div>
        </div>

        {/* Actionable To-Do List */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-bold text-base text-[#0F172A]">Việc cần thực hiện</h3>
          {stats.todoItems.length === 0 ? (
            <p className="text-[15px] text-emerald-700 py-3">
              Mọi bài nộp và điểm danh hiện tại của lớp đều đã được cập nhật đầy đủ.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.todoItems.map((todo) => (
                <button
                  key={todo.id}
                  type="button"
                  onClick={() => onNavigateTab(todo.tab, todo.filterHint)}
                  className="w-full py-2.5 text-left hover:bg-slate-50 rounded-lg px-2 -mx-2 transition flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div
                      className={`text-[15px] font-bold ${
                        todo.priority === 'high' ? 'text-[#B45309]' : 'text-[#0F172A]'
                      }`}
                    >
                      {todo.label}
                    </div>
                    <div className="text-sm text-slate-600">{todo.detail}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Students Needing Support */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Học sinh cần hỗ trợ ({stats.supportStudents.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('parent_reports')}
              className="text-sm font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
            >
              Xem báo cáo
            </button>
          </div>
          {stats.supportStudents.length === 0 ? (
            <div className="text-[15px] text-slate-500 py-3 flex items-start gap-2">
              <Users className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                {stats.activeCount === 0
                  ? 'Chưa có học sinh trong lớp để theo dõi.'
                  : 'Chưa ghi nhận học sinh nào ở nhóm cần hỗ trợ thêm.'}
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {stats.supportStudents.map(({member, reasons}) => (
                <div key={member.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[#0F172A] truncate">
                      {member.fullName}
                    </div>
                    <div className="text-sm text-amber-800">{reasons.join(' · ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('parent_reports')}
                    className="text-sm font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0"
                  >
                    Chi tiết
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

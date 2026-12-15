import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  Sparkles,
} from 'lucide-react';
import type {
  AssignmentSubmission,
  AttendanceSession,
  ClassAssignment,
  ClassMember,
  Classroom,
} from '../../types/classroom';
import type {StoredPronunciationAttempt} from '../../services/classroomStore';
import type {SkillCategory} from '../../types/lesson';
import {SKILL_SHORT_LABELS} from '../../types/lesson';
import {
  exportClassReportWord,
  exportClassResultsCSV,
  exportClassResultsExcel,
  printClassReportPDF,
  printStudentParentReportPDF,
} from '../../services/classroomExporters';

interface LearningAnalyticsTabProps {
  classroom: Classroom;
  members: ClassMember[];
  assignments: ClassAssignment[];
  submissions: AssignmentSubmission[];
  attendanceSessions?: AttendanceSession[];
  pronunciationAttempts?: StoredPronunciationAttempt[];
  onQuickAssignRemedial?: (skill: SkillCategory, studentName?: string) => void;
}

const CORE_SKILLS: SkillCategory[] = [
  'listening',
  'speaking',
  'reading',
  'writing',
  'vocabulary',
  'grammar',
  'pronunciation',
];

function getOfficialScore10(sub: AssignmentSubmission): number | null {
  const raw = typeof sub.teacherScore === 'number' ? sub.teacherScore : sub.autoScore;
  if (typeof raw !== 'number' || sub.maxScore <= 0) return null;
  return Number(((raw / sub.maxScore) * 10).toFixed(2));
}

export const LearningAnalyticsTab: React.FC<LearningAnalyticsTabProps> = ({
  classroom,
  members,
  assignments,
  submissions,
  attendanceSessions = [],
  pronunciationAttempts = [],
  onQuickAssignRemedial,
}) => {
  const [copiedParentCode, setCopiedParentCode] = useState<string | null>(null);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );

  const publishedAssignments = useMemo(
    () => assignments.filter((a) => a.status === 'published'),
    [assignments],
  );

  const officialAssignmentIds = useMemo(
    () =>
      new Set(
        publishedAssignments
          .filter((a) => a.isOfficialGrade !== false && a.category !== 'practice')
          .map((a) => a.id),
      ),
    [publishedAssignments],
  );

  const metrics = useMemo(() => {
    const now = Date.now();
    const officialSubs = submissions.filter((s) => officialAssignmentIds.has(s.assignmentId));
    const scored10 = officialSubs
      .map(getOfficialScore10)
      .filter((v): v is number => typeof v === 'number');
    const avg10 =
      scored10.length > 0
        ? Number((scored10.reduce((a, b) => a + b, 0) / scored10.length).toFixed(2))
        : null;

    const pendingGrade = submissions.filter(
      (s) =>
        s.status === 'pending_grade' ||
        s.status === 'submitted' ||
        s.status === 'late' ||
        s.status === 'resubmitted',
    ).length;

    const bands = {
      excellent: scored10.filter((s) => s >= 8).length,
      good: scored10.filter((s) => s >= 6.5 && s < 8).length,
      average: scored10.filter((s) => s >= 5 && s < 6.5).length,
      needsSupport: scored10.filter((s) => s < 5).length,
    };

    const bySkill = CORE_SKILLS.map((skill) => {
      const skillSubs = submissions.filter((s) => s.skill === skill);
      const vals = skillSubs
        .map(getOfficialScore10)
        .filter((v): v is number => typeof v === 'number');
      const avg =
        vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : null;
      return {skill, count: skillSubs.length, avg};
    });

    // Per-student comprehensive progress (strictly separating Progress % vs Official Score)
    const studentRows = activeMembers.map((m) => {
      const key = m.studentUid || m.id;
      const stuSubs = submissions.filter(
        (s) => s.studentUid === key || s.studentName === m.fullName,
      );
      const completedAssignmentIds = new Set(stuSubs.map((s) => s.assignmentId));
      const completedCount = publishedAssignments.filter((a) =>
        completedAssignmentIds.has(a.id),
      ).length;
      const incompleteCount = Math.max(0, publishedAssignments.length - completedCount);
      const overdueCount = publishedAssignments.filter(
        (a) =>
          !completedAssignmentIds.has(a.id) &&
          typeof a.dueAtMs === 'number' &&
          a.dueAtMs < now,
      ).length;

      // Progress % = completed required assignments / total published assignments
      const progressPct =
        publishedAssignments.length > 0
          ? Math.round((completedCount / publishedAssignments.length) * 100)
          : null;

      // Official Avg Score (practice assignments excluded)
      const stuOfficialScores = stuSubs
        .filter((s) => officialAssignmentIds.has(s.assignmentId))
        .map(getOfficialScore10)
        .filter((v): v is number => typeof v === 'number');
      const officialAvg =
        stuOfficialScores.length > 0
          ? Number(
              (
                stuOfficialScores.reduce((a, b) => a + b, 0) / stuOfficialScores.length
              ).toFixed(2),
            )
          : null;

      const totalMinutes = Math.round(
        stuSubs.reduce((sum, s) => sum + (s.durationSec || 0), 0) / 60,
      );

      // Attendance rate
      let attPresent = 0;
      let attCounted = 0;
      for (const sess of attendanceSessions) {
        const entry = sess.records[m.studentUid || ''] || sess.records[m.id];
        if (!entry) continue;
        attCounted++;
        if (
          entry.status === 'present' ||
          entry.status === 'late' ||
          entry.status === 'left_early'
        ) {
          attPresent++;
        }
      }
      const attendancePct =
        attCounted > 0 ? Math.round((attPresent / attCounted) * 100) : null;

      // Weakest skill across all scored submissions for this student
      const skillMap: Record<string, number[]> = {};
      for (const s of stuSubs) {
        const sc = getOfficialScore10(s);
        if (sc !== null) {
          const sk = s.skill || 'reading';
          skillMap[sk] = [...(skillMap[sk] || []), sc];
        }
      }
      let weakestSkill: SkillCategory | null = null;
      let weakestVal = Infinity;
      for (const [sk, arr] of Object.entries(skillMap)) {
        const skAvg = arr.reduce((a, b) => a + b, 0) / arr.length;
        if (skAvg < weakestVal) {
          weakestVal = skAvg;
          weakestSkill = sk as SkillCategory;
        }
      }

      return {
        member: m,
        completedCount,
        incompleteCount,
        overdueCount,
        progressPct,
        officialAvg,
        totalMinutes,
        attendancePct,
        weakestSkill,
        weakestAvg: weakestVal < Infinity ? Number(weakestVal.toFixed(1)) : null,
      };
    });

    // Real Frequently Missed Questions computed directly from actual answers vs correctAnswer
    const questionErrorMap = new Map<
      string,
      {assignmentTitle: string; prompt: string; wrongCount: number; totalCount: number}
    >();
    const assignmentById = new Map(assignments.map((a) => [a.id, a]));
    for (const sub of submissions) {
      const asg = assignmentById.get(sub.assignmentId);
      if (!asg) continue;
      for (const q of asg.contentSnapshot.questions) {
        if (!q.correctAnswer) continue;
        const ans = (sub.answers?.[q.id] || '').trim();
        if (!ans) continue;
        const qKey = `${asg.id}::${q.id}`;
        const prev = questionErrorMap.get(qKey) || {
          assignmentTitle: asg.title,
          prompt: q.prompt.replace(/<[^>]+>/g, ''),
          wrongCount: 0,
          totalCount: 0,
        };
        prev.totalCount++;
        if (ans.toLowerCase() !== q.correctAnswer.trim().toLowerCase()) {
          prev.wrongCount++;
        }
        questionErrorMap.set(qKey, prev);
      }
    }
    const frequentMistakes = Array.from(questionErrorMap.values())
      .filter((item) => item.wrongCount > 0)
      .sort((a, b) => b.wrongCount / b.totalCount - a.wrongCount / a.totalCount)
      .slice(0, 6);

    const avgProgressPct =
      studentRows.length > 0 && publishedAssignments.length > 0
        ? Math.round(
            studentRows.reduce((sum, r) => sum + (r.progressPct || 0), 0) / studentRows.length,
          )
        : null;

    return {
      avg10,
      pendingGrade,
      bands,
      bySkill,
      studentRows,
      frequentMistakes,
      avgProgressPct,
      scoredCount: scored10.length,
    };
  }, [activeMembers, publishedAssignments, assignments, submissions, attendanceSessions, officialAssignmentIds]);

  return (
    <div className="space-y-6">
      {/* Header + Scoped Report Exporters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Phụ huynh, Tiến độ &amp; Báo cáo học tập — Lớp {classroom.name}
          </h3>
          <p className="text-sm text-slate-600">
            Tách bạch tiến độ hoàn thành (%) và điểm số chính thức. Xuất phiếu theo dõi gửi phụ huynh cho từng học sinh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportClassResultsExcel(classroom, assignments, submissions)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-[#059669]" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportClassResultsCSV(classroom, assignments, submissions)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-[#0284C7]" />
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              void exportClassReportWord(classroom, activeMembers, assignments, submissions)
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="w-4 h-4 text-[#2563EB]" />
            Word
          </button>
          <button
            type="button"
            onClick={() => printClassReportPDF(classroom, activeMembers, assignments, submissions)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-4 h-4 text-slate-700" />
            PDF / In báo cáo lớp
          </button>
        </div>
      </div>

      {/* Real KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Học sinh đang học</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#0F172A] mt-1">
            {activeMembers.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Tiến độ hoàn thành TB</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#059669] mt-1">
            {metrics.avgProgressPct !== null ? `${metrics.avgProgressPct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Trên {publishedAssignments.length} bài đã giao
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Điểm TB chính thức</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#1E40AF] mt-1">
            {metrics.avg10 !== null ? metrics.avg10 : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Thang 10 (không tính bài luyện tập)</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Chờ giáo viên chấm</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#EA580C] mt-1">
            {metrics.pendingGrade}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Lượt luyện phát âm</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#2563EB] mt-1">
            {pronunciationAttempts.length}
          </div>
        </div>
      </div>

      {/* Individual Student Progress & Parent Report Export Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#2563EB]" />
            Báo cáo từng học sinh &amp; Phiếu gửi Phụ huynh ({metrics.studentRows.length} học sinh)
          </h4>
          <span className="text-xs text-slate-500">
            Tiến độ (%) và Điểm số chính thức được tính độc lập
          </span>
        </div>

        {metrics.studentRows.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Chưa có học sinh trong lớp. Hãy thêm học sinh trong mục Học sinh để theo dõi tiến độ và xuất phiếu phụ huynh.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-3 font-bold">Học sinh</th>
                  <th className="py-2.5 px-3 font-bold text-center">Hoàn thành</th>
                  <th className="py-2.5 px-3 font-bold text-center">Tiến độ</th>
                  <th className="py-2.5 px-3 font-bold text-center">Quá hạn</th>
                  <th className="py-2.5 px-3 font-bold text-center">Điểm TB (10)</th>
                  <th className="py-2.5 px-3 font-bold text-center">Chuyên cần</th>
                  <th className="py-2.5 px-3 font-bold">Kỹ năng cần hỗ trợ</th>
                  <th className="py-2.5 px-3 font-bold text-right">Phụ huynh / Ôn tập</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.studentRows.map((row) => (
                  <tr key={row.member.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{row.member.fullName}</div>
                      <div className="text-xs text-slate-500">
                        {row.totalMinutes > 0 ? `${row.totalMinutes} phút làm bài` : 'Chưa ghi nhận thời gian'}
                        {row.member.parentCode && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard
                                ?.writeText(row.member.parentCode!)
                                .catch(() => {});
                              setCopiedParentCode(row.member.id);
                              setTimeout(() => setCopiedParentCode(null), 1800);
                            }}
                            className="ml-2 inline-flex items-center gap-0.5 text-[#2563EB] hover:underline font-mono-tabular"
                            title="Sao chép mã liên kết phụ huynh"
                          >
                            {copiedParentCode === row.member.id ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Mã PH: {row.member.parentCode}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-tabular">
                      {row.completedCount}/{publishedAssignments.length}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {row.progressPct !== null ? (
                        <span className="inline-block rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono-tabular font-bold text-emerald-800">
                          {row.progressPct}%
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-tabular">
                      {row.overdueCount > 0 ? (
                        <span className="font-bold text-rose-600">{row.overdueCount}</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-tabular font-bold text-[#1E40AF]">
                      {row.officialAvg !== null ? row.officialAvg : 'Chưa có'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-tabular">
                      {row.attendancePct !== null ? `${row.attendancePct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      {row.weakestSkill && row.weakestAvg !== null && row.weakestAvg < 7.5 ? (
                        <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          {SKILL_SHORT_LABELS[row.weakestSkill]} ({row.weakestAvg}/10)
                        </span>
                      ) : row.officialAvg !== null ? (
                        <span className="text-emerald-700 text-xs font-semibold">Ổn định</span>
                      ) : (
                        <span className="text-slate-400 text-xs">Chưa đủ dữ liệu</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            printStudentParentReportPDF(
                              classroom,
                              row.member,
                              publishedAssignments,
                              submissions,
                              row.attendancePct,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#2563EB]" />
                          Phiếu PH
                        </button>
                        {row.weakestSkill && onQuickAssignRemedial && (
                          <button
                            type="button"
                            onClick={() =>
                              onQuickAssignRemedial(row.weakestSkill!, row.member.fullName)
                            }
                            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1E40AF] hover:bg-blue-100"
                          >
                            Giao ôn {SKILL_SHORT_LABELS[row.weakestSkill]}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Honest Empty State vs Real Charts */}
      {submissions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2.5">
          <BarChart3 className="w-10 h-10 text-slate-400 mx-auto" />
          <h4 className="font-bold text-lg text-[#0F172A]">
            Chưa có dữ liệu bài nộp thực tế cho lớp {classroom.name}
          </h4>
          <p className="text-sm text-slate-600 max-w-lg mx-auto">
            Biểu đồ phân bố điểm, thống kê kỹ năng và danh sách câu hỏi học sinh hay sai sẽ tự động hiển thị ngay khi có bài làm thực tế.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Score Distribution Chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <h4 className="font-bold text-base text-[#0F172A]">
                Phân bố mức điểm chính thức ({metrics.scoredCount} bài đã chấm)
              </h4>
              <div className="space-y-3">
                {[
                  {label: 'Giỏi (8.0 – 10)', count: metrics.bands.excellent, bar: 'bg-emerald-500'},
                  {label: 'Khá (6.5 – 7.9)', count: metrics.bands.good, bar: 'bg-[#2563EB]'},
                  {label: 'Đạt (5.0 – 6.4)', count: metrics.bands.average, bar: 'bg-amber-500'},
                  {label: 'Cần hỗ trợ (< 5.0)', count: metrics.bands.needsSupport, bar: 'bg-rose-500'},
                ].map((b) => {
                  const pct =
                    metrics.scoredCount > 0 ? Math.round((b.count / metrics.scoredCount) * 100) : 0;
                  return (
                    <div key={b.label} className="space-y-1">
                      <div className="flex items-center justify-between text-sm font-semibold">
                        <span>{b.label}</span>
                        <span className="font-mono-tabular">
                          {b.count} bài ({pct}%)
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
                        <div className={`h-full rounded-full ${b.bar}`} style={{width: `${pct}%`}} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 7-Skill Analysis */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <h4 className="font-bold text-base text-[#0F172A]">
                Phân tích năng lực theo 7 kỹ năng Tiếng Anh
              </h4>
              <div className="space-y-3">
                {metrics.bySkill.map((row) => (
                  <div key={row.skill} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-slate-800">
                        {SKILL_SHORT_LABELS[row.skill]}
                      </span>
                      <span className="font-mono-tabular text-slate-600">
                        {row.avg !== null ? `${row.avg}/10 (${row.count} bài)` : 'Chưa có bài'}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.avg === null
                            ? 'bg-slate-300'
                            : row.avg >= 8
                              ? 'bg-emerald-500'
                              : row.avg >= 6.5
                                ? 'bg-[#2563EB]'
                                : 'bg-amber-500'
                        }`}
                        style={{width: `${row.avg !== null ? Math.min(100, row.avg * 10) : 0}%`}}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Real Frequently Missed Questions */}
          {metrics.frequentMistakes.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
              <h4 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                Câu hỏi học sinh hay làm sai nhất (tổng hợp từ bài nộp thực tế)
              </h4>
              <div className="space-y-2.5">
                {metrics.frequentMistakes.map((item, i) => {
                  const errPct = Math.round((item.wrongCount / item.totalCount) * 100);
                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#2563EB]">{item.assignmentTitle}</div>
                        <div className="text-sm font-semibold text-slate-900 line-clamp-2">
                          {item.prompt}
                        </div>
                      </div>
                      <span className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-extrabold font-mono-tabular text-rose-700 shrink-0">
                        Sai {item.wrongCount}/{item.totalCount} ({errPct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

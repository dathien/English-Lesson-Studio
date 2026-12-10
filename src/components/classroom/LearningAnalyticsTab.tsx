import React, {useMemo} from 'react';
import {BarChart3, Download, FileText, Printer, Sparkles} from 'lucide-react';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassMember,
  Classroom,
} from '../../types/classroom';
import type {SkillCategory} from '../../types/lesson';
import {SKILL_SHORT_LABELS} from '../../types/lesson';
import {
  exportClassReportWord,
  exportClassResultsCSV,
  exportClassResultsExcel,
  printClassReportPDF,
} from '../../services/classroomExporters';

interface LearningAnalyticsTabProps {
  classroom: Classroom;
  members: ClassMember[];
  assignments: ClassAssignment[];
  submissions: AssignmentSubmission[];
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
  onQuickAssignRemedial,
}) => {
  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );

  const metrics = useMemo(() => {
    const scored10 = submissions
      .map(getOfficialScore10)
      .filter((v): v is number => typeof v === 'number');
    const avg10 =
      scored10.length > 0
        ? Number((scored10.reduce((a, b) => a + b, 0) / scored10.length).toFixed(2))
        : null;
    const pendingGrade = submissions.filter(
      (s) => s.status === 'pending_grade' || s.status === 'submitted' || s.status === 'late',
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

    const studentMap = new Map<
      string,
      {name: string; submitted: number; scores: number[]; skillScores: Record<string, number[]>}
    >();
    for (const s of submissions) {
      const key = s.studentUid || s.studentName;
      const entry = studentMap.get(key) || {
        name: s.studentName,
        submitted: 0,
        scores: [],
        skillScores: {},
      };
      entry.submitted++;
      const sc = getOfficialScore10(s);
      if (sc !== null) {
        entry.scores.push(sc);
        const sk = s.skill || 'reading';
        entry.skillScores[sk] = [...(entry.skillScores[sk] || []), sc];
      }
      studentMap.set(key, entry);
    }

    const students = Array.from(studentMap.values()).map((st) => {
      const avg =
        st.scores.length > 0
          ? Number((st.scores.reduce((a, b) => a + b, 0) / st.scores.length).toFixed(2))
          : null;
      let weakestSkill: SkillCategory | null = null;
      let weakestVal = Infinity;
      for (const [sk, arr] of Object.entries(st.skillScores)) {
        const skAvg = arr.reduce((a, b) => a + b, 0) / arr.length;
        if (skAvg < weakestVal) {
          weakestVal = skAvg;
          weakestSkill = sk as SkillCategory;
        }
      }
      return {
        name: st.name,
        submitted: st.submitted,
        avg,
        weakestSkill,
        weakestAvg: weakestVal < Infinity ? Number(weakestVal.toFixed(1)) : null,
      };
    });

    const expectedTotal = Math.max(1, activeMembers.length * assignments.length);
    const completionRate =
      activeMembers.length > 0 && assignments.length > 0
        ? Math.min(100, Math.round((submissions.length / expectedTotal) * 100))
        : null;

    return {avg10, pendingGrade, bands, bySkill, students, completionRate, scoredCount: scored10.length};
  }, [activeMembers, assignments, submissions]);

  return (
    <div className="space-y-6">
      {/* Header + Scoped Report Exporters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Phân tích kết quả học tập — Lớp {classroom.name}
          </h3>
          <p className="text-sm text-slate-600">
            Thống kê hoàn toàn từ dữ liệu nộp bài và chấm điểm thực tế của lớp {classroom.name}.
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
            PDF / In
          </button>
        </div>
      </div>

      {/* Real KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Sĩ số lớp</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#0F172A] mt-1">
            {activeMembers.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Bài tập đã giao</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#2563EB] mt-1">
            {assignments.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Lượt nộp bài</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#059669] mt-1">
            {submissions.length}
          </div>
          {metrics.completionRate !== null && (
            <div className="text-xs text-slate-500 mt-0.5">
              Ước tính tỷ lệ nộp: {metrics.completionRate}%
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Điểm TB (thang 10)</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#1E40AF] mt-1">
            {metrics.avg10 !== null ? metrics.avg10 : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-sm font-semibold text-slate-600">Chờ giáo viên chấm</div>
          <div className="text-3xl font-extrabold font-mono-tabular text-[#EA580C] mt-1">
            {metrics.pendingGrade}
          </div>
        </div>
      </div>

      {/* Honest Empty State when no real submissions exist yet */}
      {submissions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2.5">
          <BarChart3 className="w-10 h-10 text-slate-400 mx-auto" />
          <h4 className="font-bold text-lg text-[#0F172A]">
            Chưa có dữ liệu bài nộp thực tế cho lớp {classroom.name}
          </h4>
          <p className="text-sm text-slate-600 max-w-lg mx-auto">
            Biểu đồ phân bố điểm, phân tích 7 kỹ năng và gợi ý luyện tập cá nhân hóa sẽ tự động hiển thị ngay khi học sinh nộp bài tập đầu tiên.
          </p>
        </div>
      ) : (
        <>
          {/* Charts Grid: Score Distribution + 7-Skill Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Score Distribution Chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <h4 className="font-bold text-base text-[#0F172A]">
                Phân bố mức điểm thực tế ({metrics.scoredCount} bài đã có điểm)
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
                Phân tích theo 7 kỹ năng Tiếng Anh THPT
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

          {/* Student Breakdown & Personalized Recommendations */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
            <h4 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#2563EB]" />
              Kết quả theo học sinh &amp; Gợi ý ôn tập cá nhân hóa
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-sm text-slate-600">
                    <th className="py-2.5 px-3 font-bold">Học sinh</th>
                    <th className="py-2.5 px-3 font-bold">Số bài đã nộp</th>
                    <th className="py-2.5 px-3 font-bold">Điểm TB (thang 10)</th>
                    <th className="py-2.5 px-3 font-bold">Kỹ năng cần củng cố</th>
                    <th className="py-2.5 px-3 font-bold">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {metrics.students.map((st) => (
                    <tr key={st.name}>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{st.name}</td>
                      <td className="py-2.5 px-3 font-mono-tabular">{st.submitted}</td>
                      <td className="py-2.5 px-3 font-mono-tabular font-bold text-[#1E40AF]">
                        {st.avg !== null ? st.avg : 'Chờ chấm'}
                      </td>
                      <td className="py-2.5 px-3">
                        {st.weakestSkill && st.weakestAvg !== null && st.weakestAvg < 7.5 ? (
                          <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-semibold text-amber-900">
                            {SKILL_SHORT_LABELS[st.weakestSkill]} ({st.weakestAvg}/10)
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-semibold">Tiến độ ổn định</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {st.weakestSkill && onQuickAssignRemedial && (
                          <button
                            type="button"
                            onClick={() => onQuickAssignRemedial(st.weakestSkill!, st.name)}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-[#1E40AF] hover:bg-blue-100"
                          >
                            Gợi ý bài ôn {SKILL_SHORT_LABELS[st.weakestSkill]}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

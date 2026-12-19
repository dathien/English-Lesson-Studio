import React, {useEffect, useMemo, useState} from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassMember,
  Classroom,
} from '../../types/classroom';
import type {
  AdaptiveReviewPlanRecord,
  ErrorNotebookRecord,
  ExamMatrixV2,
  QuestionBankItemV2,
} from '../../types/education';
import {LocalDatabaseProvider} from '../../providers/LocalDatabaseProvider';
import {educationStore} from '../../services/educationStore';
import {
  exportAnalytics10SheetExcel,
  type AttemptSelectionPolicy,
} from '../../services/excel10SheetExporter';

export const AnalyticsReportsView: React.FC = () => {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [errorRecords, setErrorRecords] = useState<ErrorNotebookRecord[]>([]);
  const [reviewPlans, setReviewPlans] = useState<AdaptiveReviewPlanRecord[]>([]);
  const [matrices, setMatrices] = useState<ExamMatrixV2[]>([]);
  const [questions, setQuestions] = useState<QuestionBankItemV2[]>([]);
  const [attemptPolicy, setAttemptPolicy] = useState<AttemptSelectionPolicy>('highest');
  const [urgentPct, setUrgentPct] = useState(50);
  const [consolidatePct, setConsolidatePct] = useState(80);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = async () => {
    const [cls, errs, plans, mtx, qs] = await Promise.all([
      LocalDatabaseProvider.listClasses(),
      educationStore.listErrorRecords(),
      educationStore.listReviewPlans(),
      educationStore.listMatrices(),
      educationStore.listQuestions(),
    ]);
    setClassrooms(cls);
    setErrorRecords(errs);
    setReviewPlans(plans);
    setMatrices(mtx);
    setQuestions(qs);

    const allMembers: ClassMember[] = [];
    const allAssignments: ClassAssignment[] = [];
    const allSubs: AssignmentSubmission[] = [];
    for (const c of cls) {
      const [ms, as, ss] = await Promise.all([
        LocalDatabaseProvider.listMembersByClass(c.id),
        LocalDatabaseProvider.listAssignmentsByClass(c.id),
        LocalDatabaseProvider.listSubmissionsByClass(c.id),
      ]);
      allMembers.push(...ms);
      allAssignments.push(...as);
      allSubs.push(...ss);
    }
    setMembers(allMembers);
    setAssignments(allAssignments);
    setSubmissions(allSubs);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const scopedClasses = useMemo(
    () => (selectedClassId === 'all' ? classrooms : classrooms.filter((c) => c.id === selectedClassId)),
    [classrooms, selectedClassId],
  );
  const scopedClassIds = useMemo(() => new Set(scopedClasses.map((c) => c.id)), [scopedClasses]);
  const scopedMembers = useMemo(() => members.filter((m) => scopedClassIds.has(m.classId)), [members, scopedClassIds]);
  const scopedAssignments = useMemo(() => assignments.filter((a) => scopedClassIds.has(a.classId)), [assignments, scopedClassIds]);
  const scopedSubs = useMemo(() => submissions.filter((s) => scopedClassIds.has(s.classId)), [submissions, scopedClassIds]);

  const stats = useMemo(() => {
    const totalExpected = scopedAssignments.reduce(
      (sum, a) => sum + scopedMembers.filter((m) => m.classId === a.classId && m.status === 'active').length,
      0,
    );
    const submittedKeys = new Set(
      scopedSubs.map((s) => `${s.assignmentId}::${s.studentUid || s.studentName}`),
    );
    const submitted = submittedKeys.size;
    const missing = Math.max(0, totalExpected - submitted);
    const pending = scopedSubs.filter((s) => s.status === 'pending_grade').length;
    const scored = scopedSubs
      .filter((s) => s.status !== 'pending_grade')
      .map((s) => s.teacherScore ?? s.autoScore)
      .filter((v): v is number => typeof v === 'number');
    const avg = scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 100) / 100 : null;
    return {totalExpected, submitted, missing, pending, scoredCount: scored.length, avg};
  }, [scopedAssignments, scopedMembers, scopedSubs]);

  const handleCreateAdaptivePlan = async () => {
    const unresolved = errorRecords.filter((e) => !e.resolved);
    const weakSkills = Array.from(new Set(unresolved.map((e) => e.skill)));
    const weakUnits = Array.from(new Set(unresolved.map((e) => e.unitLabel).filter((x): x is string => Boolean(x))));
    const matchingQs = questions
      .filter((q) => (weakSkills.length === 0 ? true : weakSkills.includes(q.skill)))
      .slice(0, 6)
      .map((q) => q.id);

    const now = Date.now();
    await educationStore.saveReviewPlan({
      id: `rp-${now}`,
      title: `Kế hoạch ôn tập thích ứng (${new Date().toLocaleDateString('vi-VN')})`,
      classId: selectedClassId === 'all' ? undefined : selectedClassId,
      targetStudentIds: Array.from(new Set(unresolved.map((e) => e.studentId).filter((x): x is string => Boolean(x)))),
      weakUnitLabels: weakUnits.length ? weakUnits : ['Tổng hợp theo ngân hàng'],
      weakSkills: weakSkills.length ? weakSkills : ['grammar'],
      questionIds: matchingQs,
      status: 'draft',
      createdAtMs: now,
      updatedAtMs: now,
    });
    setReviewPlans(await educationStore.listReviewPlans());
    setNotice('Đã tạo kế hoạch ôn tập thích ứng dựa trên hồ sơ lỗi sai thực tế.');
    setTimeout(() => setNotice(null), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-[#2563EB]" />
              Báo cáo, Phân tích học tập &amp; Ôn tập thích ứng
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Phân biệt rõ <strong>Chưa nộp</strong>, <strong>Chờ chấm</strong> và <strong>0 điểm</strong>. Hiển thị mẫu số rõ ràng và xuất XLSX thực tế gồm <strong>10 sheet</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-[14px] font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              Làm mới
            </button>
            <button
              type="button"
              onClick={() =>
                exportAnalytics10SheetExcel({
                  classrooms: scopedClasses,
                  members: scopedMembers,
                  assignments: scopedAssignments,
                  submissions: scopedSubs,
                  errorRecords,
                  reviewPlans,
                  matrix: matrices[0] || null,
                  questions,
                  attemptPolicy,
                  urgentThresholdPct: urgentPct,
                  consolidateThresholdPct: consolidatePct,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-[14px] font-semibold hover:bg-emerald-700"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Xuất Excel 10 sheet (.xlsx)
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-[14px] text-emerald-900">
            {notice}
          </div>
        )}

        {/* Filters & Policy */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-[14px]">
          <label className="space-y-1">
            <span className="font-semibold text-slate-600">Phạm vi lớp</span>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="all">Tất cả lớp ({classrooms.length})</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-600">Chính sách chọn lượt nộp</span>
            <select
              value={attemptPolicy}
              onChange={(e) => setAttemptPolicy(e.target.value as AttemptSelectionPolicy)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="highest">Điểm cao nhất</option>
              <option value="first">Lần đầu</option>
              <option value="last">Lần cuối</option>
              <option value="teacher_confirmed">Lần giáo viên xác nhận</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-600">Ngưỡng cần ôn gấp (&lt; %)</span>
            <input
              type="number"
              min={10}
              max={70}
              value={urgentPct}
              onChange={(e) => setUrgentPct(Number(e.target.value) || 50)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-600">Ngưỡng nắm vững (&ge; %)</span>
            <input
              type="number"
              min={60}
              max={100}
              value={consolidatePct}
              onChange={(e) => setConsolidatePct(Number(e.target.value) || 80)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </label>
        </div>
      </div>

      {/* Honest KPI Grid with Denominators */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {label: 'Lượt giao (mẫu số)', value: stats.totalExpected, note: `${scopedAssignments.length} bài tập`},
          {label: 'Đã nộp', value: stats.submitted, note: stats.totalExpected ? `${Math.round((stats.submitted / stats.totalExpected) * 100)}%` : '—'},
          {label: 'Chưa nộp (khác điểm 0)', value: stats.missing, note: 'Cần nhắc nộp'},
          {label: 'Chờ chấm', value: stats.pending, note: 'Tách khỏi câu sai'},
          {label: 'Điểm TB', value: stats.avg !== null ? stats.avg : '—', note: `Mẫu số: ${stats.scoredCount} bài`},
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[13px] font-semibold text-slate-500">{k.label}</div>
            <div className="text-2xl font-extrabold text-[#0F172A] mt-1">{k.value}</div>
            <div className="text-[12.5px] text-slate-500 mt-0.5">{k.note}</div>
          </div>
        ))}
      </div>

      {/* Error Notebook & Adaptive Review */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#0F172A] flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-rose-600" />
              Sổ tay lỗi sai ({errorRecords.length})
            </h3>
          </div>
          {errorRecords.length === 0 ? (
            <p className="text-[14px] text-slate-600">
              Chưa có lỗi sai nào được ghi nhận từ bài làm học sinh. Dữ liệu thực sẽ tự động cập nhật khi chấm bài.
            </p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {errorRecords.map((er) => (
                <div key={er.id} className="rounded-xl border border-slate-200 p-3 text-[14px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F172A]">{er.promptSnippet}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await educationStore.resolveErrorRecord(er.id, !er.resolved);
                        setErrorRecords(await educationStore.listErrorRecords());
                      }}
                      className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${
                        er.resolved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {er.resolved ? 'Đã khắc phục' : 'Cần ôn'}
                    </button>
                  </div>
                  <div className="text-slate-600">
                    HS: <strong>{er.studentAnswer}</strong> · Đáp án: <strong className="text-blue-700">{er.correctAnswer}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-[#0F172A]">Kế hoạch ôn tập thích ứng ({reviewPlans.length})</h3>
            <button
              type="button"
              onClick={() => void handleCreateAdaptivePlan()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-[13.5px] font-semibold"
            >
              <Plus className="w-4 h-4" />
              Tạo bài ôn tập
            </button>
          </div>
          {reviewPlans.length === 0 ? (
            <p className="text-[14px] text-slate-600">
              Nhấn &quot;Tạo bài ôn tập&quot; để sinh bộ câu hỏi tương đương theo kỹ năng/Unit cần củng cố (không chỉ lặp lại nguyên câu cũ).
            </p>
          ) : (
            <div className="space-y-2">
              {reviewPlans.map((rp) => (
                <div key={rp.id} className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 text-[14px] space-y-1">
                  <div className="flex items-center justify-between font-bold text-[#0F172A]">
                    <span>{rp.title}</span>
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="text-slate-700">
                    Kỹ năng: {rp.weakSkills.join(', ')} · {rp.questionIds.length} câu gợi ý
                  </div>
                  <div className="text-[13px] text-slate-600">
                    Trước ôn: {rp.baselineAvgPct ?? 'Chưa đo'} · Sau ôn: {rp.postReviewAvgPct ?? 'Chưa đo'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="text-[13px] text-slate-500">
        Ghi chú: Ngưỡng &lt;{urgentPct}% / {urgentPct}%–&lt;{consolidatePct}% / ≥{consolidatePct}% là ngưỡng phân tích học tập tham khảo, không phải quy định xếp loại chính thức.
      </p>
    </div>
  );
};

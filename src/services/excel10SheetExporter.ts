import * as XLSX from 'xlsx';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassMember,
  Classroom,
} from '../types/classroom';
import type {
  AdaptiveReviewPlanRecord,
  ErrorNotebookRecord,
  ExamMatrixV2,
  QuestionBankItemV2,
} from '../types/education';

export type AttemptSelectionPolicy = 'first' | 'last' | 'highest' | 'teacher_confirmed';

export interface Excel10SheetOptions {
  classrooms: Classroom[];
  members: ClassMember[];
  assignments: ClassAssignment[];
  submissions: AssignmentSubmission[];
  errorRecords?: ErrorNotebookRecord[];
  reviewPlans?: AdaptiveReviewPlanRecord[];
  matrix?: ExamMatrixV2 | null;
  questions?: QuestionBankItemV2[];
  attemptPolicy?: AttemptSelectionPolicy;
  urgentThresholdPct?: number; // default 50
  consolidateThresholdPct?: number; // default 80
}

function selectSubmissionForStudent(
  subs: AssignmentSubmission[],
  policy: AttemptSelectionPolicy,
): AssignmentSubmission | null {
  if (subs.length === 0) return null;
  if (policy === 'first') {
    return [...subs].sort((a, b) => (a.submittedAtMs || a.createdAtMs) - (b.submittedAtMs || b.createdAtMs))[0];
  }
  if (policy === 'last') {
    return [...subs].sort((a, b) => (b.submittedAtMs || b.createdAtMs) - (a.submittedAtMs || a.createdAtMs))[0];
  }
  if (policy === 'teacher_confirmed') {
    const confirmed = subs.filter((s) => s.status === 'returned' || s.status === 'graded');
    if (confirmed.length > 0) {
      return [...confirmed].sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0];
    }
  }
  // highest
  return [...subs].sort((a, b) => (b.teacherScore ?? b.autoScore ?? -1) - (a.teacherScore ?? a.autoScore ?? -1))[0];
}

function getEffectiveScore(sub: AssignmentSubmission): number | null {
  if (sub.status === 'pending_grade' || sub.status === 'in_progress' || sub.status === 'not_started') {
    return null;
  }
  if (typeof sub.teacherScore === 'number') return sub.teacherScore;
  if (typeof sub.autoScore === 'number') return sub.autoScore;
  return null;
}

function setAutoColWidths(ws: XLSX.WorkSheet, rows: Array<Record<string, unknown>>): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  ws['!cols'] = headers.map((h) => {
    let maxLen = h.length;
    for (const r of rows.slice(0, 100)) {
      const len = String(r[h] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return {wch: Math.min(48, Math.max(12, maxLen + 3))};
  });
  ws['!autofilter'] = {ref: ws['!ref'] || 'A1'};
}

/**
 * Exports a genuine 10-sheet XLSX workbook matching the Master Prompt specification.
 * Strictly separates missing ("Chưa nộp"), pending ("Chờ chấm"), and 0 score.
 * Never fabricates rows or double-counts students with multiple attempts.
 */
export function exportAnalytics10SheetExcel(opts: Excel10SheetOptions): void {
  const {
    classrooms,
    members,
    assignments,
    submissions,
    errorRecords = [],
    reviewPlans = [],
    matrix = null,
    questions = [],
    attemptPolicy = 'highest',
    urgentThresholdPct = 50,
    consolidateThresholdPct = 80,
  } = opts;

  const wb = XLSX.utils.book_new();
  const activeMembers = members.filter((m) => m.status === 'active');

  // Deduplicate by (assignmentId, studentKey) using selected policy
  const selectedRows: Array<{
    member: ClassMember;
    assignment: ClassAssignment;
    submission: AssignmentSubmission | null;
    score: number | null;
  }> = [];

  for (const a of assignments) {
    const classMembers = activeMembers.filter((m) => m.classId === a.classId);
    for (const m of classMembers) {
      const studentSubs = submissions.filter(
        (s) =>
          s.assignmentId === a.id &&
          (s.studentUid === m.studentUid || s.studentUid === m.id || s.studentName === m.fullName),
      );
      const picked = selectSubmissionForStudent(studentSubs, attemptPolicy);
      selectedRows.push({
        member: m,
        assignment: a,
        submission: picked,
        score: picked ? getEffectiveScore(picked) : null,
      });
    }
  }

  const totalAssigned = selectedRows.length;
  const submittedCount = selectedRows.filter((r) => r.submission !== null).length;
  const missingCount = totalAssigned - submittedCount;
  const pendingGradeCount = selectedRows.filter(
    (r) => r.submission && r.submission.status === 'pending_grade',
  ).length;

  const scoredValues = selectedRows
    .filter((r) => r.score !== null)
    .map((r) => r.score as number)
    .sort((a, b) => a - b);

  const avg = scoredValues.length
    ? Math.round((scoredValues.reduce((s, v) => s + v, 0) / scoredValues.length) * 100) / 100
    : null;
  const median = scoredValues.length
    ? scoredValues.length % 2 === 1
      ? scoredValues[Math.floor(scoredValues.length / 2)]
      : Math.round(((scoredValues[scoredValues.length / 2 - 1] + scoredValues[scoredValues.length / 2]) / 2) * 100) / 100
    : null;
  const minScore = scoredValues.length ? scoredValues[0] : null;
  const maxScore = scoredValues.length ? scoredValues[scoredValues.length - 1] : null;

  // Sheet 01: Tổng quan
  const s01 = [
    {'Chỉ tiêu': 'Số lớp thống kê', 'Giá trị': classrooms.length, 'Ghi chú': classrooms.map((c) => c.name).join(', ') || 'Chưa chọn lớp'},
    {'Chỉ tiêu': 'Chính sách chọn lượt nộp', 'Giá trị': attemptPolicy, 'Ghi chú': 'Không đếm trùng học sinh nộp nhiều lần'},
    {'Chỉ tiêu': 'Tổng lượt giao bài (mẫu số)', 'Giá trị': totalAssigned, 'Ghi chú': `${submittedCount} đã nộp + ${missingCount} chưa nộp = ${submittedCount + missingCount}`},
    {'Chỉ tiêu': 'Số bài đã nộp', 'Giá trị': submittedCount, 'Ghi chú': totalAssigned > 0 ? `${Math.round((submittedCount / totalAssigned) * 1000) / 10}%` : '—'},
    {'Chỉ tiêu': 'Số bài chưa nộp', 'Giá trị': missingCount, 'Ghi chú': 'Tách biệt hoàn toàn khỏi điểm 0'},
    {'Chỉ tiêu': 'Số bài chờ chấm', 'Giá trị': pendingGradeCount, 'Ghi chú': 'Không tính vào câu sai hoặc điểm 0'},
    {'Chỉ tiêu': 'Số bài đã có điểm (mẫu số điểm)', 'Giá trị': scoredValues.length, 'Ghi chú': ''},
    {'Chỉ tiêu': 'Điểm trung bình', 'Giá trị': avg ?? 'Chưa có dữ liệu', 'Ghi chú': ''},
    {'Chỉ tiêu': 'Điểm trung vị', 'Giá trị': median ?? 'Chưa có dữ liệu', 'Ghi chú': ''},
    {'Chỉ tiêu': 'Điểm cao nhất / thấp nhất', 'Giá trị': maxScore !== null && minScore !== null ? `${maxScore} / ${minScore}` : 'Chưa có dữ liệu', 'Ghi chú': ''},
    {'Chỉ tiêu': 'Ngưỡng cần ôn tập gấp', 'Giá trị': `< ${urgentThresholdPct}%`, 'Ghi chú': 'Ngưỡng phân tích học tập tham khảo'},
    {'Chỉ tiêu': 'Ngưỡng cần củng cố', 'Giá trị': `${urgentThresholdPct}% – < ${consolidateThresholdPct}%`, 'Ghi chú': 'Không phải quy định xếp loại chính thức'},
  ];
  const ws01 = XLSX.utils.json_to_sheet(s01);
  setAutoColWidths(ws01, s01);
  XLSX.utils.book_append_sheet(wb, ws01, '01. Tổng quan');

  // Sheet 02: Bảng điểm
  const s02 = selectedRows.map((r, i) => ({
    STT: i + 1,
    Lớp: classrooms.find((c) => c.id === r.member.classId)?.name || r.assignment.className,
    'Mã HS': r.member.studentCode || '',
    'Họ và tên': r.member.fullName,
    'Bài tập / Đề': r.assignment.title,
    'Loại': r.assignment.isOfficialGrade === false ? 'Luyện tập' : 'Chính thức',
    'Trạng thái': !r.submission
      ? 'Chưa nộp'
      : r.submission.status === 'pending_grade'
        ? 'Chờ chấm'
        : r.submission.status === 'late'
          ? 'Nộp muộn'
          : 'Đã nộp',
    'Điểm': r.score !== null ? r.score : r.submission ? 'Chờ chấm' : 'Chưa nộp',
    'Thang điểm': r.assignment.maxScore,
    'Ghi chú': r.submission?.teacherFeedback || '',
  }));
  const ws02 = XLSX.utils.json_to_sheet(s02.length ? s02 : [{'Thông báo': 'Chưa có dữ liệu bảng điểm'}]);
  setAutoColWidths(ws02, s02);
  XLSX.utils.book_append_sheet(wb, ws02, '02. Bảng điểm');

  // Sheet 03: Phổ điểm (no premature rounding before bucketing)
  const buckets = [
    {label: '[0 – <2)', min: 0, max: 2},
    {label: '[2 – <4)', min: 2, max: 4},
    {label: '[4 – <5)', min: 4, max: 5},
    {label: '[5 – <6.5)', min: 5, max: 6.5},
    {label: '[6.5 – <8)', min: 6.5, max: 8},
    {label: '[8 – <9)', min: 8, max: 9},
    {label: '[9 – 10]', min: 9, max: 10.001},
  ];
  const s03 = buckets.map((b) => {
    const count = scoredValues.filter((v) => v >= b.min && v < b.max).length;
    return {
      'Khoảng điểm (không làm tròn trước)': b.label,
      'Số bài (tần suất)': count,
      'Mẫu số': scoredValues.length,
      'Tỷ lệ (%)': scoredValues.length > 0 ? Math.round((count / scoredValues.length) * 1000) / 10 : 0,
    };
  });
  s03.push({
    'Khoảng điểm (không làm tròn trước)': 'ĐỐI CHIẾU TỔNG',
    'Số bài (tần suất)': s03.reduce((s, r) => s + r['Số bài (tần suất)'], 0),
    'Mẫu số': scoredValues.length,
    'Tỷ lệ (%)': scoredValues.length > 0 ? 100 : 0,
  });
  const ws03 = XLSX.utils.json_to_sheet(s03);
  setAutoColWidths(ws03, s03);
  XLSX.utils.book_append_sheet(wb, ws03, '03. Phổ điểm');

  // Sheet 04: Phân tích câu hỏi (from actual error records & submission answers)
  const qStatsMap = new Map<string, {prompt: string; skill: string; unit: string; wrong: number; students: Set<string>}>();
  for (const er of errorRecords) {
    const cur = qStatsMap.get(er.questionId) || {
      prompt: er.promptSnippet,
      skill: er.skill,
      unit: er.unitLabel || '',
      wrong: 0,
      students: new Set<string>(),
    };
    cur.wrong += 1;
    if (er.studentName) cur.students.add(er.studentName);
    qStatsMap.set(er.questionId, cur);
  }
  const s04 = Array.from(qStatsMap.entries()).map(([qId, st]) => ({
    'Mã câu hỏi': qId,
    'Nội dung': st.prompt,
    'Unit / Chủ đề': st.unit,
    'Kỹ năng': st.skill,
    'Số lượt sai ghi nhận': st.wrong,
    'Học sinh sai': Array.from(st.students).join(', '),
    'Cảnh báo': st.wrong >= Math.max(3, Math.ceil(submittedCount * 0.6)) ? 'Kiểm tra lại đáp án / đề bài' : 'Bình thường',
  }));
  const ws04 = XLSX.utils.json_to_sheet(s04.length ? s04 : [{'Thông báo': 'Chưa ghi nhận câu trả lời sai chi tiết'}]);
  setAutoColWidths(ws04, s04);
  XLSX.utils.book_append_sheet(wb, ws04, '04. Phân tích câu hỏi');

  // Sheet 05: Phân tích dạng bài
  const typeCounts = new Map<string, {total: number; resolved: number}>();
  for (const er of errorRecords) {
    const key = String(er.typeId || er.skill || 'khac');
    const c = typeCounts.get(key) || {total: 0, resolved: 0};
    c.total += 1;
    if (er.resolved) c.resolved += 1;
    typeCounts.set(key, c);
  }
  const s05 = Array.from(typeCounts.entries()).map(([k, v]) => ({
    'Dạng bài / Kỹ năng': k,
    'Số lỗi ghi nhận': v.total,
    'Đã khắc phục': v.resolved,
    'Chưa khắc phục': v.total - v.resolved,
  }));
  const ws05 = XLSX.utils.json_to_sheet(s05.length ? s05 : [{'Thông báo': 'Chưa có thống kê dạng bài'}]);
  setAutoColWidths(ws05, s05);
  XLSX.utils.book_append_sheet(wb, ws05, '05. Phân tích dạng bài');

  // Sheet 06: Trọng tâm ôn tập
  const unitCounts = new Map<string, number>();
  for (const er of errorRecords.filter((e) => !e.resolved)) {
    const key = er.unitLabel || er.skill;
    unitCounts.set(key, (unitCounts.get(key) || 0) + 1);
  }
  const s06 = Array.from(unitCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([unit, count]) => ({
      'Unit / Kỹ năng trọng tâm': unit,
      'Số lỗi chưa khắc phục': count,
      'Mức ưu tiên': count >= 5 ? 'Cần ôn tập gấp' : count >= 2 ? 'Cần củng cố' : 'Theo dõi',
    }));
  const ws06 = XLSX.utils.json_to_sheet(s06.length ? s06 : [{'Thông báo': 'Chưa phát sinh lỗi tồn đọng'}]);
  setAutoColWidths(ws06, s06);
  XLSX.utils.book_append_sheet(wb, ws06, '06. Trọng tâm ôn tập');

  // Sheet 07: Chưa nộp bài
  const s07 = selectedRows
    .filter((r) => r.submission === null)
    .map((r, i) => ({
      STT: i + 1,
      Lớp: classrooms.find((c) => c.id === r.member.classId)?.name || r.assignment.className,
      'Mã HS': r.member.studentCode || '',
      'Họ và tên': r.member.fullName,
      'Bài chưa nộp': r.assignment.title,
      'Hạn nộp': r.assignment.dueAtMs ? new Date(r.assignment.dueAtMs).toLocaleDateString('vi-VN') : 'Chưa đặt',
    }));
  const ws07 = XLSX.utils.json_to_sheet(s07.length ? s07 : [{'Thông báo': 'Tất cả học sinh đều đã nộp bài'}]);
  setAutoColWidths(ws07, s07);
  XLSX.utils.book_append_sheet(wb, ws07, '07. Chưa nộp bài');

  // Sheet 08: Hồ sơ lỗi sai
  const s08 = errorRecords.map((er, i) => ({
    STT: i + 1,
    'Học sinh': er.studentName || '—',
    'Unit': er.unitLabel || '',
    'Kỹ năng': er.skill,
    'Câu hỏi': er.promptSnippet,
    'HS trả lời': er.studentAnswer,
    'Đáp án đúng': er.correctAnswer,
    'Trạng thái': er.resolved ? 'Đã khắc phục' : 'Cần ôn lại',
    'Ghi chú': er.mistakeNoteVi || '',
  }));
  const ws08 = XLSX.utils.json_to_sheet(s08.length ? s08 : [{'Thông báo': 'Chưa có hồ sơ lỗi sai'}]);
  setAutoColWidths(ws08, s08);
  XLSX.utils.book_append_sheet(wb, ws08, '08. Hồ sơ lỗi sai');

  // Sheet 09: Đối chiếu ma trận
  const s09 = matrix
    ? matrix.cells.map((c, i) => ({
        STT: i + 1,
        'Unit': c.unitLabel,
        'Chủ đề': c.topic,
        'Kỹ năng': c.skill,
        'Dạng câu hỏi': c.typeId,
        'Mức độ': c.cognitiveLevel,
        'Số câu yêu cầu': c.questionCount,
        'Số câu đã gắn': c.linkedQuestionIds.length,
        'Số điểm': c.points,
        'Đối chiếu': c.linkedQuestionIds.length === c.questionCount ? 'Khớp' : 'Lệch số câu',
      }))
    : questions.length > 0
      ? [{'Thông báo': `Chưa chọn ma trận để đối chiếu (${questions.length} câu hỏi trong ngân hàng).`}]
      : [{'Thông báo': 'Chưa chọn ma trận để đối chiếu.'}];
  const ws09 = XLSX.utils.json_to_sheet(s09);
  setAutoColWidths(ws09, s09);
  XLSX.utils.book_append_sheet(wb, ws09, '09. Đối chiếu ma trận');

  // Sheet 10: Đề xuất ôn tập
  const s10 = reviewPlans.map((rp, i) => ({
    STT: i + 1,
    'Kế hoạch ôn tập': rp.title,
    'Unit yếu': rp.weakUnitLabels.join(', '),
    'Kỹ năng yếu': rp.weakSkills.join(', '),
    'Số câu ôn tập': rp.questionIds.length,
    'Điểm trước ôn (%)': rp.baselineAvgPct ?? '—',
    'Điểm sau ôn (%)': rp.postReviewAvgPct ?? '—',
    'Trạng thái': rp.status,
  }));
  const ws10 = XLSX.utils.json_to_sheet(
    s10.length ? s10 : [{'Đề xuất': 'Tạo kế hoạch ôn tập thích ứng trong mục Báo cáo → Sổ tay lỗi sai.'}],
  );
  setAutoColWidths(ws10, s10);
  XLSX.utils.book_append_sheet(wb, ws10, '10. Đề xuất ôn tập');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `ELS_Bao_Cao_10_Sheet_${stamp}.xlsx`);
}
